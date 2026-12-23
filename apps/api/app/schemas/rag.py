from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class RagQueryRequest(BaseModel):
    question: str = Field(min_length=2, max_length=4000)
    document_ids: list[UUID] = Field(default_factory=list)
    retrieval_mode: Literal["bm25", "dense", "hybrid"] = "hybrid"
    chunk_strategy_filter: Literal["fixed", "recursive", "semantic"] | None = None
    top_n: int = Field(default=12, ge=1, le=50)
    top_k: int = Field(default=4, ge=1, le=20)
    reranker_mode: Literal["cohere", "jina", "llm", "none", "mock"] = "cohere"


class CandidateTraceOut(BaseModel):
    chunk_id: str
    document_id: str
    document_title: str
    chunk_index: int
    content: str
    pre_rank: int
    pre_score: float
    bm25_score: float | None = None
    dense_score: float | None = None
    rrf_score: float | None = None
    post_rank: int | None = None
    post_score: float | None = None
    rank_delta: int | None = None
    kept: bool


class RagQueryResponse(BaseModel):
    query_id: UUID | None
    question: str
    retrieval_mode: str
    reranker_mode: str
    top_n: int
    top_k: int
    answer: str
    abstained: bool
    abstention_reason: str | None
    cited_chunk_ids: list[str]
    candidates_trace: list[CandidateTraceOut]
    llm_provider: str
    llm_model: str
    rerank_provider: str | None
    rerank_model: str | None
    latency_ms: dict[str, Any]
    token_usage: dict[str, Any]
    created_at: datetime | None = None


class RagHistoryItemOut(BaseModel):
    id: UUID
    question: str
    retrieval_mode: str
    reranker_mode: str
    top_n: int
    top_k: int
    answer: str
    abstained: bool
    cited_chunk_ids: list[str]
    llm_provider: str
    llm_model: str
    rerank_provider: str | None
    rerank_model: str | None
    latency_ms: dict[str, Any]
    token_usage: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}
