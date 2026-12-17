"""The re-attempt debrief: one day's re-attempts, a walkthrough for each one that needs it, and
original similar questions to answer straight after.

Attempts, re-attempt schedules and the learner's own notes are only read. The scheduled check
writes walkthroughs through this API and never answers anything. An answer to a similar question
is saved once and never changes. Keys and explanations of similar questions leave the API only
after the learner has answered. See docs/reattempt-debrief.md.
"""

from __future__ import annotations

import math
import re
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import select

from app.db.models import Record
from app.services import practice_coach
from app.services.memory_learning_engine import get_engine_config
from app.services.records import lock_identity, snapshot_for_sqlite
from app.services.skill_coach import ensure_no_exam
from app.services.study_memory import _owned

COLLECTION = "reattempt_debrief"
#: When the scheduled check runs, in the learner's time zone. The task's schedule matches.
CHECK_HOURS = (9, 11, 13, 15, 17, 19, 21, 23)
#: How long a scheduled run holds the questions it took, so a run that starts meanwhile writes
#: different ones.
CLAIM_MINUTES = 150
#: The most questions one check hands out.
MAX_CLAIM = 8
#: The most similar questions one walkthrough collects, follow-ups and revisions included.
MAX_SIMILAR = 14
#: A walkthrough's own set: four or five questions that climb these levels in order.
SET_SIZE = (4, 5)
#: Level 1 is a moderate GATE question; level 3 is as hard as GATE gets, never beyond it.
DIFFICULTY = ("moderate", "hard", "toughest")
LETTERS = ("A", "B", "C", "D", "E", "F")
CONFIDENCE = frozenset({"high", "medium", "low"})
#: Most urgent first: a wrong answer given with high confidence usually means a wrong rule.
CATEGORY_ORDER = (
    "wrong-sure",
    "wrong-unsure",
    "right-unsure",
    "skipped",
    "right-sure",
    "ungraded",
)
NEEDS_WALKTHROUGH = frozenset(CATEGORY_ORDER[:4])
#: In a finished test every answered question gets a walkthrough, right and sure ones too;
#: the wrong and unsure ones are written first. Only questions with no key are left out.
TEST_NEEDS = frozenset(CATEGORY_ORDER[:5])
#: The scheduled check writes walkthroughs for tests finished on or after this day (the
#: learner asked on 17 December 2026 for every test from the four days before onwards).
TESTS_SINCE = date(2026, 12, 13)
PROVENANCE = "Assistant-written walkthrough. Similar questions are original, not official PYQs."
HOLD = "An exam is open or paused. Finish it first; the debrief waits here."
IMAGE = re.compile(r"<img[^>]+src=\"(/pyq/[^\"]+)\"", re.IGNORECASE)


def _text(max_length: int, min_length: int = 1):
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length),
    ]


Letter = Literal["A", "B", "C", "D", "E", "F"]
Confidence = Literal["high", "medium", "low"]
Answer = Letter | list[Letter] | float


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Similar(Draft):
    """One original question in the spirit of the re-attempted one. Its key was checked."""

    type: Literal["MCQ", "MSQ", "NAT"]
    #: What the question makes the learner do: spot the idea, use it, test its edge, notice a
    #: subtle point, choose a method, or run the idea backwards.
    kind: Literal["recognition", "application", "boundary", "nuance", "approach", "reverse"]
    difficulty: Literal["moderate", "hard", "toughest"]
    prompt: _text(5000)
    choices: list[_text(600)] | None = Field(default=None, min_length=2, max_length=6)
    answer: Answer
    tolerance: float = Field(default=0, ge=0)
    unit: _text(40) | None = None
    #: What this question tests and why it is worth doing, shown with the key.
    idea: _text(1000, 10)
    #: The full solution: every intermediate step, what each symbol means, and why it works.
    explanation: _text(12000, 200)
    #: Why each choice is right or wrong, in the order of the choices. MCQ and MSQ only.
    choice_notes: list[_text(1500)] | None = None
    #: The tempting wrong path and exactly where it breaks.
    trap: _text(2500) | None = None
    #: The picture behind this question in plain words, before any rule.
    intuition: _text(3000, 40)
    #: The fastest safe route in the exam: a shortcut, an elimination or a check.
    gate_trick: _text(1500, 20)
    #: One to three lines worth memorising from this question.
    remember: list[_text(300, 3)] = Field(min_length=1, max_length=3)
    #: How the key was checked, for example "Solved twice; computed in Python".
    checked_by: _text(300, 3)

    @model_validator(mode="after")
    def check_key(self):
        if self.type == "NAT":
            if self.choices or self.choice_notes:
                raise ValueError("A NAT question has no choices")
            if not isinstance(self.answer, float) or not math.isfinite(self.answer):
                raise ValueError("A NAT key is a number")
            return self
        if not self.choices:
            raise ValueError(f"An {self.type} question needs choices")
        if not self.choice_notes or len(self.choice_notes) != len(self.choices):
            raise ValueError("Explain every choice: one note per choice, in order")
        if self.tolerance or self.unit:
            raise ValueError("Only NAT questions have a tolerance or a unit")
        keys = [self.answer] if isinstance(self.answer, str) else self.answer
        if not isinstance(keys, list) or (self.type == "MCQ") != isinstance(self.answer, str):
            raise ValueError("An MCQ key is one letter; an MSQ key is a list of letters")
        if not keys or len(set(keys)) != len(keys):
            raise ValueError("A letter appears twice in the key")
        allowed = LETTERS[: len(self.choices)]
        if any(key not in allowed for key in keys):
            raise ValueError(f"The key must be one of the {len(self.choices)} choices")
        seen = {" ".join(choice.lower().split()) for choice in self.choices}
        if len(seen) != len(self.choices):
            raise ValueError("Two choices say the same thing")
        if self.type == "MSQ":
            self.answer = sorted(keys)
        return self


class Basic(Draft):
    name: _text(80, 2)
    body: _text(6000)


class Symbol(Draft):
    """One symbol or formula and what it stands for, read aloud in words."""

    symbol: _text(200)
    meaning: _text(1000)


class Step(Draft):
    """One step of the solution: the working with every number shown, and why it is done."""

    title: _text(160, 3)
    work: _text(6000)
    why: _text(2500) | None = None


class Slip(Draft):
    your_answer: _text(2000)
    hypothesis: _text(2500)


def _climbs(questions: list[Similar]) -> list[Similar]:
    levels = [DIFFICULTY.index(question.difficulty) for question in questions]
    if levels != sorted(levels):
        raise ValueError("Order the similar questions from level 1 (moderate) up")
    return questions


class WalkthroughDraft(Draft):
    question_uid: _text(120)
    title: _text(120, 3)
    #: The question in words, so it can be read without the image.
    question_text: _text(5000) | None = None
    #: The picture before the rules: what is really going on, in plain words or an analogy.
    intuition: _text(5000, 80)
    #: First principles: each idea the question rests on, from the ground up.
    basics: list[Basic] = Field(min_length=1, max_length=8)
    #: Every symbol and formula used below, with what it means and its unit.
    notation: list[Symbol] = Field(default_factory=list, max_length=20)
    #: How those basics meet in this question: the plan, and how to recognise it next time.
    build_up: _text(6000)
    steps: list[Step] = Field(min_length=2, max_length=16)
    answer: _text(1500)
    #: The author confirms the worked answer equals the official key. Anything else is refused.
    key_check: Literal["matches-key"]
    #: The answer checked another way: a second method, a limiting case or a sanity check.
    cross_check: _text(4000) | None = None
    #: Subtle points: what changes if one detail changes, and the traps examiners set.
    nuances: list[_text(2000, 20)] = Field(min_length=1, max_length=8)
    #: GATE tricks and tips: shortcuts, eliminations, quick checks and time savers for this
    #: kind of question, each with why it is safe.
    gate_tricks: list[_text(2000, 20)] = Field(min_length=1, max_length=6)
    #: An assistant hypothesis about the slip, kept apart from the learner's own note.
    likely_slip: Slip | None = None
    remember: list[_text(300, 3)] = Field(min_length=1, max_length=6)
    #: Four or five questions, level 1 first.
    similar: list[Similar] = Field(min_length=SET_SIZE[0], max_length=SET_SIZE[1])
    provenance: _text(200, 3) = PROVENANCE

    @model_validator(mode="after")
    def check_set(self):
        _climbs(self.similar)
        if len({question.difficulty for question in self.similar}) < 2:
            raise ValueError("Use at least two levels in the set")
        if self.similar[0].difficulty != "moderate":
            raise ValueError("Start the set at level 1 (moderate)")
        return self


class SimilarAppend(Draft):
    similar: list[Similar] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def check_order(self):
        _climbs(self.similar)
        return self


class AnswerDraft(Draft):
    answer: Answer
    confidence: Confidence
    time_spent_sec: int | None = Field(default=None, ge=0, le=36_000)


class FeelingDraft(Draft):
    feeling: Literal["clear", "shaky"]


# ---------------------------------------------------------------------------------------------
# Answers and triage


def normalise(raw: Any, kind: str) -> Any:
    """rebuild's saved answer as a letter, a sorted list of letters or a number."""
    if raw is None or raw == "":
        return None
    if kind == "NAT":
        try:
            value = float(raw.strip()) if isinstance(raw, str) else float(raw)
        except (TypeError, ValueError):
            return None
        return value if math.isfinite(value) else None
    items = raw if isinstance(raw, list) else re.split(r"[\s,;]+", str(raw))
    letters = sorted({str(item).strip().upper() for item in items} & set(LETTERS))
    if not letters:
        return None
    if kind == "MCQ":
        return letters[0] if len(letters) == 1 else None
    return letters


def grade(kind: str, answer: Any, key: Any, tolerance: float | None = 0) -> bool:
    if kind == "NAT":
        if not isinstance(answer, (int, float)) or not isinstance(key, (int, float)):
            return False
        return abs(answer - key) <= (tolerance or 0) + 1e-9
    if kind == "MCQ" and (isinstance(answer, list) or isinstance(key, list)):
        return False
    given = sorted(answer if isinstance(answer, list) else [answer])
    wanted = sorted(key if isinstance(key, list) else [key])
    return given == wanted


def answer_misfit(kind: str, answer: Any, choice_count: int | None) -> str | None:
    if kind == "NAT":
        return None if isinstance(answer, float) else "Enter a number."
    letters = answer if isinstance(answer, list) else [answer]
    if any(not isinstance(letter, str) for letter in letters):
        return "Choose one of the options."
    if kind == "MCQ" and (isinstance(answer, list) or len(letters) != 1):
        return "Choose one option."
    if any(letter not in LETTERS[: choice_count or len(LETTERS)] for letter in letters):
        return "That option is not on this question."
    return None


def categorise(outcome: str, confidence: str | None) -> str:
    if outcome == "wrong":
        return "wrong-sure" if confidence == "high" else "wrong-unsure"
    if outcome == "right":
        return "right-sure" if confidence == "high" else "right-unsure"
    return outcome


def _moment(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def _local_day(value: Any, zone: ZoneInfo) -> date | None:
    moment = _moment(value)
    return moment.astimezone(zone).date() if moment else None


def reattempt(row: Record, zone: ZoneInfo, context: dict | None = None) -> dict:
    """One re-attempt receipt as the debrief shows it."""
    raw = row.data
    snap = raw.get("question_snapshot") if isinstance(raw.get("question_snapshot"), dict) else {}
    kind = str(raw.get("question_type") or snap.get("type") or "MCQ").upper()
    if kind not in {"MCQ", "MSQ", "NAT"}:
        kind = "MCQ"
    selected = normalise(raw.get("selected_answer"), kind)
    key = normalise(raw.get("correct_answer"), kind)
    tolerance_raw = snap.get("tolerance")
    tolerance = (
        tolerance_raw["abs"]
        if isinstance(tolerance_raw, dict) and isinstance(tolerance_raw.get("abs"), (int, float))
        else (0 if kind == "NAT" else None)
    )
    skipped = raw.get("mark_decision") == "SKIP" or selected is None
    if skipped:
        outcome = "skipped"
    elif raw.get("mark_correct") is True:
        outcome = "right"
    elif raw.get("mark_correct") is False:
        outcome = "wrong"
    elif key is not None:
        outcome = "right" if grade(kind, selected, key, tolerance) else "wrong"
    else:
        outcome = "ungraded"
    confidence = None if skipped or raw.get("confidence") not in CONFIDENCE else raw["confidence"]
    html = str(snap.get("html") or "")
    image = IMAGE.search(html)
    marks = raw.get("question_marks", snap.get("marks"))
    year = snap.get("year") if isinstance(snap.get("year"), int) else raw.get("year")
    local_day = _local_day(raw.get("attempted_at"), zone)
    return {
        "attempt_id": row.external_id,
        "day": local_day.isoformat() if local_day else None,
        "attempted_at": raw.get("attempted_at"),
        "question_uid": str(raw.get("question_uid")),
        "reattempt_id": str(raw["reattempt_id"]) if raw.get("reattempt_id") else None,
        "round": raw.get("reattempt_round")
        if isinstance(raw.get("reattempt_round"), int)
        else None,
        "paper_label": str(snap.get("paper_label") or f"GATE {raw.get('year') or ''}").strip(),
        "question_number": str(snap["number"]) if snap.get("number") is not None else None,
        "year": year if isinstance(year, int) else None,
        "subject": str(raw.get("subject") or snap.get("subject") or "Unknown subject"),
        "topic": snap.get("topic") if isinstance(snap.get("topic"), str) else None,
        "type": kind,
        "marks": marks if isinstance(marks, (int, float)) else None,
        "question_html": html,
        "image_path": image.group(1) if image else None,
        "selected": selected,
        "key": key,
        "tolerance": tolerance,
        "outcome": outcome,
        "confidence": confidence,
        "time_spent_sec": raw.get("time_spent_sec")
        if isinstance(raw.get("time_spent_sec"), (int, float))
        else None,
        "category": categorise(outcome, confidence),
        "first_attempt": (context or {}).get("first_attempt"),
        "learner_note": (context or {}).get("learner_note"),
    }


def finals(receipts: list[dict]) -> list[tuple[dict, int]]:
    """The receipt that stands for each question on a day: the last answer beats skips."""
    by_question: dict[str, list[dict]] = defaultdict(list)
    for receipt in receipts:
        by_question[receipt["question_uid"]].append(receipt)
    chosen = []
    for rows in by_question.values():
        rows.sort(key=lambda row: _moment(row["attempted_at"]) or datetime.min.replace(tzinfo=UTC))
        answered = [row for row in rows if row["outcome"] != "skipped"]
        chosen.append(((answered or rows)[-1], len(rows)))
    chosen.sort(
        key=lambda pair: (
            CATEGORY_ORDER.index(pair[0]["category"]),
            _moment(pair[0]["attempted_at"]) or datetime.min.replace(tzinfo=UTC),
        )
    )
    return chosen


def counts(rows: list[dict]) -> dict:
    result = dict.fromkeys(
        ("answered", "wrong", "wrong_sure", "right", "right_unsure", "skipped", "medium", "low"), 0
    )
    result["questions"] = len(rows)
    for row in rows:
        answered = row["outcome"] != "skipped"
        result["answered"] += answered
        result["wrong"] += row["outcome"] == "wrong"
        result["wrong_sure"] += row["category"] == "wrong-sure"
        result["right"] += row["outcome"] == "right"
        result["right_unsure"] += row["category"] == "right-unsure"
        result["skipped"] += not answered
        result["medium"] += answered and row["confidence"] == "medium"
        result["low"] += answered and row["confidence"] == "low"
    return result


def next_check_at(now: datetime, zone: ZoneInfo) -> str:
    local = now.astimezone(zone)
    for offset in (0, 1):
        day = local.date() + timedelta(days=offset)
        for hour in CHECK_HOURS:
            moment = datetime(day.year, day.month, day.day, hour, tzinfo=zone)
            if moment > local:
                return moment.astimezone(UTC).isoformat()
    raise AssertionError("CHECK_HOURS is empty")


# ---------------------------------------------------------------------------------------------
# Reading rebuild's records


async def _zone(db, owner: str) -> ZoneInfo:
    config = await get_engine_config(db, owner_id=owner)
    return ZoneInfo(config.time_zone)


async def _receipt_rows(db, owner: str, *, uid: str | None = None) -> list[Record]:
    query = select(Record).where(
        Record.owner_id == owner,
        Record.collection == "pyq_attempts",
        Record.deleted_at.is_(None),
        Record.data["reattempt_id"].as_string().is_not(None),
    )
    if uid is not None:
        query = query.where(Record.data["question_uid"].as_string() == uid)
    rows = (await db.scalars(query)).all()
    return [row for row in rows if row.data.get("reattempt_id") and row.data.get("question_uid")]


async def _receipts(db, owner: str, zone: ZoneInfo, *, uid: str | None = None) -> list[dict]:
    rows = await _receipt_rows(db, owner, uid=uid)
    return [item for item in (reattempt(row, zone) for row in rows) if item["day"]]


async def _row(db, owner: str, collection: str, external_id: Any) -> Record | None:
    if not isinstance(external_id, str) or not external_id:
        return None
    return await _owned(db, owner, collection, external_id)


async def _context(db, owner: str, receipt: dict) -> dict:
    """The first attempt at this question and what the learner wrote about it themselves."""
    schedule = await _row(db, owner, "reattempts", receipt["reattempt_id"])
    item = await _row(
        db, owner, "learning_items", (schedule.data if schedule else {}).get("learning_item_id")
    )
    origin_id = (item.data if item else {}).get("origin_pyq_attempt_id")
    origin = (
        await _row(db, owner, "pyq_attempts", origin_id)
        if origin_id and origin_id != receipt["attempt_id"]
        else None
    )
    journal = await _row(
        db, owner, "questions", (schedule.data if schedule else {}).get("question_id")
    )
    signal = None
    for attempt_id in (receipt["attempt_id"], origin_id):
        if not attempt_id:
            continue
        row = await _row(
            db, owner, practice_coach.COLLECTION, practice_coach.identity("signal", attempt_id)
        )
        if row and row.data.get("flag") not in (None, "none"):
            signal = row.data
            break
    first = None
    if origin:
        data = origin.data
        kind = receipt["type"]
        first = {
            "attempted_at": data.get("attempted_at"),
            "selected": normalise(data.get("selected_answer"), kind),
            "confidence": data.get("confidence") if data.get("confidence") in CONFIDENCE else None,
            "time_spent_sec": data.get("time_spent_sec"),
            "correct": data.get("mark_correct"),
        }
    journal_data = journal.data if journal else {}
    note = {
        "reason": journal_data.get("root_cause") or None,
        "fix": journal_data.get("trigger_sentence") or None,
        "pattern": journal_data.get("pattern_name") or None,
        "flag": (signal or {}).get("flag"),
        "note": (signal or {}).get("note") or None,
    }
    return {
        "first_attempt": first,
        "learner_note": note if any(note.values()) else None,
    }


async def _exam_open(db, owner: str) -> bool:
    try:
        await ensure_no_exam(db, owner)
    except HTTPException:
        return True
    return False


# ---------------------------------------------------------------------------------------------
# The debrief's own records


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


async def _all(db, owner: str, prefix: str) -> dict[str, dict]:
    rows = (
        await db.scalars(
            select(Record).where(
                Record.owner_id == owner,
                Record.collection == COLLECTION,
                Record.deleted_at.is_(None),
                Record.external_id.startswith(prefix),
            )
        )
    ).all()
    return {row.external_id[len(prefix) :]: row.data for row in rows}


class Saved:
    """Everything the debrief has stored, read once per request."""

    def __init__(self, walkthroughs: dict, answers: dict, feelings: dict):
        self.walkthroughs = walkthroughs
        self.answers = answers
        self.feelings = feelings

    @classmethod
    async def load(cls, db, owner: str) -> Saved:
        return cls(
            await _all(db, owner, "walkthrough:"),
            await _all(db, owner, "answer:"),
            await _all(db, owner, "feeling:"),
        )

    def progress(self, uid: str) -> dict:
        similar = (self.walkthroughs.get(uid) or {}).get("similar", [])
        given = [self.answers[q["id"]] for q in similar if q["id"] in self.answers]
        return {
            "total": len(similar),
            "answered": len(given),
            "right": sum(1 for answer in given if answer["correct"]),
        }

    def feeling(self, uid: str) -> str | None:
        return (self.feelings.get(uid) or {}).get("feeling")


def _result(question: dict, answer: dict | None) -> dict | None:
    if answer is None:
        return None
    return {
        "answer": answer["answer"],
        "confidence": answer["confidence"],
        "correct": answer["correct"],
        "answered_at": answer["answered_at"],
        "time_spent_sec": answer.get("time_spent_sec"),
        "key": question["answer"],
        "tolerance": question.get("tolerance") if question["type"] == "NAT" else None,
        "idea": question.get("idea"),
        "explanation": question["explanation"],
        "choice_notes": question.get("choice_notes"),
        "trap": question.get("trap"),
        "intuition": question.get("intuition"),
        "gate_trick": question.get("gate_trick"),
        "remember": question.get("remember"),
        "checked_by": question["checked_by"],
    }


def _similar_view(question: dict, answer: dict | None) -> dict:
    """A similar question without its key or explanation until it has been answered."""
    return {
        "id": question["id"],
        "position": question["position"],
        "type": question["type"],
        "kind": question["kind"],
        "difficulty": question.get("difficulty"),
        "prompt": question["prompt"],
        "choices": question.get("choices"),
        "unit": question.get("unit"),
        "added_at": question["added_at"],
        "result": _result(question, answer),
    }


def _walkthrough_view(stored: dict, saved: Saved) -> dict:
    uid = stored["question_uid"]
    content = {
        key: stored.get(key)
        for key in (
            "question_uid",
            "title",
            "question_text",
            "intuition",
            "basics",
            "notation",
            "build_up",
            "steps",
            "answer",
            "cross_check",
            "nuances",
            "gate_tricks",
            "likely_slip",
            "remember",
            "provenance",
            "created_at",
            "updated_at",
            "revised_at",
        )
    }
    return {
        **content,
        "similar": [_similar_view(q, saved.answers.get(q["id"])) for q in stored["similar"]],
        "feeling": saved.feeling(uid),
    }


def _store_similar(questions: list[Similar], start: int, now: str) -> list[dict]:
    stored = []
    for offset, question in enumerate(questions):
        data = question.model_dump(mode="json")
        if question.type != "NAT":
            data.pop("tolerance")
        stored.append(
            {"id": str(uuid.uuid4()), "position": start + offset, "added_at": now, **data}
        )
    return stored


def _state(final: dict, saved: Saved, needs: frozenset = NEEDS_WALKTHROUGH) -> str:
    if final["question_uid"] in saved.walkthroughs:
        return "ready"
    return "waiting" if final["category"] in needs else "not-needed"


# ---------------------------------------------------------------------------------------------
# Views


async def days(db, owner: str, limit: int = 30) -> list[dict]:
    zone = await _zone(db, owner)
    saved = await Saved.load(db, owner)
    by_day: dict[str, list[dict]] = defaultdict(list)
    for receipt in await _receipts(db, owner, zone):
        by_day[receipt["day"]].append(receipt)
    result = []
    for day in sorted(by_day, reverse=True)[:limit]:
        chosen = [final for final, _ in finals(by_day[day])]
        states = [_state(final, saved) for final in chosen]
        result.append(
            {
                "day": day,
                "counts": counts(chosen),
                "ready": states.count("ready"),
                "waiting": states.count("waiting"),
            }
        )
    return result


async def day_view(db, owner: str, day: date | None = None, now: datetime | None = None) -> dict:
    zone = await _zone(db, owner)
    now = now or datetime.now(UTC)
    today = now.astimezone(zone).date()
    day = day or today
    saved = await Saved.load(db, owner)
    receipts = [r for r in await _receipts(db, owner, zone) if r["day"] == day.isoformat()]
    items = []
    for final, count in finals(receipts):
        uid = final["question_uid"]
        state = _state(final, saved)
        practice = saved.progress(uid)
        items.append(
            {
                "reattempt": final,
                "receipts": count,
                "walkthrough": state,
                "title": (saved.walkthroughs.get(uid) or {}).get("title"),
                "practice": practice,
                "feeling": saved.feeling(uid),
                "done": state == "not-needed"
                or (
                    state == "ready"
                    and practice["total"] > 0
                    and practice["answered"] == practice["total"]
                ),
            }
        )
    check = await _owned(db, owner, COLLECTION, f"check:{day.isoformat()}")
    return {
        "day": day.isoformat(),
        "today": today.isoformat(),
        "check": check.data if check else None,
        "counts": counts([item["reattempt"] for item in items]),
        "items": items,
        "next_check_at": next_check_at(now, zone) if day == today else None,
        "hold": HOLD if await _exam_open(db, owner) else None,
    }


async def question_view(
    db, owner: str, uid: str, day: date | None = None, now: datetime | None = None
) -> dict:
    zone = await _zone(db, owner)
    now = now or datetime.now(UTC)
    receipts = await _receipts(db, owner, zone, uid=uid)
    if not receipts:
        raise HTTPException(404, "There is no re-attempt of that question yet.")
    on_day = [r for r in receipts if day is None or r["day"] == day.isoformat()]
    if not on_day:
        raise HTTPException(404, "That question was not re-attempted on that day.")
    latest_day = max(r["day"] for r in on_day)
    final, _ = finals([r for r in on_day if r["day"] == latest_day])[0]
    final = {**final, **await _context(db, owner, final)}
    history = sorted(
        receipts,
        key=lambda r: _moment(r["attempted_at"]) or datetime.min.replace(tzinfo=UTC),
        reverse=True,
    )
    saved = await Saved.load(db, owner)
    stored = saved.walkthroughs.get(uid)
    today = now.astimezone(zone).date().isoformat()
    return {
        "day": latest_day,
        "reattempt": final,
        "history": history,
        "walkthrough": _walkthrough_view(stored, saved) if stored else None,
        "walkthrough_state": _state(final, saved),
        "next_check_at": next_check_at(now, zone) if latest_day == today else None,
        "hold": HOLD if await _exam_open(db, owner) else None,
    }


# ---------------------------------------------------------------------------------------------
# Finished tests
#
# A finished PYQ practice set or exam can have walkthroughs too, for every question answered in
# it (the wrong, unsure and skipped ones are written first). A question has one walkthrough
# however it was reached, so a later re-attempt of the same question shows the same walkthrough.


def _words(slug: str) -> str:
    return slug.replace("-", " ").strip()


async def _test_rows(
    db, owner: str, *, test_id: str | None = None, uid: str | None = None
) -> list[Record]:
    query = select(Record).where(
        Record.owner_id == owner,
        Record.collection == "pyq_attempts",
        Record.deleted_at.is_(None),
        Record.data["pyq_session_id"].as_string().is_not(None),
    )
    if test_id is not None:
        query = query.where(Record.data["pyq_session_id"].as_string() == test_id)
    if uid is not None:
        query = query.where(Record.data["question_uid"].as_string() == uid)
    rows = (await db.scalars(query)).all()
    return [row for row in rows if row.data.get("pyq_session_id") and row.data.get("question_uid")]


def _last_answers(receipts: list[dict]) -> list[dict]:
    """One receipt per question: the answer it was left with when the test ended."""
    latest: dict[str, dict] = {}
    for receipt in receipts:
        uid = receipt["question_uid"]
        when = _moment(receipt["attempted_at"]) or now_min()
        if uid not in latest or when >= (_moment(latest[uid]["attempted_at"]) or now_min()):
            latest[uid] = receipt
    return list(latest.values())


async def _finished_test(db, owner: str, test_id: str) -> Record:
    row = await _row(db, owner, "pyq_sessions", test_id)
    if row is None or row.data.get("status") != "completed":
        raise HTTPException(404, "That test was not found, or it is not finished yet.")
    return row


def _test_summary(session: Record, receipts: list[dict], zone: ZoneInfo) -> dict:
    config = session.data.get("config") if isinstance(session.data.get("config"), dict) else {}
    subjects = [r["subject"] for r in receipts]
    subject = max(set(subjects), key=subjects.count) if subjects else "Unknown subject"
    topic_slug = str(config.get("topicSlug") or "all")
    started = _local_day(session.data.get("started_at"), zone)
    return {
        "test_id": session.external_id,
        "subject": subject,
        "topics": [] if topic_slug == "all" else [_words(t) for t in topic_slug.split(",") if t],
        "mode": "exam" if config.get("mode") == "exam" else "practice",
        "day": started.isoformat() if started else None,
        "started_at": session.data.get("started_at"),
        "completed_at": session.data.get("completed_at"),
    }


async def _test_context(db, owner: str, receipt: dict) -> dict:
    """What the learner wrote about this answer themselves: a journal entry or a quick note."""
    journal = (
        await db.scalars(
            select(Record).where(
                Record.owner_id == owner,
                Record.collection == "questions",
                Record.deleted_at.is_(None),
                Record.data["source_pyq_attempt_id"].as_string() == receipt["attempt_id"],
            )
        )
    ).first()
    signal = await _row(
        db,
        owner,
        practice_coach.COLLECTION,
        practice_coach.identity("signal", receipt["attempt_id"]),
    )
    signal_data = signal.data if signal and signal.data.get("flag") not in (None, "none") else {}
    journal_data = journal.data if journal else {}
    note = {
        "reason": journal_data.get("root_cause") or None,
        "fix": journal_data.get("trigger_sentence") or None,
        "pattern": journal_data.get("pattern_name") or None,
        "flag": signal_data.get("flag"),
        "note": signal_data.get("note") or None,
    }
    return {"first_attempt": None, "learner_note": note if any(note.values()) else None}


def _item(final: dict, saved: Saved, count: int = 1) -> dict:
    """One answer of a finished test, which gets a walkthrough whatever its outcome."""
    uid = final["question_uid"]
    state = _state(final, saved, TEST_NEEDS)
    practice = saved.progress(uid)
    return {
        "reattempt": final,
        "receipts": count,
        "walkthrough": state,
        "title": (saved.walkthroughs.get(uid) or {}).get("title"),
        "practice": practice,
        "feeling": saved.feeling(uid),
        "done": state == "not-needed"
        or (
            state == "ready" and practice["total"] > 0 and practice["answered"] == practice["total"]
        ),
    }


def _test_order(answers: list[dict], session: Record) -> list[dict]:
    """A test's answers that get walkthroughs, in paper order."""
    order = {uid: index for index, uid in enumerate(session.data.get("question_uids") or [])}
    return sorted(
        (r for r in answers if r["category"] in TEST_NEEDS),
        key=lambda r: (order.get(r["question_uid"], len(order)), r["attempted_at"] or ""),
    )


def _covered(session: Record, zone: ZoneInfo) -> bool:
    """Whether the scheduled check writes this test's walkthroughs."""
    finished = _local_day(session.data.get("completed_at"), zone)
    return (
        session.data.get("status") == "completed"
        and finished is not None
        and (finished >= TESTS_SINCE)
    )


async def tests(db, owner: str) -> list[dict]:
    """Finished tests the scheduled check covers, or that have a walkthrough, newest first."""
    zone = await _zone(db, owner)
    saved = await Saved.load(db, owner)
    by_test: dict[str, list[dict]] = defaultdict(list)
    for row in await _test_rows(db, owner):
        by_test[row.data["pyq_session_id"]].append(reattempt(row, zone))
    result = []
    for test_id, receipts in by_test.items():
        answers = _last_answers(receipts)
        needing = [r for r in answers if r["category"] in TEST_NEEDS]
        ready = [r for r in needing if r["question_uid"] in saved.walkthroughs]
        session = await _row(db, owner, "pyq_sessions", test_id)
        if session is None or session.data.get("status") != "completed":
            continue
        if not ready and not (needing and _covered(session, zone)):
            continue
        items = [_item(r, saved) for r in ready]
        result.append(
            {
                **_test_summary(session, answers, zone),
                "counts": counts(answers),
                "needing": len(needing),
                "ready": len(ready),
                "done": sum(1 for item in items if item["done"]),
            }
        )
    return sorted(result, key=lambda t: t["completed_at"] or "", reverse=True)


async def test_view(db, owner: str, test_id: str) -> dict:
    zone = await _zone(db, owner)
    session = await _finished_test(db, owner, test_id)
    saved = await Saved.load(db, owner)
    answers = _last_answers(
        [reattempt(row, zone) for row in await _test_rows(db, owner, test_id=test_id)]
    )
    return {
        **_test_summary(session, answers, zone),
        "counts": counts(answers),
        "items": [_item(r, saved) for r in _test_order(answers, session)],
        "hold": HOLD if await _exam_open(db, owner) else None,
    }


async def test_question_view(db, owner: str, test_id: str, uid: str) -> dict:
    zone = await _zone(db, owner)
    session = await _finished_test(db, owner, test_id)
    answers = _last_answers(
        [reattempt(row, zone) for row in await _test_rows(db, owner, test_id=test_id)]
    )
    final = next((r for r in answers if r["question_uid"] == uid), None)
    if final is None:
        raise HTTPException(404, "That question was not answered in this test.")
    final = {**final, **await _test_context(db, owner, final)}
    saved = await Saved.load(db, owner)
    stored = saved.walkthroughs.get(uid)
    return {
        "day": final["day"],
        "reattempt": final,
        "history": [final],
        "walkthrough": _walkthrough_view(stored, saved) if stored else None,
        "walkthrough_state": _state(final, saved, TEST_NEEDS),
        "next_check_at": None,
        "hold": HOLD if await _exam_open(db, owner) else None,
        "test": _test_summary(session, answers, zone),
    }


async def _test_answers_for(db, owner: str, zone: ZoneInfo, uid: str) -> list[dict]:
    """The question's answers in finished tests, newest first."""
    by_test: dict[str, list[dict]] = defaultdict(list)
    for row in await _test_rows(db, owner, uid=uid):
        by_test[row.data["pyq_session_id"]].append(reattempt(row, zone))
    found = []
    for test_id, receipts in by_test.items():
        session = await _row(db, owner, "pyq_sessions", test_id)
        if session is None or session.data.get("status") != "completed":
            continue
        found.extend(
            {**r, "test_id": test_id}
            for r in _last_answers(receipts)
            if r["category"] in TEST_NEEDS
        )
    return sorted(found, key=lambda r: _moment(r["attempted_at"]) or now_min(), reverse=True)


async def _view_after_write(db, owner: str, uid: str, stored: dict) -> dict:
    """The page the new walkthrough shows on: its re-attempt, or the test it came from."""
    zone = await _zone(db, owner)
    if await _receipts(db, owner, zone, uid=uid):
        return await question_view(db, owner, uid)
    if stored.get("test_id"):
        return await test_question_view(db, owner, stored["test_id"], uid)
    raise HTTPException(404, "There is no re-attempt of that question yet.")


# ---------------------------------------------------------------------------------------------
# The scheduled check


async def _queues(db, owner: str, zone: ZoneInfo, day: date) -> tuple[list[dict], list[dict]]:
    saved = await Saved.load(db, owner)
    receipts = [r for r in await _receipts(db, owner, zone) if r["day"] == day.isoformat()]
    authoring, follow_up = [], []
    for final, _ in finals(receipts):
        uid = final["question_uid"]
        stored = saved.walkthroughs.get(uid)
        if stored is None:
            if final["category"] not in NEEDS_WALKTHROUGH:
                continue
            context = await _context(db, owner, final)
            authoring.append(
                {
                    "question_uid": uid,
                    "attempt_id": final["attempt_id"],
                    "category": final["category"],
                    "paper_label": final["paper_label"],
                    "question_number": final["question_number"],
                    "subject": final["subject"],
                    "topic": final["topic"],
                    "type": final["type"],
                    "marks": final["marks"],
                    "image_path": final["image_path"],
                    "question_html": None if final["image_path"] else final["question_html"],
                    "your_answer": final["selected"],
                    "key": final["key"],
                    "tolerance": final["tolerance"],
                    "confidence": final["confidence"],
                    "time_spent_sec": final["time_spent_sec"],
                    **context,
                }
            )
            continue
        item = _follow_up(uid, stored, saved, final)
        if item:
            follow_up.append(item)
    # Walkthroughs from other days and from finished tests: a learner who marks one still
    # shaky, or misses its last question, gets the follow-up at the next check, whatever the day.
    seen = {final["question_uid"] for final, _ in finals(receipts)}
    for uid, stored in saved.walkthroughs.items():
        if uid in seen:
            continue
        # The answer the walkthrough was written for supplies the paper and its image.
        source = await _row(db, owner, "pyq_attempts", stored.get("source_attempt_id"))
        item = _follow_up(uid, stored, saved, reattempt(source, zone) if source else None)
        if item:
            follow_up.append({**item, "test_id": stored.get("test_id")})
    return authoring, follow_up


def _follow_up(uid: str, stored: dict, saved: Saved, final: dict | None) -> dict | None:
    """Two more similar questions when the learner asked for them or missed the last one."""
    similar = stored["similar"]
    if len(similar) >= MAX_SIMILAR or any(q["id"] not in saved.answers for q in similar):
        return None
    feeling = saved.feelings.get(uid)
    last = similar[-1] if similar else None
    reason = None
    if feeling and feeling["feeling"] == "shaky" and feeling.get("similar_count") == len(similar):
        reason = "shaky"
    elif last and saved.answers[last["id"]]["correct"] is False:
        reason = "missed-similar"
    elif (
        final
        and final["outcome"] == "wrong"
        and (_moment(final["attempted_at"]) or now_min())
        > (_moment(stored["updated_at"]) or now_min())
    ):
        reason = "wrong-again"
    if not reason:
        return None
    return {
        "question_uid": uid,
        "title": stored["title"],
        "paper_label": final["paper_label"] if final else None,
        "image_path": final["image_path"] if final else None,
        "reason": reason,
        "similar_so_far": [
            {
                "type": q["type"],
                "kind": q["kind"],
                "difficulty": q.get("difficulty"),
                "prompt": q["prompt"],
                "key": q["answer"],
                "answered": saved.answers[q["id"]]["answer"],
                "correct": saved.answers[q["id"]]["correct"],
            }
            for q in similar
        ],
    }


def now_min() -> datetime:
    return datetime.min.replace(tzinfo=UTC)


class CheckDraft(Draft):
    #: Take this many questions to write (and as many follow-ups), holding them for
    #: CLAIM_MINUTES so a run that starts meanwhile is given different ones. 0 lists everything.
    claim: int = Field(default=0, ge=0, le=MAX_CLAIM)


async def _test_queue(db, owner: str, zone: ZoneInfo, saved: Saved, skip: set[str]) -> list[dict]:
    """Answers in covered finished tests without a walkthrough: wrong and unsure first, then
    newest test first, then paper order."""
    by_test: dict[str, list[dict]] = defaultdict(list)
    for row in await _test_rows(db, owner):
        by_test[row.data["pyq_session_id"]].append(reattempt(row, zone))
    ranked = []
    for test_id, receipts in by_test.items():
        session = await _row(db, owner, "pyq_sessions", test_id)
        if session is None or not _covered(session, zone):
            continue
        answers = _last_answers(receipts)
        summary = _test_summary(session, answers, zone)
        finished = _moment(session.data.get("completed_at")) or now_min()
        for position, final in enumerate(_test_order(answers, session)):
            if final["question_uid"] in saved.walkthroughs:
                continue
            rank = (CATEGORY_ORDER.index(final["category"]), -finished.timestamp(), position)
            ranked.append((rank, final, summary, position + 1))
    ranked.sort(key=lambda entry: entry[0])
    queue = []
    for _, final, summary, position in ranked:
        uid = final["question_uid"]
        if uid in skip:
            continue
        skip.add(uid)
        queue.append(
            {
                "question_uid": uid,
                "attempt_id": final["attempt_id"],
                "category": final["category"],
                "paper_label": final["paper_label"],
                "question_number": final["question_number"],
                "subject": final["subject"],
                "topic": final["topic"],
                "type": final["type"],
                "marks": final["marks"],
                "image_path": final["image_path"],
                "question_html": None if final["image_path"] else final["question_html"],
                "your_answer": final["selected"],
                "key": final["key"],
                "tolerance": final["tolerance"],
                "confidence": final["confidence"],
                "time_spent_sec": final["time_spent_sec"],
                "test_id": summary["test_id"],
                "test": f"{summary['subject']}, {summary['day']}",
                "test_position": position,
                **await _test_context(db, owner, final),
            }
        )
    return queue


async def _claimed(db, owner: str, kind: str, now: datetime) -> set[str]:
    """Questions a run took in the last CLAIM_MINUTES: kind is "walkthrough" or "follow-up"."""
    claims = await _all(db, owner, f"claim:{kind}:")
    return {
        uid for uid, claim in claims.items() if (_moment(claim.get("until")) or now_min()) > now
    }


async def run_check(
    db,
    owner: str,
    day: date | None = None,
    now: datetime | None = None,
    claim: int = 0,
) -> dict:
    """Count a day's re-attempts and list what the scheduled check should write next: today's
    re-attempts first, then the answers of finished tests."""
    zone = await _zone(db, owner)
    now = now or datetime.now(UTC)
    day = day or now.astimezone(zone).date()
    record = {
        "day": day.isoformat(),
        "checked_at": now.isoformat(),
        "status": "ok",
        "message": None,
    }
    authoring: list[dict] = []
    follow_up: list[dict] = []
    if await _exam_open(db, owner):
        record.update(status="hold", message=HOLD, counts=None)
    else:
        receipts = [r for r in await _receipts(db, owner, zone) if r["day"] == day.isoformat()]
        record["counts"] = counts([final for final, _ in finals(receipts)])
        authoring, follow_up = await _queues(db, owner, zone, day)
        saved = await Saved.load(db, owner)
        authoring += await _test_queue(
            db, owner, zone, saved, {task["question_uid"] for task in authoring}
        )
        writing = await _claimed(db, owner, "walkthrough", now)
        following = await _claimed(db, owner, "follow-up", now)
        authoring = [task for task in authoring if task["question_uid"] not in writing]
        follow_up = [task for task in follow_up if task["question_uid"] not in following]
        record["waiting"] = {
            "walkthroughs": len(authoring),
            "from_tests": sum(1 for task in authoring if task.get("test_id")),
            "follow_ups": len(follow_up),
        }
        if claim:
            authoring, follow_up = authoring[:claim], follow_up[:claim]
            until = (now + timedelta(minutes=CLAIM_MINUTES)).isoformat()
            for kind, tasks in (("walkthrough", authoring), ("follow-up", follow_up)):
                for task in tasks:
                    await _write(
                        db,
                        owner,
                        f"claim:{kind}:{task['question_uid']}",
                        {"claimed_at": now.isoformat(), "until": until},
                    )
    await _write(db, owner, f"check:{day.isoformat()}", record)
    return {
        **record,
        "needs_walkthrough": authoring,
        "needs_follow_up": follow_up,
        "next_check_at": next_check_at(now, zone),
    }


# ---------------------------------------------------------------------------------------------
# Writing


async def add_walkthrough(db, owner: str, draft: WalkthroughDraft) -> dict:
    await ensure_no_exam(db, owner)
    zone = await _zone(db, owner)
    receipts = await _receipts(db, owner, zone, uid=draft.question_uid)
    from_tests = [] if receipts else await _test_answers_for(db, owner, zone, draft.question_uid)
    if not receipts and not from_tests:
        raise HTTPException(
            404,
            "A walkthrough needs a saved re-attempt of that question, or a finished test where "
            "it was answered.",
        )
    key = f"walkthrough:{draft.question_uid}"
    if await _owned(db, owner, COLLECTION, key):
        raise HTTPException(
            409, "That question already has a walkthrough. Add similar questions instead."
        )
    latest = (
        max(receipts, key=lambda r: _moment(r["attempted_at"]) or now_min())
        if receipts
        else from_tests[0]
    )
    now = datetime.now(UTC).isoformat()
    data = draft.model_dump(mode="json", exclude={"similar", "key_check"})
    data.update(
        source_attempt_id=latest["attempt_id"],
        day=latest["day"],
        similar=_store_similar(draft.similar, 0, now),
        created_at=now,
        updated_at=now,
    )
    if not receipts:
        data["test_id"] = latest["test_id"]
    await _write(db, owner, key, data)
    return await _view_after_write(db, owner, draft.question_uid, data)


async def revise_walkthrough(db, owner: str, draft: WalkthroughDraft) -> dict:
    """Rewrite a walkthrough. Answered similar questions stay, with their answers, ahead of the
    new set; unanswered ones give way to it. Feelings and answers are never touched."""
    await ensure_no_exam(db, owner)
    key = f"walkthrough:{draft.question_uid}"
    await lock_identity(db, COLLECTION, owner, key)
    row = await _owned(db, owner, COLLECTION, key)
    if row is None:
        raise HTTPException(404, "That question has no walkthrough yet. Add one instead.")
    answers = await _all(db, owner, "answer:")
    kept = [question for question in row.data["similar"] if question["id"] in answers]
    if len(kept) + len(draft.similar) > MAX_SIMILAR:
        raise HTTPException(409, f"A walkthrough holds at most {MAX_SIMILAR} similar questions.")
    now = datetime.now(UTC).isoformat()
    data = draft.model_dump(mode="json", exclude={"similar", "key_check"})
    data.update(
        source_attempt_id=row.data.get("source_attempt_id"),
        day=row.data.get("day"),
        similar=[
            *({**question, "position": index} for index, question in enumerate(kept)),
            *_store_similar(draft.similar, len(kept), now),
        ],
        created_at=row.data.get("created_at", now),
        updated_at=now,
        revised_at=now,
    )
    if row.data.get("test_id"):
        data["test_id"] = row.data["test_id"]
    await _write(db, owner, key, data)
    return await _view_after_write(db, owner, draft.question_uid, data)


async def append_similar(db, owner: str, uid: str, draft: SimilarAppend) -> dict:
    await ensure_no_exam(db, owner)
    key = f"walkthrough:{uid}"
    row = await _owned(db, owner, COLLECTION, key)
    if row is None:
        raise HTTPException(404, "That question has no walkthrough yet.")
    data = dict(row.data)
    if len(data["similar"]) + len(draft.similar) > MAX_SIMILAR:
        raise HTTPException(409, f"A walkthrough holds at most {MAX_SIMILAR} similar questions.")
    now = datetime.now(UTC).isoformat()
    data["similar"] = [*data["similar"], *_store_similar(draft.similar, len(data["similar"]), now)]
    data["updated_at"] = now
    await _write(db, owner, key, data)
    return await _view_after_write(db, owner, uid, data)


async def answer_similar(db, owner: str, similar_id: str, draft: AnswerDraft) -> dict:
    """Save the learner's first answer to a similar question and reveal its key."""
    await ensure_no_exam(db, owner)
    saved = await Saved.load(db, owner)
    question = next(
        (
            q
            for stored in saved.walkthroughs.values()
            for q in stored["similar"]
            if q["id"] == similar_id
        ),
        None,
    )
    if question is None:
        raise HTTPException(404, "That similar question was not found.")
    answer = draft.answer
    if question["type"] == "MSQ" and isinstance(answer, str):
        answer = [answer]
    if isinstance(answer, list):
        answer = sorted(set(answer))
    misfit = answer_misfit(question["type"], answer, len(question.get("choices") or []) or None)
    if misfit:
        raise HTTPException(422, misfit)
    key = f"answer:{similar_id}"
    await lock_identity(db, COLLECTION, owner, key)
    existing = await _owned(db, owner, COLLECTION, key)
    if existing:
        if existing.data["answer"] == answer:
            return _similar_view(question, existing.data)
        raise HTTPException(
            409, "This question already has your answer. Answers stay as first given."
        )
    record = {
        "similar_id": similar_id,
        "answer": answer,
        "confidence": draft.confidence,
        "correct": grade(question["type"], answer, question["answer"], question.get("tolerance")),
        "time_spent_sec": draft.time_spent_sec,
        "answered_at": datetime.now(UTC).isoformat(),
    }
    await _write(db, owner, key, record)
    return _similar_view(question, record)


async def set_feeling(db, owner: str, uid: str, draft: FeelingDraft) -> dict:
    row = await _owned(db, owner, COLLECTION, f"walkthrough:{uid}")
    if row is None:
        raise HTTPException(404, "That question has no walkthrough yet.")
    await _write(
        db,
        owner,
        f"feeling:{uid}",
        {
            "feeling": draft.feeling,
            "similar_count": len(row.data["similar"]),
            "set_at": datetime.now(UTC).isoformat(),
        },
    )
    return {"question_uid": uid, "feeling": draft.feeling}
