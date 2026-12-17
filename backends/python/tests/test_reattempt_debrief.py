from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.db.models import Record, User
from app.services import practice_coach
from app.services import reattempt_debrief as debrief
from app.services.records import require_collection

DAY = date(2026, 12, 14)
#: 10 PM in India on DAY, after the 9 PM check and before the 11 PM one.
NOW = datetime(2026, 12, 14, 16, 30, tzinfo=UTC)
HTML = '<p>Q.62</p><img src="/pyq/images/official/gate-2024-cs1-62.webp" alt="">'


def at(hour: int, minute: int = 0, day: date = DAY) -> str:
    """A time in India (UTC+5:30) on ``day``."""
    local = datetime(day.year, day.month, day.day, hour, minute, tzinfo=UTC)
    return (local - timedelta(hours=5, minutes=30)).isoformat()


def receipt(
    uid, when, *, selected="B", key="A", correct=False, sure="high", kind="MCQ", decision="MARK"
):
    return {
        "question_uid": uid,
        "reattempt_id": f"re-{uid}",
        "attempted_at": when,
        "question_type": kind,
        "selected_answer": selected,
        "correct_answer": key,
        "mark_decision": decision,
        "mark_correct": None if decision == "SKIP" else correct,
        "confidence": sure,
        "time_spent_sec": 120,
        "subject": "Operating Systems",
        "question_snapshot": {
            "html": HTML,
            "paper_label": "GATE CSE 2024 Set 1",
            "number": 62,
            "topic": "memory management",
            "tolerance": {"abs": 0} if kind == "NAT" else None,
        },
    }


#: Explanations must be full worked solutions, so the fixtures pad theirs past the minimum.
WORKING = " Every intermediate step is shown, with what each symbol means." * 4
SIMILAR_NAT = {
    "type": "NAT",
    "kind": "application",
    "difficulty": "moderate",
    "prompt": "Pages are 4 KB. Page 2 sits in frame 7. Find the physical address of 9000.",
    "answer": 29480,
    "idea": "The offset passes through; only the page number is swapped.",
    "explanation": "9000 = 2 × 4096 + 808, so 7 × 4096 + 808 = 29480." + WORKING,
    "intuition": "Same street, new name: the house number 808 rides along unchanged.",
    "gate_trick": "With 4 KB pages the offset is the low 12 bits; no division needed.",
    "remember": ["Only the page number is swapped."],
    "checked_by": "Worked by hand; computed in Python",
}
SIMILAR_MCQ = {
    "type": "MCQ",
    "kind": "boundary",
    "difficulty": "hard",
    "prompt": "Pages are 1 KB and page 2 sits in frame 0. Where does 3071 go?",
    "choices": ["10239", "1023", "5119", "3071"],
    "answer": "B",
    "idea": "The last byte of a page lands on the last byte of its frame.",
    "explanation": "3071 = 2 × 1024 + 1023, and frame 0 starts at 0." + WORKING,
    "choice_notes": ["Frame 9.", "Right: frame 0, offset 1023.", "Frame 4.", "No translation."],
    "trap": "Keeping the address unchanged forgets the frame.",
    "intuition": "The last house on one street maps to the last house on the new street.",
    "gate_trick": "An offset of P - 1 always ends a frame: look for one less than a multiple.",
    "remember": ["Offsets run from 0 to P - 1."],
    "checked_by": "Worked by hand; computed in Python",
}
SIMILAR_TOP = {**SIMILAR_NAT, "kind": "reverse", "difficulty": "toughest"}
SET = [SIMILAR_NAT, SIMILAR_NAT, SIMILAR_MCQ, SIMILAR_TOP]


def walkthrough(uid="go:100001", **over):
    return debrief.WalkthroughDraft.model_validate(
        {
            "question_uid": uid,
            "title": "Virtual to physical address with a page table",
            "intuition": "An address is a street and a house number: the street is renamed, "
            "the house number never changes.",
            "basics": [{"name": "Pages and frames", "body": "Equal blocks of $2^{11}$ bytes."}],
            "notation": [{"symbol": "$P$", "meaning": "The page size, in bytes."}],
            "build_up": "Split the address, swap the page for its frame.",
            "steps": [
                {"title": "Split", "work": "$2500 = 1 \\times 2048 + 452$", "why": "Divide."},
                {"title": "Swap", "work": "$3 \\times 2048 + 452 = 6596$"},
            ],
            "answer": "6596",
            "key_check": "matches-key",
            "cross_check": "The offset 452 is below 2048, so it stays inside the frame.",
            "nuances": ["The frame number is not the page number; only the table links them."],
            "gate_tricks": ["Read the offset off the low bits when the page size is 2^k."],
            "likely_slip": {
                "your_answer": "6400",
                "hypothesis": "Possibly an offset of 256 was dropped.",
            },
            "remember": ["Offset bits pass through unchanged."],
            "similar": SET,
            **over,
        }
    )


async def setup(db, *attempts, extra=()):
    db.add_all([User(id="owner"), User(id="other")])
    await db.flush()
    for index, data in enumerate(attempts):
        db.add(
            Record(owner_id="owner", collection="pyq_attempts", external_id=f"a{index}", data=data)
        )
    for collection, external_id, data in extra:
        db.add(Record(owner_id="owner", collection=collection, external_id=external_id, data=data))
    await db.flush()


def test_similar_questions_are_checked_before_saving():
    with pytest.raises(ValidationError):
        debrief.Similar.model_validate({**SIMILAR_MCQ, "answer": "E"})
    with pytest.raises(ValidationError):
        debrief.Similar.model_validate({**SIMILAR_MCQ, "choices": ["1", "2", " 1 ", "4"]})
    with pytest.raises(ValidationError):
        debrief.Similar.model_validate({**SIMILAR_NAT, "choices": ["1", "2"]})
    with pytest.raises(ValidationError):
        debrief.Similar.model_validate({**SIMILAR_MCQ, "type": "MSQ"})
    msq = debrief.Similar.model_validate({**SIMILAR_MCQ, "type": "MSQ", "answer": ["D", "B"]})
    assert msq.answer == ["B", "D"]
    with pytest.raises(ValidationError):
        debrief.Similar.model_validate({**SIMILAR_MCQ, "choice_notes": ["Only one note."]})
    with pytest.raises(ValidationError):
        debrief.Similar.model_validate({**SIMILAR_NAT, "explanation": "Too short to teach."})
    with pytest.raises(ValidationError):
        walkthrough(key_check="close-enough")


def test_a_set_has_four_or_five_questions_that_climb_in_level():
    assert [q.difficulty for q in walkthrough().similar] == [
        "moderate",
        "moderate",
        "hard",
        "toughest",
    ]
    for similar in (
        SET[:3],
        [*SET, SIMILAR_NAT, SIMILAR_NAT],
        [SIMILAR_MCQ, SIMILAR_NAT, SIMILAR_NAT, SIMILAR_TOP],
        [SIMILAR_NAT] * 4,
        [SIMILAR_MCQ, SIMILAR_MCQ, SIMILAR_TOP, SIMILAR_TOP],
    ):
        with pytest.raises(ValidationError):
            walkthrough(similar=similar)
    with pytest.raises(ValidationError):
        walkthrough(intuition="Too short.")
    with pytest.raises(ValidationError):
        debrief.SimilarAppend.model_validate({"similar": [SIMILAR_TOP, SIMILAR_NAT]})


def test_answers_and_grades():
    assert debrief.normalise("b, a", "MSQ") == ["A", "B"]
    assert debrief.normalise(["A", "B"], "MCQ") is None
    assert debrief.normalise(" 6596 ", "NAT") == 6596
    assert debrief.grade("NAT", 6596.0000000001, 6596)
    assert not debrief.grade("MCQ", ["A"], "A")
    assert debrief.categorise("right", "medium") == "right-unsure"
    zone_now = datetime(2026, 12, 14, 17, 31, tzinfo=UTC)  # 11:01 PM in India
    assert (
        debrief.next_check_at(zone_now, debrief.ZoneInfo("Asia/Kolkata"))
        == "2026-12-15T03:30:00+00:00"  # 9 AM in India
    )


@pytest.mark.asyncio
async def test_private_collection_and_live_day_view(db):
    with pytest.raises(HTTPException):
        require_collection(debrief.COLLECTION)
    await setup(
        db,
        receipt("go:1", at(19, 40), selected="C", correct=False, sure="medium"),
        receipt("go:2", at(19, 45), decision="SKIP", selected=None, sure=None),
        receipt("go:2", at(19, 50), selected="A", correct=True, sure="low"),
        receipt("go:3", at(19, 55), selected="B", correct=False, sure="high"),
        receipt("go:4", at(20, 0), selected="A", correct=True, sure="high"),
        receipt("go:5", at(9, 0, DAY - timedelta(days=1)), selected="B", correct=False),
    )
    view = await debrief.day_view(db, "owner", DAY, NOW)
    assert [item["reattempt"]["question_uid"] for item in view["items"]] == [
        "go:3",
        "go:1",
        "go:2",
        "go:4",
    ]
    assert view["counts"] == {
        "questions": 4,
        "answered": 4,
        "wrong": 2,
        "wrong_sure": 1,
        "right": 2,
        "right_unsure": 1,
        "skipped": 0,
        "medium": 1,
        "low": 1,
    }
    second = view["items"][2]
    assert second["receipts"] == 2 and second["reattempt"]["outcome"] == "right"
    assert [item["walkthrough"] for item in view["items"]] == [
        "waiting",
        "waiting",
        "waiting",
        "not-needed",
    ]
    assert (
        view["items"][0]["reattempt"]["image_path"] == "/pyq/images/official/gate-2024-cs1-62.webp"
    )
    assert view["next_check_at"] == "2026-12-14T17:30:00+00:00"
    assert view["hold"] is None
    assert [row["day"] for row in await debrief.days(db, "owner")] == ["2026-12-14", "2026-12-13"]


@pytest.mark.asyncio
async def test_check_lists_work_with_the_learners_own_notes(db):
    first = receipt(
        "go:100001", at(9, 0, date(2026, 10, 2)), selected="2048", key="6596", kind="NAT"
    )
    first.pop("reattempt_id")
    await setup(
        db,
        receipt("go:100001", at(19, 40), selected="6400", key="6596", kind="NAT"),
        first,
        extra=[
            ("reattempts", "re-go:100001", {"learning_item_id": "li-1", "question_id": "q-1"}),
            ("learning_items", "li-1", {"origin_pyq_attempt_id": "a1"}),
            ("questions", "q-1", {"root_cause": "conceptual", "trigger_sentence": "Split first"}),
            (
                practice_coach.COLLECTION,
                practice_coach.identity("signal", "a0"),
                {"flag": "unsure", "note": "Not sure about the offset"},
            ),
        ],
    )
    result = await debrief.run_check(db, "owner", DAY, NOW)
    assert result["status"] == "ok" and result["counts"]["wrong_sure"] == 1
    [task] = result["needs_walkthrough"]
    assert task["your_answer"] == 6400 and task["key"] == 6596 and task["question_html"] is None
    assert task["first_attempt"]["selected"] == 2048
    assert task["learner_note"] == {
        "reason": "conceptual",
        "fix": "Split first",
        "pattern": None,
        "flag": "unsure",
        "note": "Not sure about the offset",
    }
    view = await debrief.day_view(db, "owner", DAY, NOW)
    assert view["check"]["checked_at"] == NOW.isoformat()


@pytest.mark.asyncio
async def test_walkthrough_hides_keys_until_answered_and_answers_stand(db):
    await setup(db, receipt("go:100001", at(19, 40), selected="6400", key="6596", kind="NAT"))
    with pytest.raises(HTTPException) as missing:
        await debrief.add_walkthrough(db, "owner", walkthrough("go:404"))
    assert missing.value.status_code == 404
    view = await debrief.add_walkthrough(db, "owner", walkthrough())
    with pytest.raises(HTTPException) as twice:
        await debrief.add_walkthrough(db, "owner", walkthrough())
    assert twice.value.status_code == 409

    nat, _, mcq, _ = view["walkthrough"]["similar"]
    assert view["walkthrough_state"] == "ready"
    assert "answer" not in nat and nat["result"] is None
    assert "explanation" not in str(nat) and "29480" not in str(nat)
    assert "choice_notes" not in str(mcq) and "trap" not in str(mcq)
    assert mcq["choices"] == SIMILAR_MCQ["choices"] and mcq["difficulty"] == "hard"
    assert view["walkthrough"]["intuition"].startswith("An address")
    assert view["walkthrough"]["steps"][0]["why"] == "Divide."

    with pytest.raises(HTTPException) as misfit:
        await debrief.answer_similar(
            db, "owner", mcq["id"], debrief.AnswerDraft(answer=["A", "B"], confidence="low")
        )
    assert misfit.value.status_code == 422
    wrong = await debrief.answer_similar(
        db, "owner", nat["id"], debrief.AnswerDraft(answer=29680, confidence="medium")
    )
    assert wrong["result"]["correct"] is False and wrong["result"]["key"] == 29480
    assert wrong["result"]["idea"] == SIMILAR_NAT["idea"] and wrong["result"]["trap"] is None
    again = await debrief.answer_similar(
        db, "owner", nat["id"], debrief.AnswerDraft(answer=29680, confidence="medium")
    )
    assert again["result"]["answered_at"] == wrong["result"]["answered_at"]
    with pytest.raises(HTTPException) as changed:
        await debrief.answer_similar(
            db, "owner", nat["id"], debrief.AnswerDraft(answer=29480, confidence="high")
        )
    assert changed.value.status_code == 409

    day = await debrief.day_view(db, "owner", DAY, NOW)
    assert day["items"][0]["practice"] == {"total": 4, "answered": 1, "right": 0}
    assert not day["items"][0]["done"]


@pytest.mark.asyncio
async def test_a_revision_keeps_answered_questions_and_replaces_the_rest(db):
    await setup(db, receipt("go:100001", at(19, 40), selected="6400", key="6596", kind="NAT"))
    with pytest.raises(HTTPException) as missing:
        await debrief.revise_walkthrough(db, "owner", walkthrough())
    assert missing.value.status_code == 404
    view = await debrief.add_walkthrough(db, "owner", walkthrough())
    first = view["walkthrough"]["similar"]
    await debrief.answer_similar(
        db, "owner", first[2]["id"], debrief.AnswerDraft(answer="C", confidence="high")
    )
    await debrief.set_feeling(db, "owner", "go:100001", debrief.FeelingDraft(feeling="shaky"))

    revised = await debrief.revise_walkthrough(
        db, "owner", walkthrough(title="Pages, frames and the offset that never moves")
    )
    w = revised["walkthrough"]
    assert w["title"].startswith("Pages, frames")
    assert w["created_at"] == view["walkthrough"]["created_at"] and w["revised_at"]
    assert [q["position"] for q in w["similar"]] == [0, 1, 2, 3, 4]
    kept = w["similar"][0]
    assert kept["id"] == first[2]["id"] and kept["result"]["answer"] == "C"
    assert {q["id"] for q in w["similar"][1:]}.isdisjoint(q["id"] for q in first)
    assert w["feeling"] == "shaky"
    # The new set is unanswered, so no follow-up is asked for yet.
    assert (await debrief.run_check(db, "owner", DAY, NOW))["needs_follow_up"] == []


@pytest.mark.asyncio
async def test_follow_ups_come_after_every_similar_question_is_answered(db):
    await setup(db, receipt("go:100001", at(19, 40), selected="6400", key="6596", kind="NAT"))
    view = await debrief.add_walkthrough(db, "owner", walkthrough(similar=SET[:2] + SET[2:3] * 2))
    nat, other, mcq, last = view["walkthrough"]["similar"]
    assert (await debrief.run_check(db, "owner", DAY, NOW))["needs_follow_up"] == []
    await debrief.answer_similar(
        db, "owner", nat["id"], debrief.AnswerDraft(answer=29680, confidence="low")
    )
    await debrief.answer_similar(
        db, "owner", other["id"], debrief.AnswerDraft(answer=29480, confidence="low")
    )
    await debrief.answer_similar(
        db, "owner", mcq["id"], debrief.AnswerDraft(answer="C", confidence="high")
    )
    await debrief.answer_similar(
        db, "owner", last["id"], debrief.AnswerDraft(answer="B", confidence="high")
    )
    assert (await debrief.run_check(db, "owner", DAY, NOW))["needs_follow_up"] == []

    await debrief.set_feeling(db, "owner", "go:100001", debrief.FeelingDraft(feeling="shaky"))
    [task] = (await debrief.run_check(db, "owner", DAY, NOW))["needs_follow_up"]
    assert task["reason"] == "shaky"
    assert [(q["answered"], q["correct"]) for q in task["similar_so_far"]] == [
        (29680, False),
        (29480, True),
        ("C", False),
        ("B", True),
    ]
    assert task["similar_so_far"][2]["difficulty"] == "hard"

    more = debrief.SimilarAppend.model_validate({"similar": [SIMILAR_NAT]})
    view = await debrief.append_similar(db, "owner", "go:100001", more)
    assert [q["position"] for q in view["walkthrough"]["similar"]] == [0, 1, 2, 3, 4]
    assert (await debrief.run_check(db, "owner", DAY, NOW))["needs_follow_up"] == []
    fifth = view["walkthrough"]["similar"][4]
    await debrief.answer_similar(
        db, "owner", fifth["id"], debrief.AnswerDraft(answer=1, confidence="low")
    )
    [task] = (await debrief.run_check(db, "owner", DAY, NOW))["needs_follow_up"]
    assert task["reason"] == "missed-similar"


@pytest.mark.asyncio
async def test_an_open_exam_holds_the_debrief(db):
    await setup(
        db,
        receipt("go:100001", at(19, 40), selected="6400", key="6596", kind="NAT"),
        extra=[("pyq_sessions", "s1", {"status": "paused", "config": {"mode": "exam"}})],
    )
    result = await debrief.run_check(db, "owner", DAY, NOW)
    assert result["status"] == "hold" and result["needs_walkthrough"] == []
    assert (await debrief.day_view(db, "owner", DAY, NOW))["hold"] == debrief.HOLD
    with pytest.raises(HTTPException) as held:
        await debrief.add_walkthrough(db, "owner", walkthrough())
    assert held.value.status_code == 409


def answered_in(test_id, uid, when, **over):
    """An answer given in a finished PYQ practice set, with no re-attempt."""
    data = receipt(uid, when, **over)
    data.pop("reattempt_id")
    return {**data, "pyq_session_id": test_id, "subject": "Theory of Computation"}


@pytest.mark.asyncio
async def test_a_finished_test_gets_walkthroughs_for_every_answer_wrong_ones_first(db):
    test = {
        "status": "completed",
        "started_at": at(9, 0),
        "completed_at": at(11, 30),
        "question_uids": ["go:7", "go:8", "go:9", "go:10"],
        "config": {"mode": "practice", "topicSlug": "regular-language,finite-automata"},
    }
    early = date(2026, 12, 1)
    await setup(
        db,
        answered_in("t1", "go:9", at(9, 30), selected="B", correct=False, sure="high"),
        answered_in("t1", "go:8", at(9, 20), selected="A", correct=True, sure="medium"),
        answered_in("t1", "go:7", at(9, 10), selected="A", correct=True, sure="high"),
        answered_in("t2", "go:7", at(9, 10), selected="C", correct=False),
        answered_in("t3", "go:11", at(9, 10, early), selected="C", correct=False),
        extra=[
            ("pyq_sessions", "t1", test),
            ("pyq_sessions", "t2", {**test, "status": "paused"}),
            ("pyq_sessions", "t3", {**test, "completed_at": at(11, 30, early)}),
        ],
    )
    # A test finished since TESTS_SINCE is listed before any walkthrough exists; an older one
    # without walkthroughs is not.
    [covered] = await debrief.tests(db, "owner")
    assert (covered["test_id"], covered["needing"], covered["ready"]) == ("t1", 3, 0)
    view = await debrief.test_view(db, "owner", "t1")
    assert view["subject"] == "Theory of Computation"
    assert view["topics"] == ["regular language", "finite automata"]
    assert view["counts"]["questions"] == 3 and view["counts"]["wrong"] == 1
    # Paper order, and every answer, the right and sure one too.
    assert [item["reattempt"]["question_uid"] for item in view["items"]] == [
        "go:7",
        "go:8",
        "go:9",
    ]
    assert {item["walkthrough"] for item in view["items"]} == {"waiting"}
    assert view["items"][0]["reattempt"]["reattempt_id"] is None

    # The check hands out test answers wrong first, and a claimed question goes to one run only.
    listed = await debrief.run_check(db, "owner", DAY, NOW)
    assert [task["question_uid"] for task in listed["needs_walkthrough"]] == [
        "go:9",
        "go:8",
        "go:7",
    ]
    assert listed["needs_walkthrough"][0]["test_id"] == "t1"
    assert listed["waiting"]["from_tests"] == 3
    first = await debrief.run_check(db, "owner", DAY, NOW, claim=2)
    second = await debrief.run_check(db, "owner", DAY, NOW, claim=2)
    assert [t["question_uid"] for t in first["needs_walkthrough"]] == ["go:9", "go:8"]
    assert [t["question_uid"] for t in second["needs_walkthrough"]] == ["go:7"]
    later = await debrief.run_check(db, "owner", DAY, NOW + timedelta(hours=3))
    assert len(later["needs_walkthrough"]) == 3

    # An unfinished test is never shown.
    with pytest.raises(HTTPException) as missing:
        await debrief.test_view(db, "owner", "t2")
    assert missing.value.status_code == 404

    await debrief.add_walkthrough(db, "owner", walkthrough("go:7"))
    page = await debrief.add_walkthrough(db, "owner", walkthrough("go:9"))
    assert page["test"]["test_id"] == "t1" and page["walkthrough"]["title"]
    assert page["walkthrough"]["gate_tricks"]
    assert page["reattempt"]["selected"] == "B" and page["history"] == [page["reattempt"]]
    [listed] = await debrief.tests(db, "owner")
    assert (listed["test_id"], listed["needing"], listed["ready"], listed["done"]) == (
        "t1",
        3,
        2,
        0,
    )
    revised = await debrief.revise_walkthrough(db, "owner", walkthrough("go:9"))
    assert revised["test"]["test_id"] == "t1"

    # A test walkthrough is followed up at any day's check once the learner asks for more.
    for question in revised["walkthrough"]["similar"]:
        answer = 1 if question["type"] == "NAT" else "A"
        await debrief.answer_similar(
            db, "owner", question["id"], debrief.AnswerDraft(answer=answer, confidence="low")
        )
    await debrief.set_feeling(db, "owner", "go:9", debrief.FeelingDraft(feeling="shaky"))
    [task] = (await debrief.run_check(db, "owner", DAY + timedelta(days=3), NOW))["needs_follow_up"]
    assert (task["question_uid"], task["reason"], task["test_id"]) == ("go:9", "shaky", "t1")
