import csv
import io
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.study import ResearchStudy
from app.models.user import User
from app.schemas.studies import (
    ScreeningStage,
    StudyCreateRequest,
    StudyOut,
    StudyUpdateRequest,
)
from app.services.experiments.metrics import sanitize_csv_cell

router = APIRouter(prefix="/studies", tags=["studies"])


@router.get("", response_model=list[StudyOut])
async def list_studies(
    stage: ScreeningStage | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[StudyOut]:
    stmt = select(ResearchStudy).where(ResearchStudy.user_id == current_user.id)
    if stage is not None:
        stmt = stmt.where(ResearchStudy.screening_stage == stage)
    stmt = stmt.order_by(ResearchStudy.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return [StudyOut.model_validate(s) for s in rows]


@router.post("", response_model=StudyOut, status_code=status.HTTP_201_CREATED)
async def create_study(
    payload: StudyCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyOut:
    study = ResearchStudy(
        user_id=current_user.id,
        title=payload.title.strip(),
        authors=payload.authors.strip(),
        year=payload.year,
        venue=payload.venue.strip() if payload.venue else None,
        doi_or_url=payload.doi_or_url.strip() if payload.doi_or_url else None,
        abstract=payload.abstract.strip() if payload.abstract else None,
        screening_stage=payload.screening_stage,
        exclusion_reason=payload.exclusion_reason.strip() if payload.exclusion_reason else None,
        screening_notes=payload.screening_notes.strip() if payload.screening_notes else None,
        extraction_json=payload.extraction_json.model_dump(),
    )
    db.add(study)
    await db.commit()
    await db.refresh(study)
    return StudyOut.model_validate(study)


@router.get("/export.csv")
async def export_studies_csv(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    rows = (
        await db.execute(
            select(ResearchStudy)
            .where(ResearchStudy.user_id == current_user.id)
            .order_by(ResearchStudy.created_at.desc())
        )
    ).scalars().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "id",
            "title",
            "authors",
            "year",
            "venue",
            "doi_or_url",
            "screening_stage",
            "exclusion_reason",
            "study_design",
            "corpus_dataset",
            "chunking_methods",
            "retrieval_methods",
            "reranking_methods",
            "evaluation_metrics",
            "main_findings",
            "limitations",
            "quality_notes",
        ]
    )
    for s in rows:
        ext = s.extraction_json or {}
        writer.writerow(
            [
                str(s.id),
                sanitize_csv_cell(s.title),
                sanitize_csv_cell(s.authors),
                s.year,
                sanitize_csv_cell(s.venue),
                sanitize_csv_cell(s.doi_or_url),
                sanitize_csv_cell(s.screening_stage),
                sanitize_csv_cell(s.exclusion_reason),
                sanitize_csv_cell(ext.get("study_design")),
                sanitize_csv_cell(ext.get("corpus_dataset")),
                sanitize_csv_cell(ext.get("chunking_methods")),
                sanitize_csv_cell(ext.get("retrieval_methods")),
                sanitize_csv_cell(ext.get("reranking_methods")),
                sanitize_csv_cell(ext.get("evaluation_metrics")),
                sanitize_csv_cell(ext.get("main_findings")),
                sanitize_csv_cell(ext.get("limitations")),
                sanitize_csv_cell(ext.get("quality_notes")),
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="research-studies.csv"'},
    )


@router.get("/{study_id}", response_model=StudyOut)
async def get_study(
    study_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyOut:
    study = (
        await db.execute(
            select(ResearchStudy).where(
                ResearchStudy.id == study_id, ResearchStudy.user_id == current_user.id
            )
        )
    ).scalar_one_or_none()
    if study is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Study not found.")
    return StudyOut.model_validate(study)


@router.patch("/{study_id}", response_model=StudyOut)
async def update_study(
    study_id: UUID,
    payload: StudyUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyOut:
    study = (
        await db.execute(
            select(ResearchStudy).where(
                ResearchStudy.id == study_id, ResearchStudy.user_id == current_user.id
            )
        )
    ).scalar_one_or_none()
    if study is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Study not found.")

    data = payload.model_dump(exclude_unset=True)
    if "extraction_json" in data and payload.extraction_json is not None:
        study.extraction_json = payload.extraction_json.model_dump()
        del data["extraction_json"]

    for field, val in data.items():
        if isinstance(val, str):
            setattr(study, field, val.strip())
        else:
            setattr(study, field, val)

    await db.commit()
    await db.refresh(study)
    return StudyOut.model_validate(study)


@router.delete("/{study_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_study(
    study_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    study = (
        await db.execute(
            select(ResearchStudy).where(
                ResearchStudy.id == study_id, ResearchStudy.user_id == current_user.id
            )
        )
    ).scalar_one_or_none()
    if study is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Study not found.")
    await db.delete(study)
    await db.commit()
