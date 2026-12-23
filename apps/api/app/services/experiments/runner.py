import asyncio
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings, get_settings
from app.models.experiment import Experiment, ExperimentResult, ExperimentRun
from app.models.question import Question
from app.schemas.experiments import ExperimentCreateRequest
from app.services.experiments.evaluators import (
    evaluate_claim_faithfulness,
    evaluate_judge_with_bias_controls,
    judge_answer_correctness,
    run_closed_book_answer,
    score_to_faithfulness_bucket,
)
from app.services.experiments.metrics import compute_retrieval_metrics
from app.services.providers.base import ProviderError
from app.services.providers.factory import build_judge_provider, build_llm_provider
from app.services.rag.pipeline import execute_rag_pipeline

# Prevent duplicate concurrent workers for the same experiment in-process
_ACTIVE_TASKS: dict[UUID, asyncio.Task[None]] = {}


def build_arms_for_request(payload: ExperimentCreateRequest) -> list[dict[str, Any]]:
    """Expand an RQ1-RQ5 or custom experiment request into concrete execution arms."""
    if payload.arms:
        return [
            {
                "arm_label": arm.arm_label
                or f"{arm.mode}:{arm.retrieval_mode}+rr={arm.reranker_mode}",
                "retrieval_mode": arm.retrieval_mode,
                "reranker_mode": arm.reranker_mode,
                "chunk_strategy_filter": arm.chunk_strategy_filter,
                "mode": arm.mode,
            }
            for arm in payload.arms
        ]

    if payload.rq_type == "rq1_chunking_rerank":
        rerankers = ["none", payload.reranker_mode] if payload.include_rerank_off_on else [payload.reranker_mode]
        arms: list[dict[str, Any]] = []
        for cs in payload.chunk_strategies:
            for rr in rerankers:
                arms.append(
                    {
                        "arm_label": f"chunk={cs} | rerank={rr}",
                        "retrieval_mode": "hybrid",
                        "reranker_mode": rr,
                        "chunk_strategy_filter": cs,
                        "mode": "rag",
                    }
                )
        return arms

    if payload.rq_type == "rq2_retrieval_modes":
        rerankers = ["none", payload.reranker_mode] if payload.include_rerank_off_on else [payload.reranker_mode]
        arms = []
        for rm in payload.retrieval_modes:
            for rr in rerankers:
                arms.append(
                    {
                        "arm_label": f"{rm} | rerank={rr}",
                        "retrieval_mode": rm,
                        "reranker_mode": rr,
                        "chunk_strategy_filter": None,
                        "mode": "rag",
                    }
                )
        return arms

    if payload.rq_type == "rq3_faithfulness_human":
        return [
            {
                "arm_label": f"faithfulness | hybrid+{payload.reranker_mode}",
                "retrieval_mode": "hybrid",
                "reranker_mode": payload.reranker_mode,
                "chunk_strategy_filter": None,
                "mode": "rag",
            }
        ]

    if payload.rq_type == "rq4_closed_book_vs_rag":
        return [
            {
                "arm_label": "closed_book (no retrieval)",
                "retrieval_mode": "hybrid",
                "reranker_mode": "none",
                "chunk_strategy_filter": None,
                "mode": "closed_book",
            },
            {
                "arm_label": f"rag (hybrid+{payload.reranker_mode})",
                "retrieval_mode": "hybrid",
                "reranker_mode": payload.reranker_mode,
                "chunk_strategy_filter": None,
                "mode": "rag",
            },
        ]

    if payload.rq_type == "rq5_judge_bias":
        return [
            {
                "arm_label": f"judge_bias (swap={payload.swap_order}, strip_md={payload.strip_markdown})",
                "retrieval_mode": "hybrid",
                "reranker_mode": payload.reranker_mode,
                "chunk_strategy_filter": None,
                "mode": "rag",
            }
        ]

    return [
        {
            "arm_label": f"hybrid+{payload.reranker_mode}",
            "retrieval_mode": "hybrid",
            "reranker_mode": payload.reranker_mode,
            "chunk_strategy_filter": None,
            "mode": "rag",
        }
    ]


def _avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 4) if values else None


def aggregate_run_metrics(
    results: list[ExperimentResult], questions_by_id: dict[UUID, Question]
) -> dict[str, Any]:
    completed = [r for r in results if r.status == "completed"]
    recalls = [
        float(r.retrieval_metrics["recall_at_k"])
        for r in completed
        if r.retrieval_metrics.get("recall_at_k") is not None
    ]
    mrrs = [
        float(r.retrieval_metrics["mrr"])
        for r in completed
        if r.retrieval_metrics.get("mrr") is not None
    ]
    ndcgs = [
        float(r.retrieval_metrics["ndcg_at_k"])
        for r in completed
        if r.retrieval_metrics.get("ndcg_at_k") is not None
    ]
    faiths = [
        float(r.faithfulness_score_estimate)
        for r in completed
        if r.faithfulness_score_estimate is not None
    ]
    corrects = [
        float(r.correctness_score_estimate)
        for r in completed
        if r.correctness_score_estimate is not None
    ]
    latencies = [float(r.latency_ms.get("total", 0.0)) for r in completed]
    total_in = sum(int(r.token_usage.get("input_tokens", 0)) for r in completed)
    total_out = sum(int(r.token_usage.get("output_tokens", 0)) for r in completed)
    abstain_cnt = sum(1 for r in completed if r.abstained)
    no_ret_cnt = sum(1 for r in completed if r.needs_no_retrieval_flag)

    # RQ3 human vs LLM agreement
    human_matches = 0
    human_total = 0
    for r in completed:
        q = questions_by_id.get(r.question_id)
        if q and q.human_faithfulness_label and r.faithfulness_score_estimate is not None:
            human_total += 1
            if score_to_faithfulness_bucket(r.faithfulness_score_estimate) == q.human_faithfulness_label:
                human_matches += 1

    # RQ5 bias agreements
    pos_cons = [
        bool(r.judge_bias_trace["position_consistent"])
        for r in completed
        if r.judge_bias_trace and "position_consistent" in r.judge_bias_trace
    ]
    md_agr = [
        bool(r.judge_bias_trace["md_agreement"])
        for r in completed
        if r.judge_bias_trace and "md_agreement" in r.judge_bias_trace
    ]
    ctrl_agr = [
        bool(r.judge_bias_trace["controlled_agreement"])
        for r in completed
        if r.judge_bias_trace and "controlled_agreement" in r.judge_bias_trace
    ]

    return {
        "completed_count": len(completed),
        "failed_count": sum(1 for r in results if r.status == "failed"),
        "recall_at_k": _avg(recalls),
        "mrr": _avg(mrrs),
        "ndcg_at_k": _avg(ndcgs),
        "avg_faithfulness_estimate": _avg(faiths),
        "avg_correctness_estimate": _avg(corrects),
        "llm_scores_are_estimates": True,
        "abstention_rate": round(abstain_cnt / len(completed), 4) if completed else None,
        "needs_no_retrieval_count": no_ret_cnt,
        "human_faithfulness_agreement": round(human_matches / human_total, 4) if human_total else None,
        "judge_position_consistency": _avg([1.0 if p else 0.0 for p in pos_cons]),
        "judge_markdown_agreement": _avg([1.0 if m else 0.0 for m in md_agr]),
        "judge_controlled_agreement": _avg([1.0 if c else 0.0 for c in ctrl_agr]),
        "avg_latency_ms": round(sum(latencies) / len(latencies), 2) if latencies else None,
        "total_input_tokens": total_in,
        "total_output_tokens": total_out,
    }


async def process_experiment_job(
    experiment_id: UUID,
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    *,
    pace_delay_s: float = 0.0,
) -> None:
    """Execute all pending ExperimentResult checkpoints for an experiment and persist progress."""
    async with session_factory() as db:
        exp = (
            await db.execute(select(Experiment).where(Experiment.id == experiment_id))
        ).scalar_one_or_none()
        if exp is None or exp.status == "paused":
            return

        exp.status = "running"
        if exp.started_at is None:
            exp.started_at = datetime.now(UTC)
        exp.error_message = None
        await db.commit()

        runs = (
            await db.execute(
                select(ExperimentRun)
                .where(ExperimentRun.experiment_id == experiment_id)
                .order_by(ExperimentRun.created_at.asc())
            )
        ).scalars().all()
        runs_by_id = {r.id: r for r in runs}

        questions = (
            await db.execute(
                select(Question).where(Question.question_set_id == exp.question_set_id)
            )
        ).scalars().all()
        questions_by_id = {q.id: q for q in questions}

        pending_results = (
            await db.execute(
                select(ExperimentResult)
                .where(
                    ExperimentResult.experiment_id == experiment_id,
                    ExperimentResult.status == "pending",
                )
                .order_by(ExperimentResult.created_at.asc(), ExperimentResult.id.asc())
            )
        ).scalars().all()

        cfg = exp.config_json or {}
        doc_ids = [UUID(d) for d in (cfg.get("document_ids") or [])] or None
        top_n = int(cfg.get("top_n", 12))
        top_k = int(cfg.get("top_k", 4))
        swap_order = bool(cfg.get("swap_order", True))
        use_md_strip = bool(cfg.get("strip_markdown", True))

        # Track closed-book scores per question for RQ4 needs_no_retrieval flagging
        closed_book_correct_by_q: dict[UUID, float] = {}

        for item in pending_results:
            # Re-check pause flag between checkpoints
            await db.refresh(exp)
            if exp.status == "paused":
                return

            run = runs_by_id[item.experiment_run_id]
            run_cfg = run.config_json
            q = questions_by_id[item.question_id]

            try:
                judge = build_judge_provider(settings)
                if item.mode == "closed_book":
                    llm = build_llm_provider(settings)
                    t0 = asyncio.get_running_loop().time()
                    ans_text, cb_toks = await run_closed_book_answer(llm=llm, question=q.prompt)
                    corr_est, j_toks = await judge_answer_correctness(
                        judge=judge,
                        question=q.prompt,
                        candidate_answer=ans_text,
                        reference_answer=q.reference_answer,
                    )
                    elapsed_ms = round((asyncio.get_running_loop().time() - t0) * 1000.0, 2)
                    closed_book_correct_by_q[q.id] = corr_est
                    item.answer = ans_text
                    item.abstained = False
                    item.cited_chunk_ids = []
                    item.candidates_trace = []
                    item.retrieval_metrics = {}
                    item.claim_checks = []
                    item.faithfulness_score_estimate = None
                    item.correctness_score_estimate = corr_est
                    item.needs_no_retrieval_flag = corr_est >= 0.75
                    item.provider_meta = {
                        "llm_provider": llm.provider_name,
                        "llm_model": llm.model_name,
                        "judge_provider": judge.provider_name,
                        "judge_model": judge.model_name,
                        "llm_scores_are_estimates": True,
                    }
                    item.latency_ms = {"total": elapsed_ms}
                    item.token_usage = {
                        "input_tokens": cb_toks["input_tokens"] + j_toks["input_tokens"],
                        "output_tokens": cb_toks["output_tokens"] + j_toks["output_tokens"],
                    }
                    item.status = "completed"
                else:
                    rag_res = await execute_rag_pipeline(
                        db,
                        user_id=exp.user_id,
                        question=q.prompt,
                        retrieval_mode=run_cfg.get("retrieval_mode", "hybrid"),
                        reranker_mode=run_cfg.get("reranker_mode", "cohere"),
                        top_n=top_n,
                        top_k=top_k,
                        document_ids=doc_ids,
                        chunk_strategy_filter=run_cfg.get("chunk_strategy_filter"),
                        persist_history=False,
                        settings=settings,
                    )
                    ret_metrics = compute_retrieval_metrics(
                        rag_res.candidates_trace,
                        q.gold_chunk_ids,
                        q.gold_passages,
                        top_k,
                    )
                    kept_chunks = [c for c in rag_res.candidates_trace if c.get("kept")]
                    claims, faith_est, f_toks = await evaluate_claim_faithfulness(
                        judge=judge,
                        question=q.prompt,
                        answer=rag_res.answer,
                        abstained=rag_res.abstained,
                        kept_chunks=kept_chunks,
                    )
                    corr_est, c_toks = await judge_answer_correctness(
                        judge=judge,
                        question=q.prompt,
                        candidate_answer=rag_res.answer,
                        reference_answer=q.reference_answer,
                    )

                    bias_trace = None
                    b_toks = {"input_tokens": 0, "output_tokens": 0}
                    if exp.rq_type == "rq5_judge_bias" or (swap_order and q.reference_answer):
                        bias_trace, b_toks = await evaluate_judge_with_bias_controls(
                            judge=judge,
                            question=q.prompt,
                            answer_a=rag_res.answer,
                            answer_b=q.reference_answer or rag_res.answer,
                            swap_order=swap_order,
                            use_markdown_strip=use_md_strip,
                        )

                    cb_score = closed_book_correct_by_q.get(q.id)
                    item.answer = rag_res.answer
                    item.abstained = rag_res.abstained
                    item.cited_chunk_ids = rag_res.cited_chunk_ids
                    item.candidates_trace = rag_res.candidates_trace
                    item.retrieval_metrics = ret_metrics
                    item.claim_checks = claims
                    item.faithfulness_score_estimate = faith_est
                    item.correctness_score_estimate = corr_est
                    item.needs_no_retrieval_flag = (
                        (cb_score >= 0.75) if cb_score is not None else None
                    )
                    item.judge_bias_trace = bias_trace
                    item.provider_meta = {
                        "llm_provider": rag_res.llm_provider,
                        "llm_model": rag_res.llm_model,
                        "rerank_provider": rag_res.rerank_provider,
                        "rerank_model": rag_res.rerank_model,
                        "judge_provider": judge.provider_name,
                        "judge_model": judge.model_name,
                        "llm_scores_are_estimates": True,
                    }
                    item.latency_ms = rag_res.latency_ms
                    item.token_usage = {
                        "input_tokens": rag_res.token_usage.get("input_tokens", 0)
                        + f_toks["input_tokens"]
                        + c_toks["input_tokens"]
                        + b_toks["input_tokens"],
                        "output_tokens": rag_res.token_usage.get("output_tokens", 0)
                        + f_toks["output_tokens"]
                        + c_toks["output_tokens"]
                        + b_toks["output_tokens"],
                    }
                    item.status = "completed"
            except ProviderError as exc:
                item.status = "failed"
                item.error_message = str(exc)
            except Exception as exc:
                item.status = "failed"
                item.error_message = f"{type(exc).__name__}: {exc}"

            # Checkpoint commit immediately so restarts lose nothing
            done_cnt = int(
                (
                    await db.execute(
                        select(func.count(ExperimentResult.id)).where(
                            ExperimentResult.experiment_id == experiment_id,
                            ExperimentResult.status.in_(["completed", "failed"]),
                        )
                    )
                ).scalar_one()
            )
            exp.completed_items = done_cnt
            await db.commit()

            if pace_delay_s > 0:
                await asyncio.sleep(pace_delay_s)

        # Finalize run metrics & experiment status
        all_results = (
            await db.execute(
                select(ExperimentResult).where(ExperimentResult.experiment_id == experiment_id)
            )
        ).scalars().all()

        by_run: dict[UUID, list[ExperimentResult]] = {r.id: [] for r in runs}
        for res in all_results:
            by_run.setdefault(res.experiment_run_id, []).append(res)

        arm_summaries: dict[str, Any] = {}
        for run in runs:
            run_items = by_run.get(run.id, [])
            metrics = aggregate_run_metrics(run_items, questions_by_id)
            run.metrics_json = metrics
            run.status = (
                "failed"
                if metrics["completed_count"] == 0 and metrics["failed_count"] > 0
                else "completed"
            )
            arm_summaries[run.arm_label] = metrics

        pending_left = sum(1 for r in all_results if r.status == "pending")
        failed_cnt = sum(1 for r in all_results if r.status == "failed")
        completed_cnt = sum(1 for r in all_results if r.status == "completed")
        exp.completed_items = completed_cnt + failed_cnt
        exp.summary_metrics_json = {
            "arms": arm_summaries,
            "llm_scores_are_estimates": True,
        }
        if pending_left == 0:
            exp.status = "failed" if completed_cnt == 0 and failed_cnt > 0 else "completed"
            exp.completed_at = datetime.now(UTC)
        await db.commit()


def schedule_experiment_task(
    experiment_id: UUID,
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings | None = None,
) -> asyncio.Task[None]:
    existing = _ACTIVE_TASKS.get(experiment_id)
    if existing is not None and not existing.done():
        return existing

    cfg = settings or get_settings()
    pace = 0.0 if cfg.environment == "test" else 0.15

    async def _runner() -> None:
        try:
            await process_experiment_job(
                experiment_id, session_factory, cfg, pace_delay_s=pace
            )
        finally:
            _ACTIVE_TASKS.pop(experiment_id, None)

    task = asyncio.create_task(_runner())
    _ACTIVE_TASKS[experiment_id] = task
    return task


async def resume_unfinished_experiments(
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings | None = None,
) -> list[UUID]:
    """Startup hook: resume any experiments interrupted mid-flight across backend restarts."""
    async with session_factory() as db:
        rows = (
            await db.execute(
                select(Experiment.id).where(Experiment.status.in_(["queued", "running"]))
            )
        ).scalars().all()
    for exp_id in rows:
        schedule_experiment_task(exp_id, session_factory, settings)
    return list(rows)
