from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.limiter import limiter
from app.db.session import get_db
from app.models.document import Document, DocumentChunk
from app.models.user import User
from app.schemas.documents import (
    DocumentChunkOut,
    DocumentDetailOut,
    DocumentSummaryOut,
    DocumentUpdateRequest,
)
from app.services.extraction.extractor import extract_upload
from app.services.rag.pipeline import chunk_and_embed_document

router = APIRouter(prefix="/documents", tags=["documents"])
settings = get_settings()


def _to_summary(doc: Document, chunk_count: int) -> DocumentSummaryOut:
    return DocumentSummaryOut(
        id=doc.id,
        title=doc.title,
        filename=doc.filename,
        mime_type=doc.mime_type,
        file_size_bytes=doc.file_size_bytes,
        chunk_strategy=doc.chunk_strategy,
        chunk_size=doc.chunk_size,
        chunk_overlap=doc.chunk_overlap,
        embedding_provider=doc.embedding_provider,
        embedding_model=doc.embedding_model,
        embedding_dim=doc.embedding_dim,
        status=doc.status,
        error_message=doc.error_message,
        chunk_count=chunk_count,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


@router.post("", response_model=DocumentSummaryOut, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.rate_limit_query)
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    chunk_strategy: Literal["fixed", "recursive", "semantic"] = Form(default="recursive"),
    chunk_size: int = Form(default=500, ge=100, le=4000),
    chunk_overlap: int = Form(default=80, ge=0, le=1000),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentSummaryOut:
    if chunk_overlap >= chunk_size:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="chunk_overlap must be strictly less than chunk_size.",
        )

    extracted = await extract_upload(file, settings.max_upload_bytes)
    doc_title = (title or Path(extracted.filename).stem).strip()[:300] or extracted.filename

    doc = Document(
        user_id=current_user.id,
        title=doc_title,
        filename=extracted.filename,
        mime_type=extracted.mime_type,
        file_size_bytes=extracted.file_size_bytes,
        sha256=extracted.sha256,
        raw_text=extracted.text,
        chunk_strategy=chunk_strategy,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        status="uploaded",
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    chunk_count = await chunk_and_embed_document(
        db,
        document=doc,
        strategy=chunk_strategy,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        settings=settings,
    )
    await db.refresh(doc)
    return _to_summary(doc, chunk_count)


@router.get("", response_model=list[DocumentSummaryOut])
async def list_documents(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DocumentSummaryOut]:
    stmt = (
        select(Document, func.count(DocumentChunk.id))
        .outerjoin(DocumentChunk, Document.id == DocumentChunk.document_id)
        .where(Document.user_id == current_user.id)
        .group_by(Document.id)
        .order_by(Document.created_at.desc())
    )
    rows = (await db.execute(stmt)).all()
    return [_to_summary(doc, int(cnt)) for doc, cnt in rows]


@router.get("/chunks/search", response_model=list[DocumentChunkOut])
async def search_user_chunks(
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DocumentChunkOut]:
    """Search user's chunks by substring for gold chunk/passage labeling."""
    rows = (
        await db.execute(
            select(DocumentChunk)
            .where(
                DocumentChunk.user_id == current_user.id,
                DocumentChunk.content.ilike(f"%{q.strip()}%"),
            )
            .order_by(DocumentChunk.created_at.desc())
            .limit(limit)
        )
    ).scalars().all()
    return [DocumentChunkOut.model_validate(c) for c in rows]


@router.get("/{doc_id}", response_model=DocumentDetailOut)
async def get_document(
    doc_id: UUID,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    doc = (
        await db.execute(
            select(Document).where(Document.id == doc_id, Document.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    total_chunks = (
        await db.execute(
            select(func.count(DocumentChunk.id)).where(
                DocumentChunk.document_id == doc.id,
                DocumentChunk.user_id == current_user.id,
            )
        )
    ).scalar_one()

    chunk_rows = (
        await db.execute(
            select(DocumentChunk)
            .where(DocumentChunk.document_id == doc.id, DocumentChunk.user_id == current_user.id)
            .order_by(DocumentChunk.chunk_index.asc())
            .offset(offset)
            .limit(limit)
        )
    ).scalars().all()

    return DocumentDetailOut(
        **_to_summary(doc, int(total_chunks)).model_dump(),
        raw_text_preview=doc.raw_text[:2000],
        chunks=[DocumentChunkOut.model_validate(c) for c in chunk_rows],
    )


@router.patch("/{doc_id}", response_model=DocumentSummaryOut)
async def update_document(
    doc_id: UUID,
    payload: DocumentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentSummaryOut:
    doc = (
        await db.execute(
            select(Document).where(Document.id == doc_id, Document.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    if payload.title is not None:
        doc.title = payload.title.strip()

    rechunk = any(
        v is not None for v in (payload.chunk_strategy, payload.chunk_size, payload.chunk_overlap)
    )
    new_strategy = payload.chunk_strategy or doc.chunk_strategy
    new_size = payload.chunk_size or doc.chunk_size
    new_overlap = payload.chunk_overlap if payload.chunk_overlap is not None else doc.chunk_overlap
    if new_overlap >= new_size:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="chunk_overlap must be strictly less than chunk_size.",
        )

    if rechunk:
        cnt = await chunk_and_embed_document(
            db,
            document=doc,
            strategy=new_strategy,  # type: ignore[arg-type]
            chunk_size=new_size,
            chunk_overlap=new_overlap,
            settings=settings,
        )
    else:
        await db.commit()
        cnt = int(
            (
                await db.execute(
                    select(func.count(DocumentChunk.id)).where(DocumentChunk.document_id == doc.id)
                )
            ).scalar_one()
        )

    await db.refresh(doc)
    return _to_summary(doc, cnt)


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    doc_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    doc = (
        await db.execute(
            select(Document).where(Document.id == doc_id, Document.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    await db.delete(doc)
    await db.commit()
