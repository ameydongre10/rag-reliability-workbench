from typing import Any
from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class RagQuery(Base, UUIDTimestampMixin):
    __tablename__ = "rag_queries"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    document_ids: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    retrieval_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    chunk_strategy_filter: Mapped[str | None] = mapped_column(String(32), nullable=True)
    top_n: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    top_k: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    reranker_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="cohere")
    answer: Mapped[str] = mapped_column(Text, nullable=False, default="")
    abstained: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    abstention_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    cited_chunk_ids: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    llm_provider: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    llm_model: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    rerank_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    rerank_model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    latency_ms: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    token_usage: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    candidates_trace: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
