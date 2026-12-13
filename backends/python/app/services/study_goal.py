"""A dated goal over GATE PYQs: answer every question in a year range a set number of times.

The goal, its daily reviews and its status stay in the local workspace. Attempts are only
read. A question gains one pass for each calendar day (in the learner's time zone), from the
goal's start, on which it was answered; skipped questions do not count.
"""

from __future__ import annotations

import html
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from statistics import median
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select

from app.db.models import Record
from app.services.memory_learning_engine import get_engine_config
from app.services.pyq_catalog import CatalogQuestion, active_bank
from app.services.records import lock_identity, snapshot_for_sqlite
from app.services.skill_coach import ensure_no_exam
from app.services.study_memory import _owned

COLLECTION = "study_goal"
GOAL_KEY = "goal"
REVIEW_PREFIX = "review:"
ANSWERED = frozenset({"MARK", "FIFTY_FIFTY"})
OBJECTIVE = frozenset({"MCQ", "MSQ", "NAT"})
APTITUDE = "general-aptitude"
SUBJECT_SET = 30
APTITUDE_SET = 15
RETRY_LIMIT = 20
RETRY_AFTER_DAYS = 2
TOPIC_WINDOW_DAYS = 7


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Phase(Draft):
    starts_on: date
    ends_on: date


class Mock(Draft):
    on: date
    paper_id: str = Field(min_length=1, max_length=80)


class GoalDraft(Draft):
    title: str = Field(min_length=1, max_length=120)
    book_slug: Literal["gate-cse"] = "gate-cse"
    from_year: int = Field(ge=1987, le=2100)
    to_year: int = Field(ge=1987, le=2100)
    starts_on: date
    ends_on: date
    #: One phase per pass, in order; pass k must be finished by the end of phase k.
    phases: list[Phase] = Field(min_length=1, max_length=5)
    excluded_subjects: list[str] = Field(default_factory=list, max_length=20)
    excluded_topics: list[str] = Field(default_factory=list, max_length=40)
    #: Pass 1 works through subjects in this order; others follow in bank order.
    subject_order: list[str] = Field(default_factory=list, max_length=20)
    #: The last day of pass 1 spent on practice sets; full mocks can follow it.
    practice_until: date | None = None
    mocks: list[Mock] = Field(default_factory=list, max_length=6)
    review_time: str = Field(default="09:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")

    @model_validator(mode="after")
    def check_dates(self):
        if self.from_year > self.to_year:
            raise ValueError("from_year must not be after to_year")
        if self.starts_on > self.ends_on:
            raise ValueError("starts_on must not be after ends_on")
        if self.phases[0].starts_on != self.starts_on or self.phases[-1].ends_on != self.ends_on:
            raise ValueError("The phases must run from starts_on to ends_on")
        for before, after in zip(self.phases, self.phases[1:], strict=False):
            if after.starts_on != before.ends_on + timedelta(days=1):
                raise ValueError("Each phase must start the day after the previous one ends")
        for phase in self.phases:
            if phase.starts_on > phase.ends_on:
                raise ValueError("A phase must not end before it starts")
        first = self.phases[0]
        if self.practice_until and not first.starts_on <= self.practice_until <= first.ends_on:
            raise ValueError("practice_until must fall inside the first phase")
        for mock in self.mocks:
            if not first.starts_on <= mock.on <= first.ends_on:
                raise ValueError("Full mocks must fall inside the first phase")
            if self.practice_until and mock.on <= self.practice_until:
                raise ValueError("Full mocks come after the practice days")
        if len({mock.paper_id for mock in self.mocks}) != len(self.mocks):
            raise ValueError("Each paper can be planned as a mock once")
        return self


class ReviewTopic(Draft):
    subject: str = Field(min_length=1, max_length=80)
    topic: str = Field(min_length=1, max_length=120)
    why: str = Field(min_length=1, max_length=500)
    #: Whose reading this is: the learner's own reasons, the numbers, or Claude's guess.
    basis: Literal["your-reasons", "numbers", "assistant-hypothesis"]


class ReviewDraft(Draft):
    day: date
    covers: date
    summary: str = Field(min_length=1, max_length=1500)
    topics: list[ReviewTopic] = Field(default_factory=list, max_length=6)
    question_uids: list[str] = Field(default_factory=list, max_length=40)
    question_note: str = Field(default="", max_length=500)

    @model_validator(mode="after")
    def check(self):
        if self.covers > self.day:
            raise ValueError("A review looks back: covers must not be after day")
        if len(set(self.question_uids)) != len(self.question_uids):
            raise ValueError("Each question can be listed once")
        return self


@dataclass(frozen=True)
class Answer:
    attempt_id: str
    uid: str
    day: date
    at: str
    correct: bool | None
    confidence: str | None
    seconds: float | None
    decision: str
    selected: Any


@dataclass(frozen=True)
class Plan:
    goal: GoalDraft
    questions: tuple[CatalogQuestion, ...]
    by_uid: dict[str, CatalogQuestion]
    sealed: frozenset[str]
    papers: dict[str, tuple[str, ...]]
    paper_labels: dict[str, str]
    subject_stream: tuple[str, ...]
    aptitude_stream: tuple[str, ...]
    left_out: dict[str, int]


def target_seconds(question: CatalogQuestion) -> int:
    return 90 if (question.marks or 1) <= 1 else 180


def _topics_by_subject(bank) -> dict[str, set[str]]:
    topics: dict[str, set[str]] = defaultdict(set)
    for question in bank.questions:
        topics[question.subject_slug].add(question.topic_slug)
    return topics


def _excluded(question: CatalogQuestion, goal: GoalDraft, topics: dict[str, set[str]]) -> bool:
    if question.subject_slug in goal.excluded_subjects:
        return True
    if question.topic_slug in goal.excluded_topics:
        return True
    own_topics = topics.get(question.subject_slug, set())
    return any(tag in goal.excluded_topics and tag in own_topics for tag in question.subtopics)


def _gradable(question: CatalogQuestion) -> bool:
    return (
        question.practice_ready
        and question.answer_status == "available"
        and question.question_type in OBJECTIVE
    )


def goal_questions(goal: GoalDraft, bank=None) -> tuple[list[CatalogQuestion], dict[str, int]]:
    """The questions the goal covers, and how many in range each rule left out."""
    bank = bank or active_bank()
    topics = _topics_by_subject(bank)
    kept: list[CatalogQuestion] = []
    left_out = Counter()
    for question in bank.questions:
        if question.book_slug != goal.book_slug:
            continue
        if not goal.from_year <= question.year <= goal.to_year:
            continue
        if _excluded(question, goal, topics):
            left_out["excluded"] += 1
        elif not _gradable(question):
            left_out["no_reliable_key"] += 1
        else:
            kept.append(question)
    return kept, dict(left_out)


def _paper_id(question: CatalogQuestion) -> str:
    return f"{question.book_slug}-{question.year}-set-{question.set_number or 1}"


def _paper_label(question: CatalogQuestion) -> str:
    if question.set_number:
        return f"GATE {question.year} Set {question.set_number}"
    return f"GATE {question.year}"


def _number_key(question: CatalogQuestion) -> tuple:
    return (question.practice_paper_order or 0, question.ordinal)


async def _sealed_papers(db, owner: str, bank) -> dict[str, frozenset[str]]:
    """Benchmark papers nobody has seen yet: any attempt at one of their questions opens them."""
    sealed: dict[str, frozenset[str]] = {}
    for paper in bank.manifest.get("benchmarkPapers") or []:
        uids = [uid for uid in paper.get("questionUids", []) if isinstance(uid, str)]
        if not uids:
            continue
        seen = await db.scalar(
            select(Record.id)
            .where(
                Record.owner_id == owner,
                Record.collection == "pyq_attempts",
                Record.deleted_at.is_(None),
                Record.data["question_uid"].as_string().in_(uids),
            )
            .limit(1)
        )
        if seen is None:
            sealed[str(paper["id"])] = frozenset(uids)
    return sealed


async def build_plan(db, owner: str, goal: GoalDraft) -> Plan:
    bank = active_bank()
    questions, left_out = goal_questions(goal, bank)
    by_uid = {question.question_uid: question for question in questions}
    sealed_papers = await _sealed_papers(db, owner, bank)
    sealed = frozenset(uid for uids in sealed_papers.values() for uid in uids if uid in by_uid)

    papers: dict[str, list[CatalogQuestion]] = defaultdict(list)
    labels: dict[str, str] = {}
    for question in questions:
        papers[_paper_id(question)].append(question)
        labels[_paper_id(question)] = _paper_label(question)
    ordered_papers = {
        key: tuple(q.question_uid for q in sorted(rows, key=_number_key))
        for key, rows in sorted(
            papers.items(),
            key=lambda item: (-item[1][0].year, item[1][0].set_number or 1),
        )
    }
    for paper in bank.manifest.get("benchmarkPapers") or []:
        labels.setdefault(str(paper["id"]), str(paper.get("paperLabel") or paper["id"]))

    subject_rank = {slug: index for index, slug in enumerate(goal.subject_order)}
    first_seen: dict[tuple[str, str], int] = {}
    subject_seen: dict[str, int] = {}
    for question in bank.questions:
        first_seen.setdefault((question.subject_slug, question.topic_slug), question.ordinal)
        subject_seen.setdefault(question.subject_slug, question.ordinal)

    def learn_key(question: CatalogQuestion) -> tuple:
        return (
            subject_rank.get(question.subject_slug, len(subject_rank)),
            subject_seen.get(question.subject_slug, 0),
            first_seen.get((question.subject_slug, question.topic_slug), 0),
            -question.year,
            question.set_number or 1,
            _number_key(question),
        )

    open_questions = sorted((q for q in questions if q.question_uid not in sealed), key=learn_key)
    return Plan(
        goal=goal,
        questions=tuple(questions),
        by_uid=by_uid,
        sealed=sealed,
        papers=ordered_papers,
        paper_labels=labels,
        subject_stream=tuple(q.question_uid for q in open_questions if q.subject_slug != APTITUDE),
        aptitude_stream=tuple(q.question_uid for q in open_questions if q.subject_slug == APTITUDE),
        left_out=left_out,
    )


async def load_goal(db, owner: str) -> GoalDraft | None:
    row = await _owned(db, owner, COLLECTION, GOAL_KEY)
    if row is None:
        return None
    return GoalDraft.model_validate(row.data["goal"])


async def _write(db, owner: str, key: str, data: dict) -> Record:
    await lock_identity(db, COLLECTION, owner, key)
    row = await _owned(db, owner, COLLECTION, key)
    if row and row.data == data:
        return row
    if row is None:
        row = Record(owner_id=owner, collection=COLLECTION, external_id=key, data=data)
        db.add(row)
    else:
        row.data = data
        row.version += 1
        row.updated_at = datetime.now(UTC)
    await db.flush()
    await snapshot_for_sqlite(db, row)
    return row


async def save_goal(db, owner: str, draft: GoalDraft) -> dict:
    saved = await _owned(db, owner, COLLECTION, GOAL_KEY)
    created_at = saved.data.get("created_at") if saved else None
    await _write(
        db,
        owner,
        GOAL_KEY,
        {
            "kind": "goal",
            "goal": draft.model_dump(mode="json"),
            "created_at": created_at or datetime.now(UTC).isoformat(),
        },
    )
    return await status(db, owner)


async def _zone(db, owner: str) -> ZoneInfo:
    config = await get_engine_config(db, owner_id=owner)
    return ZoneInfo(config.time_zone)


def _local_day(value: str | None, zone: ZoneInfo) -> date | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return moment.astimezone(zone).date()


async def load_answers(db, owner: str, goal: GoalDraft, plan: Plan, zone: ZoneInfo):
    """Answered and skipped attempts at goal questions from the goal's start, oldest first."""
    since = datetime.combine(goal.starts_on, time.min, tzinfo=zone).astimezone(UTC)
    since = since.replace(tzinfo=None) - timedelta(days=1)
    rows = (
        await db.scalars(
            select(Record).where(
                Record.owner_id == owner,
                Record.collection == "pyq_attempts",
                Record.deleted_at.is_(None),
                Record.created_at >= since,
            )
        )
    ).all()
    answers: list[Answer] = []
    skips: list[Answer] = []
    for row in rows:
        data = row.data
        uid = data.get("question_uid")
        if uid not in plan.by_uid:
            continue
        day = _local_day(data.get("attempted_at"), zone)
        if day is None or day < goal.starts_on:
            continue
        seconds = data.get("time_spent_sec")
        answer = Answer(
            attempt_id=row.external_id,
            uid=uid,
            day=day,
            at=str(data.get("attempted_at")),
            correct=correct if isinstance(correct := data.get("mark_correct"), bool) else None,
            confidence=sure if isinstance(sure := data.get("confidence"), str) else None,
            seconds=float(seconds) if isinstance(seconds, int | float) and seconds >= 0 else None,
            decision=str(data.get("mark_decision") or ""),
            selected=data.get("selected_answer"),
        )
        (answers if answer.decision in ANSWERED else skips).append(answer)
    answers.sort(key=lambda item: item.at)
    skips.sort(key=lambda item: item.at)
    return answers, skips


async def load_reasons(db, owner: str, goal: GoalDraft, attempt_ids: set[str]) -> dict[str, str]:
    """The one-key reason the learner saved for a wrong answer, by attempt."""
    if not attempt_ids:
        return {}
    since = datetime.combine(goal.starts_on, time.min) - timedelta(days=2)
    rows = (
        await db.scalars(
            select(Record).where(
                Record.owner_id == owner,
                Record.collection == "questions",
                Record.deleted_at.is_(None),
                Record.updated_at >= since,
            )
        )
    ).all()
    reasons: dict[str, str] = {}
    for row in rows:
        source = row.data.get("source_pyq_attempt_id")
        cause = row.data.get("root_cause")
        if source in attempt_ids and isinstance(cause, str) and cause:
            reasons[source] = cause
    return reasons


def _pass_days(answers: list[Answer]) -> dict[str, list[date]]:
    """The distinct days each question was answered; the k-th day is when pass k was reached."""
    days: dict[str, set[date]] = defaultdict(set)
    for answer in answers:
        days[answer.uid].add(answer.day)
    return {uid: sorted(values) for uid, values in days.items()}


def _phase_index(goal: GoalDraft, day: date) -> int | None:
    for index, phase in enumerate(goal.phases):
        if phase.starts_on <= day <= phase.ends_on:
            return index
    return None


def _days(start: date, end: date) -> int:
    return max(0, (end - start).days + 1)


def _expected_through(plan: Plan, pass_index: int, day: date) -> int:
    """Questions the plan expects to have reached this pass by the end of ``day``."""
    goal = plan.goal
    phase = goal.phases[pass_index]
    total = len(plan.questions)
    if day < phase.starts_on:
        return 0
    if day >= phase.ends_on:
        return total
    if pass_index == 0 and goal.practice_until:
        practice_total = len(plan.subject_stream) + len(plan.aptitude_stream)
        practice_days = _days(phase.starts_on, goal.practice_until)
        elapsed = min(_days(phase.starts_on, day), practice_days)
        expected = math.floor(practice_total * elapsed / practice_days)
        for mock in goal.mocks:
            if mock.on <= day:
                expected += len(plan.papers.get(mock.paper_id, ()))
        return min(total, expected)
    return math.floor(total * _days(phase.starts_on, day) / _days(phase.starts_on, phase.ends_on))


def _names(plan: Plan, uids) -> list[str]:
    seen: dict[str, None] = {}
    for uid in uids:
        seen.setdefault(plan.by_uid[uid].subject, None)
    return list(seen)


def _topic_names(plan: Plan, uids, limit: int = 3) -> list[str]:
    seen: dict[str, None] = {}
    for uid in uids:
        seen.setdefault(plan.by_uid[uid].topic, None)
    return list(seen)[:limit]


def _set(
    plan: Plan, uids: list[str], label: str, mode: str = "practice", paper: str | None = None
) -> dict | None:
    if not uids:
        return None
    return {
        "label": label,
        "mode": mode,
        "paper": paper,
        "question_uids": uids,
        "subjects": _names(plan, uids),
        "topics": _topic_names(plan, uids),
        "minutes": math.ceil(sum(target_seconds(plan.by_uid[uid]) for uid in uids) / 60),
    }


def _today_focus(plan: Plan, day: date) -> dict | None:
    goal = plan.goal
    phase_index = _phase_index(goal, day)
    if phase_index is None:
        return None
    if phase_index > 0:
        style = "recall" if phase_index == 1 else "speed"
        return {"kind": "papers", "style": style, "subjects": [], "mock": None}
    for mock in goal.mocks:
        if mock.on == day:
            return {
                "kind": "mock",
                "style": "learn",
                "subjects": [],
                "mock": {
                    "paper_id": mock.paper_id,
                    "label": plan.paper_labels.get(mock.paper_id, mock.paper_id),
                    "sealed": any(uid in plan.sealed for uid in plan.papers.get(mock.paper_id, ())),
                },
            }
    phase = goal.phases[0]
    until = goal.practice_until or phase.ends_on
    if day > until:
        return {"kind": "catch-up", "style": "learn", "subjects": [], "mock": None}
    practice_days = _days(phase.starts_on, until)
    index = _days(phase.starts_on, day)
    stream = plan.subject_stream
    start = math.floor(len(stream) * (index - 1) / practice_days)
    end = math.floor(len(stream) * index / practice_days)
    return {
        "kind": "subjects",
        "style": "learn",
        "subjects": _names(plan, stream[start:end]),
        "mock": None,
    }


def _ordinal_pass(days: dict[str, list[date]], uid: str) -> int:
    return len(days.get(uid, ()))


def _next_sets(plan: Plan, days: dict[str, list[date]], working: int, today: date) -> dict:
    goal = plan.goal
    pending_mocks = [
        {
            "paper_id": mock.paper_id,
            "label": plan.paper_labels.get(mock.paper_id, mock.paper_id),
            "on": mock.on.isoformat(),
            "due": mock.on <= today,
        }
        for mock in goal.mocks
        if any(uid in plan.sealed for uid in plan.papers.get(mock.paper_id, ()))
    ]
    if working == 1:
        subject = [uid for uid in plan.subject_stream if _ordinal_pass(days, uid) < 1]
        aptitude = [uid for uid in plan.aptitude_stream if _ordinal_pass(days, uid) < 1]
        subject_set = subject[:SUBJECT_SET]
        aptitude_set = aptitude[:APTITUDE_SET]
        return {
            "main": _set(plan, subject_set, f"Next {len(subject_set)} questions"),
            "aptitude": _set(plan, aptitude_set, f"Next {len(aptitude_set)} aptitude"),
            "mocks": pending_mocks,
        }
    for paper_id, uids in plan.papers.items():
        remaining = [
            uid for uid in uids if _ordinal_pass(days, uid) < working and uid not in plan.sealed
        ]
        if remaining:
            mode = "exam" if working >= 3 else "practice"
            label = f"{plan.paper_labels[paper_id]}: {len(remaining)} left for pass {working}"
            main = _set(plan, remaining, label, mode, plan.paper_labels[paper_id])
            return {"main": main, "aptitude": None, "mocks": []}
    return {"main": None, "aptitude": None, "mocks": pending_mocks}


def _is_slow(plan: Plan, answer: Answer) -> bool:
    return answer.seconds is not None and answer.seconds > 2 * target_seconds(
        plan.by_uid[answer.uid]
    )


def _shaky(plan: Plan, answer: Answer) -> bool:
    return (
        answer.correct is False
        or answer.confidence in {"medium", "low"}
        or answer.decision == "FIFTY_FIFTY"
        or (answer.correct is True and _is_slow(plan, answer))
    )


def _retry(plan: Plan, answers: list[Answer], days: dict[str, list[date]], today: date):
    latest: dict[str, Answer] = {}
    for answer in answers:
        latest[answer.uid] = answer
    passes = len(plan.goal.phases)
    due = [
        answer
        for answer in latest.values()
        if answer.day <= today - timedelta(days=RETRY_AFTER_DAYS)
        and _shaky(plan, answer)
        and _ordinal_pass(days, answer.uid) < passes
        and answer.uid not in plan.sealed
    ]
    due.sort(key=lambda answer: answer.at)
    return [answer.uid for answer in due[:RETRY_LIMIT]]


def _topics(plan: Plan, answers: list[Answer], reasons: dict[str, str], today: date):
    window_start = today - timedelta(days=TOPIC_WINDOW_DAYS)
    groups: dict[tuple[str, str], dict] = {}
    for answer in answers:
        if not window_start <= answer.day < today:
            continue
        question = plan.by_uid[answer.uid]
        key = (question.subject_slug, question.topic_slug)
        group = groups.setdefault(
            key,
            {
                "subject": question.subject,
                "topic": question.topic,
                "answered": 0,
                "wrong": 0,
                "guessed_right": 0,
                "unsure_right": 0,
                "slow_right": 0,
                "reasons": Counter(),
                "question_uids": [],
            },
        )
        group["answered"] += 1
        if answer.correct is False:
            group["wrong"] += 1
            if answer.attempt_id in reasons:
                group["reasons"][reasons[answer.attempt_id]] += 1
        elif answer.correct is True:
            if answer.confidence == "low":
                group["guessed_right"] += 1
            elif answer.confidence == "medium" or answer.decision == "FIFTY_FIFTY":
                group["unsure_right"] += 1
            elif _is_slow(plan, answer):
                group["slow_right"] += 1
        if _shaky(plan, answer) and answer.uid not in group["question_uids"]:
            group["question_uids"].append(answer.uid)
    ranked = []
    for group in groups.values():
        score = (
            group["wrong"]
            + 0.75 * group["guessed_right"]
            + 0.5 * group["unsure_right"]
            + 0.5 * group["slow_right"]
        )
        if score >= 1:
            ranked.append(
                {
                    **group,
                    "reasons": dict(group["reasons"].most_common()),
                    "score": round(score, 2),
                }
            )
    ranked.sort(key=lambda group: (-group["score"], -group["wrong"], group["topic"]))
    return ranked[:5]


def _day_summary(plan: Plan, answers: list[Answer], skips: list[Answer], reasons, day: date):
    chosen = [answer for answer in answers if answer.day == day]
    by_subject: dict[str, dict] = {}
    for answer in chosen:
        question = plan.by_uid[answer.uid]
        row = by_subject.setdefault(
            question.subject, {"subject": question.subject, "answered": 0, "correct": 0, "secs": []}
        )
        row["answered"] += 1
        row["correct"] += answer.correct is True
        if answer.seconds is not None:
            row["secs"].append(answer.seconds)
    seconds = [answer.seconds for answer in chosen if answer.seconds is not None]
    return {
        "day": day.isoformat(),
        "answered": len(chosen),
        "questions": len({answer.uid for answer in chosen}),
        "correct": sum(answer.correct is True for answer in chosen),
        "wrong": sum(answer.correct is False for answer in chosen),
        "guessed_right": sum(
            answer.correct is True and answer.confidence == "low" for answer in chosen
        ),
        "unsure_right": sum(
            answer.correct is True and answer.confidence == "medium" for answer in chosen
        ),
        "slow_right": sum(answer.correct is True and _is_slow(plan, answer) for answer in chosen),
        "skipped": sum(1 for skip in skips if skip.day == day),
        "minutes": round(sum(seconds) / 60) if seconds else 0,
        "median_seconds": round(median(seconds)) if seconds else None,
        "reasons": dict(
            Counter(
                reasons[answer.attempt_id]
                for answer in chosen
                if answer.correct is False and answer.attempt_id in reasons
            ).most_common()
        ),
        "by_subject": [
            {
                "subject": row["subject"],
                "answered": row["answered"],
                "correct": row["correct"],
                "median_seconds": round(median(row["secs"])) if row["secs"] else None,
            }
            for row in sorted(by_subject.values(), key=lambda item: -item["answered"])
        ],
    }


async def _latest_review(db, owner: str, today: date) -> dict | None:
    rows = (
        await db.scalars(
            select(Record)
            .where(
                Record.owner_id == owner,
                Record.collection == COLLECTION,
                Record.deleted_at.is_(None),
                Record.external_id.like(f"{REVIEW_PREFIX}%"),
                Record.external_id <= f"{REVIEW_PREFIX}{today.isoformat()}",
            )
            .order_by(Record.external_id.desc())
            .limit(1)
        )
    ).all()
    return rows[0].data if rows else None


async def _exam_open(db, owner: str) -> bool:
    try:
        await ensure_no_exam(db, owner)
    except HTTPException:
        return True
    return False


async def status(db, owner: str, today: date | None = None) -> dict:
    goal = await load_goal(db, owner)
    if goal is None:
        return {"goal": None}
    zone = await _zone(db, owner)
    today = today or datetime.now(zone).date()
    plan = await build_plan(db, owner, goal)
    answers, skips = await load_answers(db, owner, goal, plan, zone)
    reasons = await load_reasons(db, owner, goal, {answer.attempt_id for answer in answers})
    days = _pass_days(answers)
    total = len(plan.questions)
    passes = len(goal.phases)

    pass_rows = []
    for index, phase in enumerate(goal.phases):
        reached = [uid for uid, values in days.items() if len(values) > index]
        pass_rows.append(
            {
                "pass": index + 1,
                "done": len(reached),
                "total": total,
                "starts_on": phase.starts_on.isoformat(),
                "due_on": phase.ends_on.isoformat(),
                "gained_today": sum(1 for uid in reached if days[uid][index] == today),
            }
        )
    working = next((row["pass"] for row in pass_rows if row["done"] < total), None)

    phase_index = _phase_index(goal, today)
    if today < goal.starts_on:
        state = "not-started"
    elif working is None:
        state = "finished"
    elif today > goal.ends_on:
        state = "overdue"
    else:
        state = "active"

    pace = None
    today_row = None
    if phase_index is not None and working is not None:
        phase = goal.phases[phase_index]
        row = pass_rows[phase_index]
        done_before = row["done"] - row["gained_today"]
        expected_before = _expected_through(plan, phase_index, today - timedelta(days=1))
        per_day = total / _days(phase.starts_on, phase.ends_on)
        gap = done_before - expected_before
        days_left = _days(today, phase.ends_on)
        target = math.ceil(max(0, total - done_before) / days_left) if days_left else 0
        pace = {
            "pass": phase_index + 1,
            "gap": gap,
            "days": round(gap / per_day, 1) if per_day else 0.0,
            "state": "on-pace" if abs(gap) < per_day / 2 else ("ahead" if gap > 0 else "behind"),
            "per_day": math.ceil(per_day),
        }
        answered_today = {answer.uid for answer in answers if answer.day == today}
        today_row = {
            "pass": phase_index + 1,
            "target": target,
            "gained": row["gained_today"],
            "answered": len(answered_today),
            "other_passes": len(answered_today) - row["gained_today"],
            "focus": _today_focus(plan, today),
        }

    held = await _exam_open(db, owner)
    payload = {
        "goal": {
            "title": goal.title,
            "starts_on": goal.starts_on.isoformat(),
            "ends_on": goal.ends_on.isoformat(),
            "from_year": goal.from_year,
            "to_year": goal.to_year,
            "passes": passes,
            "total": total,
            "papers": len(plan.papers),
            "excluded_subjects": _subject_names(goal.excluded_subjects),
            "excluded_topics": _topic_labels(goal.excluded_topics),
            "left_out": plan.left_out,
            "review_time": goal.review_time,
        },
        "today": today.isoformat(),
        "days_left": _days(today, goal.ends_on) if today <= goal.ends_on else 0,
        "state": state,
        "working_pass": working,
        "passes": pass_rows,
        "pace": pace,
        "today_progress": today_row,
        "held_for_exam": held,
    }
    if held:
        hidden = {"next": None, "retry": [], "topics": [], "yesterday": None, "review": None}
        return payload | hidden

    review = await _latest_review(db, owner, today)
    if review:
        review_day = date.fromisoformat(review["day"])
        answered_since = {answer.uid for answer in answers if answer.day >= review_day}
        review = review | {
            "question_uids_left": [
                uid
                for uid in review.get("question_uids", [])
                if uid not in answered_since and uid in plan.by_uid and uid not in plan.sealed
            ]
        }
    return payload | {
        "next": _next_sets(plan, days, working, today) if working else None,
        "retry": _retry(plan, answers, days, today),
        "topics": _topics(plan, answers, reasons, today),
        "yesterday": _day_summary(plan, answers, skips, reasons, today - timedelta(days=1)),
        "review": review,
    }


def _subject_names(slugs: list[str]) -> list[str]:
    bank = active_bank()
    names = {q.subject_slug: q.subject for q in bank.questions}
    return [names.get(slug, slug) for slug in slugs]


def _topic_labels(slugs: list[str]) -> list[str]:
    bank = active_bank()
    names = {q.topic_slug: q.topic for q in bank.questions}
    return [names.get(slug, slug.replace("-", " ").capitalize()) for slug in slugs]


def _plain(markup: str, limit: int = 400) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", markup or ""))
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


async def review_context(db, owner: str, day: date | None = None) -> dict:
    """What the morning review reads: status plus every answer of one study day."""
    await ensure_no_exam(db, owner)
    goal = await load_goal(db, owner)
    if goal is None:
        raise HTTPException(404, "No study goal is saved yet")
    zone = await _zone(db, owner)
    today = datetime.now(zone).date()
    day = day or today - timedelta(days=1)
    plan = await build_plan(db, owner, goal)
    answers, skips = await load_answers(db, owner, goal, plan, zone)
    reasons = await load_reasons(db, owner, goal, {answer.attempt_id for answer in answers})
    days = _pass_days(answers)

    def detail(answer: Answer, with_text: bool) -> dict:
        question = plan.by_uid[answer.uid]
        row = {
            "question_uid": answer.uid,
            "paper": _paper_label(question),
            "subject": question.subject,
            "topic": question.topic,
            "marks": question.marks,
            "type": question.question_type,
            "seconds": answer.seconds,
            "target_seconds": target_seconds(question),
            "correct": answer.correct,
            "how_sure": {"high": "sure", "medium": "unsure", "low": "guess"}.get(
                answer.confidence or "", None
            ),
            "reason": reasons.get(answer.attempt_id),
            "pass": days[answer.uid].index(answer.day) + 1,
        }
        if with_text:
            row |= {
                "selected": answer.selected,
                "key": question.answer,
                "question": _plain(question.practice_html or question.html),
            }
        return row

    recent = (
        await db.scalars(
            select(Record)
            .where(
                Record.owner_id == owner,
                Record.collection == COLLECTION,
                Record.deleted_at.is_(None),
                Record.external_id.like(f"{REVIEW_PREFIX}%"),
            )
            .order_by(Record.external_id.desc())
            .limit(3)
        )
    ).all()
    return {
        "day": day.isoformat(),
        "status": await status(db, owner, today),
        "answers": [
            detail(answer, _shaky(plan, answer)) for answer in answers if answer.day == day
        ],
        "skipped": [
            {"question_uid": skip.uid, "subject": plan.by_uid[skip.uid].subject}
            for skip in skips
            if skip.day == day
        ],
        "retry_candidates": [
            detail(next(a for a in reversed(answers) if a.uid == uid), True)
            for uid in _retry(plan, answers, days, today)
        ],
        "recent_reviews": [
            {key: row.data.get(key) for key in ("day", "summary", "topics")} for row in recent
        ],
        "rules": {
            "question_uids": "Pick at most 40 goal questions; sealed 2026 papers stay out.",
            "basis": "your-reasons = the learner's own one-key reason; numbers = counts and "
            "times; assistant-hypothesis = your guess at a cause. Never present a guess as fact.",
        },
    }


async def save_review(db, owner: str, draft: ReviewDraft) -> dict:
    await ensure_no_exam(db, owner)
    goal = await load_goal(db, owner)
    if goal is None:
        raise HTTPException(404, "No study goal is saved yet")
    plan = await build_plan(db, owner, goal)
    unknown = [uid for uid in draft.question_uids if uid not in plan.by_uid]
    if unknown:
        raise HTTPException(422, f"These questions are not part of the goal: {', '.join(unknown)}")
    sealed = [uid for uid in draft.question_uids if uid in plan.sealed]
    if sealed:
        raise HTTPException(422, "Questions from a sealed paper cannot be listed before its mock")
    await _write(
        db,
        owner,
        f"{REVIEW_PREFIX}{draft.day.isoformat()}",
        {
            "kind": "review",
            **draft.model_dump(mode="json"),
            "written_at": datetime.now(UTC).isoformat(),
        },
    )
    return await status(db, owner)
