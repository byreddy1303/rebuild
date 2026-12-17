from datetime import date

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import CurrentUser, DbDep
from app.api.routes.local_learning_engine import require_local_workspace
from app.services import reattempt_debrief as service

router = APIRouter(dependencies=[Depends(require_local_workspace)])


@router.get("/days")
async def days(identity: CurrentUser, db: DbDep):
    return await service.days(db, identity.user_id)


@router.get("/days/{day}")
async def day_view(day: date, identity: CurrentUser, db: DbDep):
    return await service.day_view(db, identity.user_id, day)


@router.post("/checks")
async def run_check(
    identity: CurrentUser,
    db: DbDep,
    day: date | None = None,
    payload: service.CheckDraft | None = None,
):
    claim = payload.claim if payload else 0
    result = await service.run_check(db, identity.user_id, day, claim=claim)
    await db.commit()
    return result


@router.get("/questions/{question_uid}")
async def question_view(
    question_uid: str, identity: CurrentUser, db: DbDep, day: date | None = None
):
    return await service.question_view(db, identity.user_id, question_uid, day)


@router.get("/tests")
async def tests(identity: CurrentUser, db: DbDep):
    return await service.tests(db, identity.user_id)


@router.get("/tests/{test_id}")
async def test_view(test_id: str, identity: CurrentUser, db: DbDep):
    return await service.test_view(db, identity.user_id, test_id)


@router.get("/tests/{test_id}/questions/{question_uid}")
async def test_question_view(test_id: str, question_uid: str, identity: CurrentUser, db: DbDep):
    return await service.test_question_view(db, identity.user_id, test_id, question_uid)


@router.put("/questions/{question_uid}/feeling")
async def set_feeling(
    question_uid: str, payload: service.FeelingDraft, identity: CurrentUser, db: DbDep
):
    result = await service.set_feeling(db, identity.user_id, question_uid, payload)
    await db.commit()
    return result


@router.post("/walkthroughs")
async def add_walkthrough(payload: service.WalkthroughDraft, identity: CurrentUser, db: DbDep):
    result = await service.add_walkthrough(db, identity.user_id, payload)
    await db.commit()
    return result


@router.put("/walkthroughs/{question_uid}")
async def revise_walkthrough(
    question_uid: str, payload: service.WalkthroughDraft, identity: CurrentUser, db: DbDep
):
    if payload.question_uid != question_uid:
        raise HTTPException(422, "The file is for a different question than the address.")
    result = await service.revise_walkthrough(db, identity.user_id, payload)
    await db.commit()
    return result


@router.post("/walkthroughs/{question_uid}/similar")
async def append_similar(
    question_uid: str, payload: service.SimilarAppend, identity: CurrentUser, db: DbDep
):
    result = await service.append_similar(db, identity.user_id, question_uid, payload)
    await db.commit()
    return result


@router.post("/similar/{similar_id}/answer")
async def answer_similar(
    similar_id: str, payload: service.AnswerDraft, identity: CurrentUser, db: DbDep
):
    result = await service.answer_similar(db, identity.user_id, similar_id, payload)
    await db.commit()
    return result
