from typing import Any
from uuid import UUID

from sqlalchemy import Boolean, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UUIDTimestampMixin


class QuestionSet(Base, UUIDTimestampMixin):
    __tablename__ = "question_sets"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")

    questions: Mapped[list["Question"]] = relationship(
        back_populates="question_set", cascade="all, delete-orphan"
    )


class Question(Base, UUIDTimestampMixin):
    __tablename__ = "questions"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    question_set_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("question_sets.id", ondelete="CASCADE"), index=True, nullable=False
    )
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    reference_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    unanswerable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    gold_chunk_ids: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    gold_passages: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, nullable=False)
    human_faithfulness_label: Mapped[str | None] = mapped_column(String(32), nullable=True)
    human_citation_label: Mapped[str | None] = mapped_column(String(32), nullable=True)
    human_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    question_set: Mapped["QuestionSet"] = relationship(back_populates="questions")
