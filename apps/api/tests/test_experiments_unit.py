from uuid import uuid4

import pytest

from app.schemas.experiments import ExperimentCreateRequest
from app.services.experiments.evaluators import (
    evaluate_claim_faithfulness,
    evaluate_judge_with_bias_controls,
    score_to_faithfulness_bucket,
)
from app.services.experiments.metrics import (
    compute_retrieval_metrics,
    sanitize_csv_cell,
    strip_markdown,
)
from app.services.experiments.runner import build_arms_for_request
from app.services.providers.llm import MockLLMProvider


def test_retrieval_metrics_recall_mrr_ndcg() -> None:
    trace = [
        {"chunk_id": "c1", "content": "unrelated", "pre_rank": 1, "post_rank": 2, "kept": True},
        {"chunk_id": "c2", "content": "gold text", "pre_rank": 2, "post_rank": 1, "kept": True},
        {"chunk_id": "c3", "content": "dropped", "pre_rank": 3, "post_rank": None, "kept": False},
    ]
    m = compute_retrieval_metrics(trace, gold_chunk_ids=["c2"], gold_passages=[], k=2)
    assert m["recall_at_k"] == 1.0
    assert m["mrr"] == 1.0  # promoted to rank 1 after rerank
    assert m["pre_rerank_mrr"] == 0.5  # was rank 2 before rerank
    assert m["ndcg_at_k"] == 1.0


def test_strip_markdown_and_csv_sanitization() -> None:
    md = "# Title\n\n- **Bold** item with `code` and [link](https://example.com)."
    clean = strip_markdown(md)
    assert "#" not in clean
    assert "**" not in clean
    assert "`" not in clean
    assert "link" in clean
    assert "https://example.com" not in clean

    assert sanitize_csv_cell("=cmd|' /C calc'!A0") == "'=cmd|' /C calc'!A0"
    assert sanitize_csv_cell("+1+2") == "'+1+2"
    assert sanitize_csv_cell("normal text") == "normal text"


def test_rq1_to_rq5_arm_generation() -> None:
    qset_id = uuid4()
    rq1 = ExperimentCreateRequest(
        name="RQ1", question_set_id=qset_id, rq_type="rq1_chunking_rerank", reranker_mode="cohere"
    )
    assert len(build_arms_for_request(rq1)) == 6  # 3 chunkers x 2 rerank off/on

    rq2 = ExperimentCreateRequest(
        name="RQ2", question_set_id=qset_id, rq_type="rq2_retrieval_modes", reranker_mode="cohere"
    )
    arms_rq2 = build_arms_for_request(rq2)
    assert len(arms_rq2) == 6  # bm25/dense/hybrid x none/cohere

    rq4 = ExperimentCreateRequest(
        name="RQ4", question_set_id=qset_id, rq_type="rq4_closed_book_vs_rag", reranker_mode="cohere"
    )
    modes = [a["mode"] for a in build_arms_for_request(rq4)]
    assert modes == ["closed_book", "rag"]


@pytest.mark.asyncio
async def test_rq3_faithfulness_and_rq5_bias_evaluators() -> None:
    judge = MockLLMProvider(model="mock-judge")
    claims, score, toks = await evaluate_claim_faithfulness(
        judge=judge,
        question="What does Render limit?",
        answer="Render free tier limits RAM to 512 MB [chunk:c1].",
        abstained=False,
        kept_chunks=[{"chunk_id": "c1", "content": "Render free tier provides 512 MB RAM."}],
    )
    assert len(claims) == 1
    assert score >= 0.8
    assert score_to_faithfulness_bucket(score) == "faithful"
    assert toks["input_tokens"] > 0

    bias, b_toks = await evaluate_judge_with_bias_controls(
        judge=judge,
        question="Compare answers",
        answer_a="**512 MB RAM** on Render",
        answer_b="512 MB RAM on Render",
        swap_order=True,
        use_markdown_strip=True,
    )
    assert bias["estimate"] is True
    assert "position_consistent" in bias
    assert "md_agreement" in bias
    assert b_toks["input_tokens"] > 0
