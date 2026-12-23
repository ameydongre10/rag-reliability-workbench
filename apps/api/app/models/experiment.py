from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UUIDTimestampMixin


class Experiment(Base, UUIDTimestampMixin):
    __tablename__ = "experiments"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    question_set_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("question_sets.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(240), nullable=False)
    rq_type: Mapped[str] = mapped_column(String(64), nullable=False)
    config_json: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    total_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary_metrics_json: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    runs: Mapped[list["ExperimentRun"]] = relationship(
        back_populates="experiment", cascade="all, delete-orphan"
    )


class ExperimentRun(Base, UUIDTimestampMixin):
    __tablename__ = "experiment_runs"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    experiment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("experiments.id", ondelete="CASCADE"), index=True, nullable=False
    )
    arm_label: Mapped[str] = mapped_column(String(160), nullable=False)
    config_json: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    metrics_json: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")

    experiment: Mapped["Experiment"] = relationship(back_populates="runs")
    results: Mapped[list["ExperimentResult"]] = relationship(
        back_populates="run", cascade="all, delete-orphan"
    )


class ExperimentResult(Base, UUIDTimestampMixin):
    __tablename__ = "experiment_results"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    experiment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("experiments.id", ondelete="CASCADE"), index=True, nullable=False
    )
    experiment_run_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("experiment_runs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    question_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("questions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    mode: Mapped[str] = mapped_column(String(32), nullable=False, default="rag")
    answer: Mapped[str] = mapped_column(Text, nullable=False, default="")
    abstained: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    cited_chunk_ids: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    candidates_trace: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, nullable=False)
    retrieval_metrics: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    claim_checks: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, nullable=False)
    faithfulness_score_estimate: Mapped[float | None] = mapped_column(Float, nullable=True)
    correctness_score_estimate: Mapped[float | None] = mapped_column(Float, nullable=True)
    needs_no_retrieval_flag: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    judge_bias_trace: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    provider_meta: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    latency_ms: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    token_usage: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    run: Mapped["ExperimentRun"] = relationship(back_populates="results")
