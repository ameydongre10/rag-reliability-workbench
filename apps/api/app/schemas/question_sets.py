from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class GoldPassageIn(BaseModel):
    document_id: UUID | None = None
    text_snippet: str = Field(min_length=1, max_length=2000)
    notes: str = Field(default="", max_length=500)


class QuestionCreateRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=4000)
    reference_answer: str | None = Field(default=None, max_length=8000)
    unanswerable: bool = False
    gold_chunk_ids: list[UUID] = Field(default_factory=list)
    gold_passages: list[GoldPassageIn] = Field(default_factory=list)
    human_faithfulness_label: Literal["faithful", "unfaithful", "partial"] | None = None
    human_citation_label: Literal["valid", "invalid", "missing"] | None = None
    human_notes: str | None = Field(default=None, max_length=2000)


class QuestionUpdateRequest(BaseModel):
    prompt: str | None = Field(default=None, min_length=2, max_length=4000)
    reference_answer: str | None = Field(default=None, max_length=8000)
    unanswerable: bool | None = None
    gold_chunk_ids: list[UUID] | None = None
    gold_passages: list[GoldPassageIn] | None = None
    human_faithfulness_label: Literal["faithful", "unfaithful", "partial"] | None = None
    human_citation_label: Literal["valid", "invalid", "missing"] | None = None
    human_notes: str | None = Field(default=None, max_length=2000)


class QuestionOut(BaseModel):
    id: UUID
    question_set_id: UUID
    prompt: str
    reference_answer: str | None
    unanswerable: bool
    gold_chunk_ids: list[str]
    gold_passages: list[dict[str, Any]]
    human_faithfulness_label: str | None
    human_citation_label: str | None
    human_notes: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class QuestionSetCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=4000)


class QuestionSetUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = Field(default=None, max_length=4000)


class QuestionSetSummaryOut(BaseModel):
    id: UUID
    name: str
    description: str
    question_count: int = 0
    created_at: datetime
    updated_at: datetime


class QuestionSetDetailOut(QuestionSetSummaryOut):
    questions: list[QuestionOut]
