from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

RQType = Literal[
    "rq1_chunking_rerank",
    "rq2_retrieval_modes",
    "rq3_faithfulness_human",
    "rq4_closed_book_vs_rag",
    "rq5_judge_bias",
    "custom",
]


class ExperimentArmSpec(BaseModel):
    arm_label: str | None = None
    retrieval_mode: Literal["bm25", "dense", "hybrid"] = "hybrid"
    reranker_mode: Literal["cohere", "jina", "llm", "none", "mock"] = "cohere"
    chunk_strategy_filter: Literal["fixed", "recursive", "semantic"] | None = None
    mode: Literal["rag", "closed_book"] = "rag"


class ExperimentCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=240)
    question_set_id: UUID
    rq_type: RQType
    document_ids: list[UUID] = Field(default_factory=list)
    top_n: int = Field(default=12, ge=1, le=50)
    top_k: int = Field(default=4, ge=1, le=20)
    reranker_mode: Literal["cohere", "jina", "llm", "none", "mock"] = "cohere"
    retrieval_modes: list[Literal["bm25", "dense", "hybrid"]] = Field(
        default_factory=lambda: ["bm25", "dense", "hybrid"]
    )
    chunk_strategies: list[Literal["fixed", "recursive", "semantic"]] = Field(
        default_factory=lambda: ["fixed", "recursive", "semantic"]
    )
    include_rerank_off_on: bool = True
    swap_order: bool = True
    strip_markdown: bool = True
    arms: list[ExperimentArmSpec] = Field(default_factory=list)
    run_immediately: bool = True


class ExperimentUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=240)
    status: Literal["paused", "queued"] | None = None


class ExperimentResultOut(BaseModel):
    id: UUID
    experiment_run_id: UUID
    question_id: UUID
    status: str
    mode: str
    answer: str
    abstained: bool
    cited_chunk_ids: list[str]
    candidates_trace: list[dict[str, Any]]
    retrieval_metrics: dict[str, Any]
    claim_checks: list[dict[str, Any]]
    faithfulness_score_estimate: float | None
    correctness_score_estimate: float | None
    needs_no_retrieval_flag: bool | None
    judge_bias_trace: dict[str, Any] | None
    provider_meta: dict[str, Any]
    latency_ms: dict[str, Any]
    token_usage: dict[str, Any]
    error_message: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ExperimentRunOut(BaseModel):
    id: UUID
    arm_label: str
    config_json: dict[str, Any]
    metrics_json: dict[str, Any]
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ExperimentSummaryOut(BaseModel):
    id: UUID
    question_set_id: UUID
    name: str
    rq_type: str
    config_json: dict[str, Any]
    status: str
    total_items: int
    completed_items: int
    error_message: str | None
    summary_metrics_json: dict[str, Any]
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ExperimentDetailOut(ExperimentSummaryOut):
    runs: list[ExperimentRunOut]
    results: list[ExperimentResultOut]
