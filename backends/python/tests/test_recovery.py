from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.api.deps import get_current_user
from app.core.security import Identity
from app.db.models import Record, User
from app.db.session import get_db
from app.main import app
from app.services import pyq_practice, recovery
from app.services.pyq_practice import PyqAttemptDraft, submit_pyq_attempt
from app.services.records import require_generic_mutation_allowed, upsert_records
from app.services.recovery_engine import build_sprint, derive_grade, forecast, transition
from tests.test_pyq_catalog import install_catalog, sample_question

NOW = datetime(2026, 10, 10, 18, 31, tzinfo=UTC)  # 11 October in Kolkata
TODAY = date(2026, 10, 11)
APP = "https://rebuild.test"


async def setup(db, monkeypatch):
    monkeypatch.setattr(recovery, "now_utc", lambda: NOW)
    db.add_all([User(id="one", profile={"timezone": "Asia/Kolkata"}), User(id="two")])
    questions = [
        sample_question(),
        sample_question(id="gate:test:2", html="<p>Fresh sorting question</p>"),
        sample_question(id="gate:test:3", html="<p>Sealed sorting question</p>"),
    ]
    install_catalog(
        monkeypatch,
        questions,
        set(),
        manifest={"benchmarkPapers": [{"questionUids": ["gate:test:3"]}]},
    )
    await db.commit()


async def due_item(db, stage="D3", lapses=0):
    attempt = await submit_pyq_attempt(
        db,
        owner_id="one",
        draft=PyqAttemptDraft(
            idempotency_key=f"original-wrong-{stage}-{lapses}",
            question_uid="gate:test:1",
            decision="MARK",
            selected_answer="A",
        ),
        app_url=APP,
    )
    capture = await recovery.capture_attempt(db, owner_id="one", attempt_id=attempt["id"])
    row = await recovery.owned(db, "one", "learning_items", capture["item"]["id"])
    row = (
        await upsert_records(
            db,
            owner_id="one",
            collection="learning_items",
            items=[
                {
                    "id": row.external_id,
                    "expected_version": row.version,
                    **row.data,
                    "stage": stage,
                    "scheduled_date": TODAY.isoformat(),
                    "lapse_count": lapses,
                }
            ],
        )
    )[0]
    await db.commit()
    return row


async def start(db, key="start-recovery-test"):
    result = await recovery.start_session(
        db, owner_id="one", draft=recovery.SessionStart(idempotency_key=key), app_url=APP
    )
    await db.commit()
    return result["session"]


def answer(session, key="answer-recovery-test", **overrides):
    return recovery.RecoveryAnswer(
        idempotency_key=key,
        expected_version=session["version"],
        expected_index=session["current_index"],
        item_id=session["item_ids"][session["current_index"]],
        **{
            "answer": "B",
            "confidence": "medium",
            "duration_ms": 85000,
            "duration_source": "reported",
            **overrides,
        },
    )


def test_grade_parity_and_evidence_qualification():
    base = dict(
        correct=True,
        blank=False,
        seconds=60,
        target_seconds=90,
        confidence="high",
        assisted=False,
        prior_successes=1,
    )
    assert derive_grade(**base)["grade"] == "easy"
    assert derive_grade(**{**base, "assisted": True}) == {
        "grade": "hard",
        "reasons": ["opening cue revealed"],
    }
    assert derive_grade(**{**base, "seconds": 114})["grade"] == "hard"
    assert derive_grade(**{**base, "seconds": None})["grade"] == "good"
    item = recovery.initial_item(
        item_id="item",
        subject="Algorithms",
        topic="Sorting",
        today=TODAY,
        reasons=["wrong"],
        stage="D30",
        scheduled_date=TODAY.isoformat(),
    )
    assisted = transition(
        item, grade="hard", today=TODAY, occurred_at=NOW.isoformat(), qualification="canonical"
    )
    assert assisted["item"]["successful_retrieval_count"] == 0
    reported = transition(
        item, grade="good", today=TODAY, occurred_at=NOW.isoformat(), qualification="reported"
    )
    assert reported["mastered"] is False
    due = transition(
        item, grade="good", today=TODAY, occurred_at=NOW.isoformat(), qualification="canonical"
    )
    assert due["mastered"] is True
    early = transition(
        {**item, "scheduled_date": (TODAY + timedelta(days=1)).isoformat()},
        grade="good",
        today=TODAY,
        occurred_at=NOW.isoformat(),
        qualification="canonical",
    )
    assert early["mastered"] is False
    assert early["item"]["scheduled_date"] == (TODAY + timedelta(days=1)).isoformat()
    failed = transition(
        {**item, "lapse_count": 2},
        grade="again",
        today=TODAY,
        occurred_at=NOW.isoformat(),
        qualification="canonical",
    )
    assert failed["item"]["recovery_state"] == "remediation"


def test_feasible_sprints_never_overfill_first_question_and_ignore_paused_load():
    def candidate(id_, seconds, state="active"):
        return {
            "item": recovery.initial_item(
                item_id=id_,
                subject=id_,
                topic=None,
                today=TODAY,
                reasons=[],
                scheduled_date=TODAY.isoformat(),
                recovery_state=state,
            ),
            "estimatedSeconds": seconds,
        }

    candidates = [candidate("huge", 601), candidate("fits", 90), candidate("paused", 90, "paused")]
    sprint = build_sprint(candidates, "minutes-10", TODAY)
    assert [row["item"]["id"] for row in sprint["selected"]] == ["fits"]
    assert sprint["estimatedSeconds"] == 90 and sprint["deferredCount"] == 1
    assert forecast(candidates, TODAY, 1)[0]["itemCount"] == 2


@pytest.mark.asyncio
async def test_actual_capture_hint_override_and_retry_receipts(db, monkeypatch):
    await setup(db, monkeypatch)
    item = await due_item(db)
    session = await start(db)
    original = recovery.SessionStart(idempotency_key="start-recovery-test")
    assert (await recovery.start_session(db, owner_id="one", draft=original, app_url=APP))[
        "idempotent_replay"
    ]
    prompt = await recovery.get_session(db, owner_id="one", session_id=session["id"])
    assert prompt["prompt"]["question"]["answer"] is None
    hint = await recovery.reveal_hint(
        db,
        owner_id="one",
        session_id=session["id"],
        draft=recovery.SessionCommand(
            idempotency_key="hint-recovery-test",
            expected_version=session["version"],
            expected_index=0,
            item_id=item.external_id,
        ),
    )
    await db.commit()
    response = answer(hint["session"], assistance="none")  # Persisted cue overrides this claim.
    result = await recovery.record_answer(
        db, owner_id="one", session_id=session["id"], draft=response, app_url=APP
    )
    await db.commit()
    assert result["grade"]["grade"] == "hard"
    assert result["item"]["stage"] == "D3" and result["item"]["successful_retrieval_count"] == 0
    assert result["events"][0]["hint_used"] is True
    assert result["events"][0]["metadata"]["previous_stage"] == "D3"
    assert result["attempt"]["recovery_session_id"] == session["id"]
    assert result["session"]["status"] == "completed"
    replay = await recovery.record_answer(
        db, owner_id="one", session_id=session["id"], draft=response, app_url=APP
    )
    assert replay["idempotent_replay"] and replay["item"]["version"] == result["item"]["version"]
    with pytest.raises(HTTPException) as changed:
        await recovery.record_answer(
            db,
            owner_id="one",
            session_id=session["id"],
            draft=response.model_copy(update={"answer": "A"}),
            app_url=APP,
        )
    assert changed.value.status_code == 409
    with pytest.raises(HTTPException) as other:
        await recovery.get_session(db, owner_id="two", session_id=session["id"])
    assert other.value.status_code == 404


@pytest.mark.asyncio
async def test_due_d30_and_fresh_transfer_are_the_only_canonical_mastery_routes(db, monkeypatch):
    await setup(db, monkeypatch)
    item = await due_item(db, "D30")
    session = await start(db)
    result = await recovery.record_answer(
        db, owner_id="one", session_id=session["id"], draft=answer(session), app_url=APP
    )
    await db.commit()
    assert result["item"]["recovery_state"] == "mastered"
    assert [row["event_type"] for row in result["events"]] == ["retrieval_good", "mastered"]
    assert result["events"][0]["metadata"]["previous_stage"] == "D30"
    transferred = await recovery.assign_transfer(
        db,
        owner_id="one",
        item_id=item.external_id,
        draft=recovery.TransferDraft(
            idempotency_key="transfer-recovery-test", expected_version=result["item"]["version"]
        ),
    )
    await db.commit()
    assert transferred["events"][0]["metadata"]["transfer_question_uid"] == "gate:test:2"
    assert transferred["item"]["scheduled_date"] == "2026-10-14"
    monkeypatch.setattr(recovery, "now_utc", lambda: NOW + timedelta(days=3))
    session = await start(db, "transfer-session-test")
    result = await recovery.record_answer(
        db,
        owner_id="one",
        session_id=session["id"],
        draft=answer(session, "transfer-answer-test"),
        app_url=APP,
    )
    await db.commit()
    assert result["item"]["recovery_state"] == "mastered"
    assert result["item"]["transfer_passed_at"] is not None
    assert [row["event_type"] for row in result["events"]] == [
        "retrieval_good",
        "transfer_passed",
        "mastered",
    ]
    assert result["events"][0]["metadata"]["fresh_transfer"] is True
    # Recovery receipts cannot create a second identity for the transfer question.
    await recovery.reconcile_recovery(db, owner_id="one")
    items = list(
        await db.scalars(
            select(Record).where(Record.collection == "learning_items", Record.owner_id == "one")
        )
    )
    assert len(items) == 1


@pytest.mark.asyncio
async def test_checkpoint_never_advances_and_defer_interrupt_are_neutral(db, monkeypatch):
    await setup(db, monkeypatch)
    item = await due_item(db)
    session = await start(db)
    interrupted = await recovery.checkpoint_session(
        db,
        owner_id="one",
        session_id=session["id"],
        draft=recovery.SessionCheckpoint(
            idempotency_key="interrupted-test",
            expected_version=session["version"],
            expected_index=0,
            item_id=item.external_id,
            action="interrupt",
            elapsed_ms=10000,
            reason="App closed",
        ),
    )
    await db.commit()
    resumed = await recovery.checkpoint_session(
        db,
        owner_id="one",
        session_id=session["id"],
        draft=recovery.SessionCheckpoint(
            idempotency_key="resumed-test",
            expected_version=interrupted["session"]["version"],
            expected_index=0,
            item_id=item.external_id,
            action="resume",
        ),
    )
    await db.commit()
    with pytest.raises(HTTPException) as wrong_draft:
        await recovery.checkpoint_session(
            db,
            owner_id="one",
            session_id=session["id"],
            draft=recovery.SessionCheckpoint(
                idempotency_key="draft-wrong-test",
                expected_version=resumed["session"]["version"],
                expected_index=0,
                item_id=item.external_id,
                action="draft",
                draft_answer={"itemId": "another-item"},
            ),
        )
    assert wrong_draft.value.status_code == 409
    deferred = await recovery.defer_item(
        db,
        owner_id="one",
        session_id=session["id"],
        draft=recovery.SessionDefer(
            idempotency_key="deferred-test",
            expected_version=resumed["session"]["version"],
            expected_index=0,
            item_id=item.external_id,
            reason="Need pen and paper",
        ),
    )
    await db.commit()
    assert (
        deferred["item"]["lapse_count"] == 0 and deferred["item"]["successful_retrieval_count"] == 0
    )
    assert deferred["item"]["scheduled_date"] == "2026-10-12"
    assert deferred["session"]["status"] == "completed"


@pytest.mark.asyncio
async def test_authenticated_http_uses_same_grading_and_rejects_old_position(db, monkeypatch):
    await setup(db, monkeypatch)
    await due_item(db)

    async def database():
        yield db

    async def identity():
        return Identity(user_id="one")

    app.dependency_overrides[get_db] = database
    app.dependency_overrides[get_current_user] = identity
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            overview = await client.get("/v1/recovery")
            assert overview.json()["as_of"] == "2026-10-11"
            started = await client.post(
                "/v1/recovery/sessions", json={"idempotency_key": "http-start-test"}
            )
            assert started.status_code == 200
            session = started.json()["session"]
            payload = answer(session).model_dump()
            result = await client.post(
                f"/v1/recovery/sessions/{session['id']}/answers", json=payload
            )
            assert result.status_code == 200, result.text
            assert result.json()["item"]["stage"] == "D10"
            assert (
                await client.post(f"/v1/recovery/sessions/{session['id']}/answers", json=payload)
            ).json()["idempotent_replay"]
            payload["idempotency_key"] = "http-new-stale-test"
            assert (
                await client.post(f"/v1/recovery/sessions/{session['id']}/answers", json=payload)
            ).status_code == 409
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_legacy_ladder_history_and_due_date_survive_reconciliation(db, monkeypatch):
    await setup(db, monkeypatch)
    await upsert_records(
        db,
        collection="questions",
        owner_id="one",
        items=[
            {
                "id": "logged",
                "subject": "Algorithms",
                "subtopic": "Sorting",
                "source_ref": "Other · MCQ",
                "question_text": "Choose a sorting method",
                "answer_text": "B",
                "target_time_sec": 90,
            }
        ],
    )
    original = {
        "id": "legacy",
        "question_id": "logged",
        "stage": "D10",
        "scheduled_date": "2026-10-01",
        "history": [
            {"date": "2026-09-21", "result": "clean", "selectedAnswer": "B", "timeSpent": 60}
        ],
    }
    await upsert_records(db, collection="reattempts", owner_id="one", items=[original])
    await db.commit()
    result = await recovery.reconcile_recovery(db, owner_id="one")
    await db.commit()
    assert result["complete"]
    row = await recovery.owned(db, "one", "reattempts", "legacy")
    assert all(row.data[k] == v for k, v in original.items() if k != "id")
    item_id = row.data["learning_item_id"]
    item = await recovery.owned(db, "one", "learning_items", item_id)
    assert item.data["stage"] == "D10" and item.data["scheduled_date"] == "2026-10-01"
    assert item.data["mastered_at"] is None
    count = len((await recovery.item_detail(db, owner_id="one", item_id=item_id))["events"])
    await recovery.reconcile_recovery(db, owner_id="one")
    await db.commit()
    assert len((await recovery.item_detail(db, owner_id="one", item_id=item_id))["events"]) == count
    assert (
        recovery.logged_verdict((await recovery.owned(db, "one", "questions", "logged")).data, "B")
        is True
    )


@pytest.mark.asyncio
async def test_reattempt_card_keeps_the_most_recent_wrong_answer(db, monkeypatch):
    await setup(db, monkeypatch)

    class Clock(datetime):
        moment = NOW

        @classmethod
        def now(cls, tz=None):
            return cls.moment

    monkeypatch.setattr(pyq_practice, "datetime", Clock)

    async def wrong_answer(key: str, attempted_at: datetime, question_id: str) -> str:
        Clock.moment = attempted_at
        attempt = await submit_pyq_attempt(
            db,
            owner_id="one",
            draft=PyqAttemptDraft(
                idempotency_key=key,
                question_uid="gate:test:1",
                decision="MARK",
                selected_answer="A",
            ),
            app_url=APP,
            capture_recovery=False,
        )
        await upsert_records(
            db,
            collection="questions",
            owner_id="one",
            items=[
                {
                    "id": question_id,
                    "subject": "Algorithms",
                    "source_pyq_attempt_id": attempt["id"],
                    "question_text": "Choose a sorting method",
                }
            ],
        )
        await recovery.schedule_question(db, owner_id="one", question_id=question_id)
        await db.commit()
        return attempt["id"]

    async def card() -> Record:
        return await db.scalar(
            select(Record).where(
                Record.owner_id == "one",
                Record.collection == "reattempts",
                Record.deleted_at.is_(None),
            )
        )

    await wrong_answer("first-wrong", NOW - timedelta(days=9), "logged-first")
    assert (await card()).data["question_id"] == "logged-first"
    await wrong_answer("second-wrong", NOW - timedelta(days=1), "logged-second")
    assert (await card()).data["question_id"] == "logged-second"

    # Replaying the older answer (as the startup check does) keeps the newer question.
    await recovery.schedule_question(db, owner_id="one", question_id="logged-first")
    await db.commit()
    assert (await card()).data["question_id"] == "logged-second"

    # A card an older build pointed back at the first answer is repaired on the next check.
    row = await card()
    await upsert_records(
        db,
        collection="reattempts",
        owner_id="one",
        items=[
            {
                **row.data,
                "question_id": "logged-first",
                "id": row.external_id,
                "expected_version": row.version,
            }
        ],
    )
    await db.commit()
    for _ in range(2):
        await recovery.reconcile_recovery(db, owner_id="one")
        await db.commit()
        assert (await card()).data["question_id"] == "logged-second"
    cards = list(
        await db.scalars(
            select(Record).where(Record.owner_id == "one", Record.collection == "reattempts")
        )
    )
    assert len(cards) == 1


@pytest.mark.asyncio
async def test_repeated_lapse_requires_real_remediation_and_cannot_bypass_versions(db, monkeypatch):
    await setup(db, monkeypatch)
    item = await due_item(db, "D10", 2)
    session = await start(db)
    result = await recovery.record_answer(
        db,
        owner_id="one",
        session_id=session["id"],
        draft=answer(session, answer="A", reported_correct=True),
        app_url=APP,
    )
    await db.commit()
    assert result["grade"]["grade"] == "again"
    assert result["item"]["lapse_count"] == 3
    assert result["item"]["recovery_state"] == "remediation"
    assert [event["event_type"] for event in result["events"]] == [
        "retrieval_again",
        "remediation_started",
    ]
    draft = recovery.RemediationDraft(
        idempotency_key="remediation-test",
        expected_version=result["item"]["version"],
        corrected_opening_move="Write the invariant before selecting a sort.",
        focused_plan="Solve two contrasting invariant questions, then recall in three days.",
    )
    saved = await recovery.remediate(db, owner_id="one", item_id=item.external_id, draft=draft)
    await db.commit()
    assert saved["item"]["stage"] == "D3" and saved["item"]["successful_retrieval_count"] == 0
    assert (await recovery.remediate(db, owner_id="one", item_id=item.external_id, draft=draft))[
        "idempotent_replay"
    ]
    for collection in ("learning_items", "learning_events", "recovery_sessions", "reattempts"):
        with pytest.raises(HTTPException) as blocked:
            require_generic_mutation_allowed(collection)
        assert blocked.value.status_code == 403


async def practice_attempt(
    db, key, selected, at, *, confidence="medium", decision="MARK", ms=60000
):
    """An app practice answer to gate:test:1 (key B) committed at a chosen instant."""
    row = (
        await upsert_records(
            db,
            owner_id="one",
            collection="pyq_attempts",
            items=[
                {
                    "id": key,
                    "question_uid": "gate:test:1",
                    "subject": "Algorithms",
                    "selected_answer": selected,
                    "correct_answer": "B",
                    "mark_decision": decision,
                    "mark_correct": None if decision == "SKIP" else selected == "B",
                    "confidence": confidence,
                    "attempted_at": at.isoformat(),
                    "time_spent_ms": ms,
                    "time_spent_sec": ms // 1000,
                    "duration_source": "measured",
                    "question_marks": 1,
                    "question_snapshot": {"topic": "Sorting", "marks": 1},
                    "capture_version": 3,
                    "pyq_session_id": None,
                }
            ],
        )
    )[0]
    return await recovery.capture_attempt(db, owner_id="one", attempt_id=row.external_id)


ORIGINAL = datetime(2026, 10, 1, 4, 0, tzinfo=UTC)  # 1 October in Kolkata; due 4 October


@pytest.mark.asyncio
async def test_practice_resolve_of_a_due_mistake_advances_the_same_ladder(db, monkeypatch):
    await setup(db, monkeypatch)
    first = await practice_attempt(db, "practice-wrong", "A", ORIGINAL)
    item_id = first["item"]["id"]
    assert first["item"]["stage"] == "D3" and first["item"]["scheduled_date"] == "2026-10-04"
    assert first["credit"] is None
    # A clean, timely, medium-confidence answer once it is due moves D3 -> D10.
    solved = await practice_attempt(db, "practice-right", "B", ORIGINAL + timedelta(days=4))
    await db.commit()
    assert solved["item"]["id"] == item_id
    assert solved["credit"]["credited"] and solved["credit"]["grade"] == "good"
    assert solved["item"]["stage"] == "D10"
    assert solved["item"]["scheduled_date"] == "2026-10-15"
    assert solved["item"]["successful_retrieval_count"] == 1
    assert solved["event"]["event_type"] == "retrieval_good"
    assert solved["event"]["metadata"]["previous_stage"] == "D3"
    # Retrying the same receipt never grades it twice.
    replay = await recovery.capture_attempt(db, owner_id="one", attempt_id="practice-right")
    assert replay["item"]["version"] == solved["item"]["version"]
    assert replay["credit"]["grade"] == "good"


@pytest.mark.asyncio
async def test_practice_miss_is_a_lapse_that_reschedules_once_per_day(db, monkeypatch):
    await setup(db, monkeypatch)
    await practice_attempt(db, "miss-original", "A", ORIGINAL)
    later = ORIGINAL + timedelta(days=9)  # 10 October in Kolkata
    missed = await practice_attempt(db, "miss-again", "C", later, confidence="high")
    await db.commit()
    assert missed["credit"]["outcome"] == "again"
    assert missed["item"]["stage"] == "D3"
    assert missed["item"]["scheduled_date"] == "2026-10-13"
    assert missed["item"]["lapse_count"] == 1
    assert missed["item"]["analysis_state"] == "pending"
    assert missed["event"]["event_type"] == "retrieval_again"
    # A second miss the same day keeps the new date but is not a second lapse.
    twice = await practice_attempt(db, "miss-twice", "D", later + timedelta(hours=1))
    await db.commit()
    assert twice["item"]["lapse_count"] == 1
    assert twice["item"]["scheduled_date"] == "2026-10-13"


@pytest.mark.asyncio
async def test_seen_key_and_early_answers_stay_practice(db, monkeypatch):
    await setup(db, monkeypatch)
    await practice_attempt(db, "seen-original", "A", ORIGINAL)
    # Correct on 3 October: not due yet, so the spaced check stays on 4 October.
    early = await practice_attempt(db, "seen-early", "B", ORIGINAL + timedelta(days=2, hours=6))
    assert early["credit"]["outcome"] == "rehearsal" and early["credit"]["reason"] == "not due yet"
    assert early["item"]["stage"] == "D3" and early["item"]["scheduled_date"] == "2026-10-04"
    assert early["event"]["event_type"] == "answer_committed"
    # Due on 4 October, but 14 hours after that answer revealed the key: practice, not recall.
    recent = await practice_attempt(db, "seen-recent", "B", ORIGINAL + timedelta(days=2, hours=20))
    await db.commit()
    assert recent["credit"]["reason"] == "key seen within 20 hours"
    assert recent["item"]["stage"] == "D3" and recent["item"]["successful_retrieval_count"] == 0


async def logged_item(db, ref, *, overdue_days=5, outcome="U"):
    """A logged (manual) question with a learning item that is already overdue."""
    await upsert_records(
        db,
        owner_id="one",
        collection="questions",
        items=[
            {
                "id": ref,
                "subject": "Computer Networks",
                "subtopic": "Transport Layer",
                "question_text": f"Imported question {ref}",
                "answer_text": "B",
                "outcome": outcome,
                "format": "MCQ",
                "target_time_sec": 120,
            }
        ],
    )
    scheduled = await recovery.schedule_question(db, owner_id="one", question_id=ref)
    row = await recovery.owned(db, "one", "learning_items", scheduled["item"]["id"])
    return (
        await upsert_records(
            db,
            owner_id="one",
            collection="learning_items",
            items=[
                {
                    "id": row.external_id,
                    "expected_version": row.version,
                    **row.data,
                    "scheduled_date": (TODAY - timedelta(days=overdue_days)).isoformat(),
                }
            ],
        )
    )[0]


@pytest.mark.asyncio
async def test_unknown_test_results_wait_for_the_learner_and_triage_once(db, monkeypatch):
    await setup(db, monkeypatch)
    missed = await logged_item(db, "q-missed")
    paused = await recovery.mark_awaiting_result(db, owner_id="one", item_id=missed.external_id)
    assert paused.data["recovery_state"] == "paused"
    assert recovery.AWAITING_RESULT in paused.data["reason_flags"]

    def triage(row, decision, key):
        return recovery.TriageDraft(
            idempotency_key=key, expected_version=row.version, decision=decision
        )

    result = await recovery.triage_item(
        db, owner_id="one", item_id=missed.external_id, draft=triage(paused, "missed", "triage-m1")
    )
    await db.commit()
    assert result["item"]["recovery_state"] == "active"
    assert result["item"]["analysis_state"] == "pending"
    assert "triage-missed" in result["item"]["reason_flags"]
    assert recovery.AWAITING_RESULT not in result["item"]["reason_flags"]
    assert result["events"][0]["event_type"] == "triaged"
    # A triaged item is never hidden again by a later import of the same question.
    again = await recovery.mark_awaiting_result(db, owner_id="one", item_id=missed.external_id)
    assert again.data["recovery_state"] == "active"

    correct = await logged_item(db, "q-correct")
    done = await recovery.triage_item(
        db,
        owner_id="one",
        item_id=correct.external_id,
        draft=triage(correct, "correct", "triage-c1"),
    )
    await db.commit()
    assert done["item"]["recovery_state"] == "paused"
    overview = await recovery.recovery_overview(db, owner_id="one", mode="all")
    due_ids = {row["item"]["id"] for row in overview["sprint"]["selected"]}
    assert missed.external_id in due_ids and correct.external_id not in due_ids


@pytest.mark.asyncio
async def test_backlog_spreads_worst_first_without_making_anything_earlier(db, monkeypatch):
    await setup(db, monkeypatch)
    rows = [await logged_item(db, f"q-{n}", overdue_days=n + 1) for n in range(5)]
    await db.commit()
    result = await recovery.rebalance_backlog(
        db,
        owner_id="one",
        draft=recovery.RebalanceDraft(idempotency_key="spread-backlog-1", per_day=2, max_days=7),
    )
    await db.commit()
    assert result["due_today"] == 2 and len(result["moved"]) == 3 and result["days"] == 3
    targets = sorted(move["to"] for move in result["moved"])
    tomorrow, day_after = (
        (TODAY + timedelta(days=1)).isoformat(),
        (TODAY + timedelta(days=2)).isoformat(),
    )
    assert targets == [tomorrow, tomorrow, day_after]
    # The two most overdue items stay due today.
    stay = {row.external_id for row in rows[3:]}
    moved = {move["item_id"] for move in result["moved"]}
    assert stay.isdisjoint(moved)
    replay = await recovery.rebalance_backlog(
        db,
        owner_id="one",
        draft=recovery.RebalanceDraft(idempotency_key="spread-backlog-1", per_day=2, max_days=7),
    )
    assert replay["idempotent_replay"]
