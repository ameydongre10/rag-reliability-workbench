from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

ScreeningStage = Literal[
    "identified",
    "title_abstract",
    "full_text",
    "included",
    "excluded",
]


class StudyExtractionData(BaseModel):
    study_design: str = ""
    corpus_dataset: str = ""
    chunking_methods: str = ""
    retrieval_methods: str = ""
    reranking_methods: str = ""
    evaluation_metrics: str = ""
    main_findings: str = ""
    limitations: str = ""
    quality_notes: str = ""


class StudyCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=400)
    authors: str = Field(default="", max_length=2000)
    year: int | None = Field(default=None, ge=1950, le=2100)
    venue: str | None = Field(default=None, max_length=240)
    doi_or_url: str | None = Field(default=None, max_length=400)
    abstract: str | None = Field(default=None, max_length=10000)
    screening_stage: ScreeningStage = "identified"
    exclusion_reason: str | None = Field(default=None, max_length=240)
    screening_notes: str | None = Field(default=None, max_length=4000)
    extraction_json: StudyExtractionData = Field(default_factory=StudyExtractionData)


class StudyUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=400)
    authors: str | None = Field(default=None, max_length=2000)
    year: int | None = Field(default=None, ge=1950, le=2100)
    venue: str | None = Field(default=None, max_length=240)
    doi_or_url: str | None = Field(default=None, max_length=400)
    abstract: str | None = Field(default=None, max_length=10000)
    screening_stage: ScreeningStage | None = None
    exclusion_reason: str | None = Field(default=None, max_length=240)
    screening_notes: str | None = Field(default=None, max_length=4000)
    extraction_json: StudyExtractionData | None = None


class StudyOut(BaseModel):
    id: UUID
    title: str
    authors: str
    year: int | None
    venue: str | None
    doi_or_url: str | None
    abstract: str | None
    screening_stage: str
    exclusion_reason: str | None
    screening_notes: str | None
    extraction_json: dict[str, str]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
