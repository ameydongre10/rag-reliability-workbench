from typing import Any
from uuid import UUID

from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class ResearchStudy(Base, UUIDTimestampMixin):
    __tablename__ = "research_studies"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(400), nullable=False)
    authors: Mapped[str] = mapped_column(Text, nullable=False, default="")
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    venue: Mapped[str | None] = mapped_column(String(240), nullable=True)
    doi_or_url: Mapped[str | None] = mapped_column(String(400), nullable=True)
    abstract: Mapped[str | None] = mapped_column(Text, nullable=True)
    screening_stage: Mapped[str] = mapped_column(String(32), nullable=False, default="identified")
    exclusion_reason: Mapped[str | None] = mapped_column(String(240), nullable=True)
    screening_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    extraction_json: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
