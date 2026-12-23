from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class DocumentChunkOut(BaseModel):
    id: UUID
    chunk_index: int
    content: str
    token_count: int
    char_start: int
    char_end: int
    metadata_json: dict[str, Any]

    model_config = {"from_attributes": True}


class DocumentSummaryOut(BaseModel):
    id: UUID
    title: str
    filename: str
    mime_type: str
    file_size_bytes: int
    chunk_strategy: str
    chunk_size: int
    chunk_overlap: int
    embedding_provider: str
    embedding_model: str
    embedding_dim: int
    status: str
    error_message: str | None
    chunk_count: int = 0
    created_at: datetime
    updated_at: datetime


class DocumentDetailOut(DocumentSummaryOut):
    raw_text_preview: str
    chunks: list[DocumentChunkOut]


class DocumentUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    chunk_strategy: Literal["fixed", "recursive", "semantic"] | None = None
    chunk_size: int | None = Field(default=None, ge=100, le=4000)
    chunk_overlap: int | None = Field(default=None, ge=0, le=1000)
