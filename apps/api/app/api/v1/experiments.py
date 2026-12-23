import csv
import io
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.db.session import AsyncSessionLocal, get_db
from app.models.experiment import Experiment, ExperimentResult, ExperimentRun
from app.models.question import Question, QuestionSet
from app.models.user import User
from app.schemas.experiments import (
    ExperimentCreateRequest,
    ExperimentDetailOut,
    ExperimentResultOut,
    ExperimentRunOut,
    ExperimentSummaryOut,
    ExperimentUpdateRequest,
)
from app.services.experiments.metrics import sanitize_csv_cell
from app.services.experiments.runner import (
    build_arms_for_request,
    process_experiment_job,
    schedule_experiment_task,
)

router = APIRouter(prefix="/experiments", tags=["experiments"])
settings = get_settings()


@router.get("", response_model=list[ExperimentSummaryOut])
async def list_experiments(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ExperimentSummaryOut]:
    rows = (
        await db.execute(
            select(Experiment)
            .where(Experiment.user_id == current_user.id)
            .order_by(Experiment.created_at.desc())
        )
    ).scalars().all()
    return [ExperimentSummaryOut.model_validate(e) for e in rows]


@router.post("", response_model=ExperimentDetailOut, status_code=status.HTTP_201_CREATED)
async def create_experiment(
    payload: ExperimentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExperimentDetailOut:
    qs = (
        await db.execute(
            select(QuestionSet).where(
                QuestionSet.id == payload.question_set_id,
                QuestionSet.user_id == current_user.id,
            )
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
    if not questions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Question set has no questions to evaluate.",
        )

    arm_specs = build_arms_for_request(payload)
    total_items = len(arm_specs) * len(questions)

    exp = Experiment(
        user_id=current_user.id,
        question_set_id=qs.id,
        name=payload.name.strip(),
        rq_type=payload.rq_type,
        config_json={
            "document_ids": [str(d) for d in payload.document_ids],
            "top_n": payload.top_n,
            "top_k": payload.top_k,
            "reranker_mode": payload.reranker_mode,
            "swap_order": payload.swap_order,
            "strip_markdown": payload.strip_markdown,
        },
        status="queued" if payload.run_immediately else "paused",
        total_items=total_items,
        completed_items=0,
    )
    db.add(exp)
    await db.flush()

    created_runs: list[ExperimentRun] = []
    created_results: list[ExperimentResult] = []
    for spec in arm_specs:
        run = ExperimentRun(
            user_id=current_user.id,
            experiment_id=exp.id,
            arm_label=spec["arm_label"],
            config_json=spec,
            status="queued" if payload.run_immediately else "paused",
        )
        db.add(run)
        await db.flush()
        created_runs.append(run)

        for q in questions:
            res = ExperimentResult(
                user_id=current_user.id,
                experiment_id=exp.id,
                experiment_run_id=run.id,
                question_id=q.id,
                status="pending",
                mode=spec["mode"],
            )
            db.add(res)
            created_results.append(res)

    await db.commit()
    await db.refresh(exp)

    if payload.run_immediately:
        if settings.environment == "test":
            bind = db.get_bind()
            sf = (
                async_sessionmaker(bind=bind, class_=AsyncSession, expire_on_commit=False)
                if isinstance(bind, AsyncEngine)
                else AsyncSessionLocal
            )
            await process_experiment_job(exp.id, sf, settings, pace_delay_s=0.0)
            await db.refresh(exp)
        else:
            schedule_experiment_task(exp.id, AsyncSessionLocal, settings)

    runs_out = (
        await db.execute(
            select(ExperimentRun).where(ExperimentRun.experiment_id == exp.id)
        )
    ).scalars().all()
    results_out = (
        await db.execute(
            select(ExperimentResult).where(ExperimentResult.experiment_id == exp.id)
        )
    ).scalars().all()

    return ExperimentDetailOut(
        **ExperimentSummaryOut.model_validate(exp).model_dump(),
        runs=[ExperimentRunOut.model_validate(r) for r in runs_out],
        results=[ExperimentResultOut.model_validate(r) for r in results_out],
    )


@router.get("/compare", response_model=list[ExperimentDetailOut])
async def compare_experiments(
    ids: list[UUID] = Query(min_length=1),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ExperimentDetailOut]:
    exps = (
        await db.execute(
            select(Experiment).where(Experiment.id.in_(ids), Experiment.user_id == current_user.id)
        )
    ).scalars().all()
    out: list[ExperimentDetailOut] = []
    for exp in exps:
        runs = (
            await db.execute(
                select(ExperimentRun).where(ExperimentRun.experiment_id == exp.id)
            )
        ).scalars().all()
        results = (
            await db.execute(
                select(ExperimentResult).where(ExperimentResult.experiment_id == exp.id)
            )
        ).scalars().all()
        out.append(
            ExperimentDetailOut(
                **ExperimentSummaryOut.model_validate(exp).model_dump(),
                runs=[ExperimentRunOut.model_validate(r) for r in runs],
                results=[ExperimentResultOut.model_validate(r) for r in results],
            )
        )
    return out


@router.get("/{exp_id}", response_model=ExperimentDetailOut)
async def get_experiment(
    exp_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExperimentDetailOut:
    exp = (
        await db.execute(
            select(Experiment).where(Experiment.id == exp_id, Experiment.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if exp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found.")

    runs = (
        await db.execute(
            select(ExperimentRun)
            .where(ExperimentRun.experiment_id == exp.id)
            .order_by(ExperimentRun.created_at.asc())
        )
    ).scalars().all()
    results = (
        await db.execute(
            select(ExperimentResult)
            .where(ExperimentResult.experiment_id == exp.id)
            .order_by(ExperimentResult.created_at.asc())
        )
    ).scalars().all()

    return ExperimentDetailOut(
        **ExperimentSummaryOut.model_validate(exp).model_dump(),
        runs=[ExperimentRunOut.model_validate(r) for r in runs],
        results=[ExperimentResultOut.model_validate(r) for r in results],
    )


@router.patch("/{exp_id}", response_model=ExperimentSummaryOut)
async def update_experiment(
    exp_id: UUID,
    payload: ExperimentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExperimentSummaryOut:
    exp = (
        await db.execute(
            select(Experiment).where(Experiment.id == exp_id, Experiment.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if exp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found.")

    if payload.name is not None:
        exp.name = payload.name.strip()
    if payload.status is not None:
        exp.status = payload.status
    await db.commit()
    await db.refresh(exp)
    return ExperimentSummaryOut.model_validate(exp)


@router.post("/{exp_id}/resume", response_model=ExperimentSummaryOut)
async def resume_experiment(
    exp_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExperimentSummaryOut:
    exp = (
        await db.execute(
            select(Experiment).where(Experiment.id == exp_id, Experiment.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if exp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found.")

    exp.status = "queued"
    await db.commit()
    await db.refresh(exp)

    if settings.environment == "test":
        bind = db.get_bind()
        sf = (
            async_sessionmaker(bind=bind, class_=AsyncSession, expire_on_commit=False)
            if isinstance(bind, AsyncEngine)
            else AsyncSessionLocal
        )
        await process_experiment_job(exp.id, sf, settings, pace_delay_s=0.0)
        await db.refresh(exp)
    else:
        schedule_experiment_task(exp.id, AsyncSessionLocal, settings)
    return ExperimentSummaryOut.model_validate(exp)


@router.delete("/{exp_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_experiment(
    exp_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    exp = (
        await db.execute(
            select(Experiment).where(Experiment.id == exp_id, Experiment.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if exp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found.")
    await db.delete(exp)
    await db.commit()


@router.get("/{exp_id}/export.csv")
async def export_experiment_csv(
    exp_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    exp = (
        await db.execute(
            select(Experiment).where(Experiment.id == exp_id, Experiment.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if exp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found.")

    runs = {
        r.id: r
        for r in (
            await db.execute(
                select(ExperimentRun).where(ExperimentRun.experiment_id == exp.id)
            )
        ).scalars().all()
    }
    questions = {
        q.id: q
        for q in (
            await db.execute(
                select(Question).where(Question.question_set_id == exp.question_set_id)
            )
        ).scalars().all()
    }
    results = (
        await db.execute(
            select(ExperimentResult).where(ExperimentResult.experiment_id == exp.id)
        )
    ).scalars().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "experiment_name",
            "rq_type",
            "arm_label",
            "mode",
            "question",
            "status",
            "abstained",
            "recall_at_k",
            "mrr",
            "ndcg_at_k",
            "faithfulness_llm_estimate",
            "correctness_llm_estimate",
            "human_faithfulness_label",
            "needs_no_retrieval_flag",
            "judge_position_consistent",
            "judge_md_agreement",
            "total_latency_ms",
            "input_tokens",
            "output_tokens",
            "cited_chunk_ids",
            "answer",
        ]
    )
    for res in results:
        run = runs.get(res.experiment_run_id)
        q = questions.get(res.question_id)
        bias = res.judge_bias_trace or {}
        writer.writerow(
            [
                sanitize_csv_cell(exp.name),
                sanitize_csv_cell(exp.rq_type),
                sanitize_csv_cell(run.arm_label if run else ""),
                sanitize_csv_cell(res.mode),
                sanitize_csv_cell(q.prompt if q else ""),
                sanitize_csv_cell(res.status),
                res.abstained,
                res.retrieval_metrics.get("recall_at_k"),
                res.retrieval_metrics.get("mrr"),
                res.retrieval_metrics.get("ndcg_at_k"),
                res.faithfulness_score_estimate,
                res.correctness_score_estimate,
                sanitize_csv_cell(q.human_faithfulness_label if q else ""),
                res.needs_no_retrieval_flag,
                bias.get("position_consistent"),
                bias.get("md_agreement"),
                res.latency_ms.get("total"),
                res.token_usage.get("input_tokens"),
                res.token_usage.get("output_tokens"),
                sanitize_csv_cell(";".join(res.cited_chunk_ids)),
                sanitize_csv_cell(res.answer),
            ]
        )

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="experiment-{exp.id}.csv"'},
    )
