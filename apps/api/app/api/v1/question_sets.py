from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.question import Question, QuestionSet
from app.models.user import User
from app.schemas.question_sets import (
    QuestionCreateRequest,
    QuestionOut,
    QuestionSetCreateRequest,
    QuestionSetDetailOut,
    QuestionSetSummaryOut,
    QuestionSetUpdateRequest,
    QuestionUpdateRequest,
)

router = APIRouter(tags=["question-sets"])


@router.get("/question-sets", response_model=list[QuestionSetSummaryOut])
async def list_question_sets(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[QuestionSetSummaryOut]:
    stmt = (
        select(QuestionSet, func.count(Question.id))
        .outerjoin(Question, QuestionSet.id == Question.question_set_id)
        .where(QuestionSet.user_id == current_user.id)
        .group_by(QuestionSet.id)
        .order_by(QuestionSet.created_at.desc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        QuestionSetSummaryOut(
            id=qs.id,
            name=qs.name,
            description=qs.description,
            question_count=int(cnt),
            created_at=qs.created_at,
            updated_at=qs.updated_at,
        )
        for qs, cnt in rows
    ]


@router.post("/question-sets", response_model=QuestionSetSummaryOut, status_code=status.HTTP_201_CREATED)
async def create_question_set(
    payload: QuestionSetCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QuestionSetSummaryOut:
    qs = QuestionSet(
        user_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
    )
    db.add(qs)
    await db.commit()
    await db.refresh(qs)
    return QuestionSetSummaryOut(
        id=qs.id,
        name=qs.name,
        description=qs.description,
        question_count=0,
        created_at=qs.created_at,
        updated_at=qs.updated_at,
    )


@router.get("/question-sets/{set_id}", response_model=QuestionSetDetailOut)
async def get_question_set(
    set_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QuestionSetDetailOut:
    qs = (
        await db.execute(
            select(QuestionSet).where(QuestionSet.id == set_id, QuestionSet.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if qs is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question set not found.")

    questions = (
        await db.execute(
            select(Question)
            .where(Question.question_set_id == qs.id, Question.user_id == current_user.id)
            .order_by(Question.created_at.asc())
        )
    ).scalars().all()

    return QuestionSetDetailOut(
        id=qs.id,
        name=qs.name,
        description=qs.description,
        question_count=len(questions),
        created_at=qs.created_at,
        updated_at=qs.updated_at,
        questions=[QuestionOut.model_validate(q) for q in questions],
    )


@router.patch("/question-sets/{set_id}", response_model=QuestionSetSummaryOut)
async def update_question_set(
    set_id: UUID,
    payload: QuestionSetUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QuestionSetSummaryOut:
    qs = (
        await db.execute(
            select(QuestionSet).where(QuestionSet.id == set_id, QuestionSet.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if qs is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question set not found.")

    if payload.name is not None:
        qs.name = payload.name.strip()
    if payload.description is not None:
        qs.description = payload.description.strip()
    await db.commit()
    await db.refresh(qs)
    cnt = int(
        (
            await db.execute(select(func.count(Question.id)).where(Question.question_set_id == qs.id))
        ).scalar_one()
    )
    return QuestionSetSummaryOut(
        id=qs.id,
        name=qs.name,
        description=qs.description,
        question_count=cnt,
        created_at=qs.created_at,
        updated_at=qs.updated_at,
    )


@router.delete("/question-sets/{set_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_question_set(
    set_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    qs = (
        await db.execute(
            select(QuestionSet).where(QuestionSet.id == set_id, QuestionSet.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if qs is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question set not found.")
    await db.delete(qs)
    await db.commit()


@router.post(
    "/question-sets/{set_id}/questions",
    response_model=QuestionOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_question(
    set_id: UUID,
    payload: QuestionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QuestionOut:
    qs = (
        await db.execute(
            select(QuestionSet).where(QuestionSet.id == set_id, QuestionSet.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if qs is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question set not found.")

    q = Question(
        user_id=current_user.id,
        question_set_id=qs.id,
        prompt=payload.prompt.strip(),
        reference_answer=payload.reference_answer.strip() if payload.reference_answer else None,
        unanswerable=payload.unanswerable,
        gold_chunk_ids=[str(cid) for cid in payload.gold_chunk_ids],
        gold_passages=[
            {
                "document_id": str(gp.document_id) if gp.document_id else None,
                "text_snippet": gp.text_snippet,
                "notes": gp.notes,
            }
            for gp in payload.gold_passages
        ],
        human_faithfulness_label=payload.human_faithfulness_label,
        human_citation_label=payload.human_citation_label,
        human_notes=payload.human_notes,
    )
    db.add(q)
    await db.commit()
    await db.refresh(q)
    return QuestionOut.model_validate(q)


@router.patch("/questions/{question_id}", response_model=QuestionOut)
async def update_question(
    question_id: UUID,
    payload: QuestionUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QuestionOut:
    q = (
        await db.execute(
            select(Question).where(Question.id == question_id, Question.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if q is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")

    data = payload.model_dump(exclude_unset=True)
    if "prompt" in data and data["prompt"] is not None:
        q.prompt = data["prompt"].strip()
    if "reference_answer" in data:
        q.reference_answer = data["reference_answer"].strip() if data["reference_answer"] else None
    if "unanswerable" in data and data["unanswerable"] is not None:
        q.unanswerable = data["unanswerable"]
    if "gold_chunk_ids" in data and data["gold_chunk_ids"] is not None:
        q.gold_chunk_ids = [str(cid) for cid in data["gold_chunk_ids"]]
    if "gold_passages" in data and data["gold_passages"] is not None:
        q.gold_passages = [
            {
                "document_id": str(gp["document_id"]) if gp.get("document_id") else None,
                "text_snippet": gp["text_snippet"],
                "notes": gp.get("notes", ""),
            }
            for gp in data["gold_passages"]
        ]
    for field in ("human_faithfulness_label", "human_citation_label", "human_notes"):
        if field in data:
            setattr(q, field, data[field])

    await db.commit()
    await db.refresh(q)
    return QuestionOut.model_validate(q)


@router.delete("/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_question(
    question_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    q = (
        await db.execute(
            select(Question).where(Question.id == question_id, Question.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if q is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")
    await db.delete(q)
    await db.commit()
