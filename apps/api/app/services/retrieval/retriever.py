from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document, DocumentChunk
from app.services.retrieval.bm25 import BM25Scorer

RetrievalMode = Literal["bm25", "dense", "hybrid"]


@dataclass
class RetrievedCandidate:
    chunk_id: UUID
    document_id: UUID
    document_title: str
    chunk_index: int
    content: str
    pre_rank: int
    pre_score: float
    bm25_score: float | None = None
    dense_score: float | None = None
    rrf_score: float | None = None


async def retrieve_candidates(
    db: AsyncSession,
    *,
    user_id: UUID,
    query: str,
    query_embedding: Sequence[float] | None,
    mode: RetrievalMode,
    top_n: int,
    document_ids: Sequence[UUID] | None = None,
    chunk_strategy_filter: str | None = None,
) -> list[RetrievedCandidate]:
    """Retrieve top_n candidate chunks for the given user using BM25, pgvector dense, or RRF hybrid."""
    base_filters = [
        DocumentChunk.user_id == user_id,
        Document.user_id == user_id,
        Document.status == "ready",
    ]
    if document_ids:
        base_filters.append(DocumentChunk.document_id.in_(list(document_ids)))
    if chunk_strategy_filter:
        base_filters.append(Document.chunk_strategy == chunk_strategy_filter)

    # Fetch chunk metadata for BM25 or mapping
    bm25_map: dict[UUID, tuple[float, int, DocumentChunk, str]] = {}
    dense_map: dict[UUID, tuple[float, int, DocumentChunk, str]] = {}

    if mode in ("bm25", "hybrid"):
        stmt = (
            select(DocumentChunk, Document.title)
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(*base_filters)
            .order_by(DocumentChunk.document_id, DocumentChunk.chunk_index)
        )
        rows = (await db.execute(stmt)).all()
        if rows:
            scorer = BM25Scorer([row[0].content for row in rows])
            scores = scorer.score_all(query)
            scored_rows = sorted(
                zip(rows, scores, strict=True),
                key=lambda item: item[1],
                reverse=True,
            )
            pool_limit = top_n if mode == "bm25" else max(top_n * 3, 30)
            for rank, ((chunk, doc_title), score) in enumerate(scored_rows[:pool_limit], start=1):
                if mode == "bm25" and score <= 0.0:
                    continue
                bm25_map[chunk.id] = (float(score), rank, chunk, doc_title)

    if mode in ("dense", "hybrid"):
        if query_embedding is None:
            raise ValueError("query_embedding is required for dense and hybrid retrieval.")
        dist_expr = DocumentChunk.embedding.cosine_distance(list(query_embedding))
        pool_limit = top_n if mode == "dense" else max(top_n * 3, 30)
        stmt = (
            select(DocumentChunk, Document.title, (1.0 - dist_expr).label("similarity"))
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(*base_filters, DocumentChunk.embedding.is_not(None))
            .order_by(dist_expr.asc())
            .limit(pool_limit)
        )
        rows = (await db.execute(stmt)).all()
        for rank, (chunk, doc_title, similarity) in enumerate(rows, start=1):
            dense_map[chunk.id] = (float(similarity or 0.0), rank, chunk, doc_title)

    if mode == "bm25":
        ordered = sorted(bm25_map.values(), key=lambda x: x[1])
        return [
            RetrievedCandidate(
                chunk_id=chunk.id,
                document_id=chunk.document_id,
                document_title=doc_title,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                pre_rank=rank,
                pre_score=round(score, 6),
                bm25_score=round(score, 6),
            )
            for score, rank, chunk, doc_title in ordered[:top_n]
        ]

    if mode == "dense":
        ordered = sorted(dense_map.values(), key=lambda x: x[1])
        return [
            RetrievedCandidate(
                chunk_id=chunk.id,
                document_id=chunk.document_id,
                document_title=doc_title,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                pre_rank=rank,
                pre_score=round(score, 6),
                dense_score=round(score, 6),
            )
            for score, rank, chunk, doc_title in ordered[:top_n]
        ]

    # Hybrid: Reciprocal Rank Fusion (k=60)
    rrf_k = 60.0
    all_ids = set(bm25_map.keys()) | set(dense_map.keys())
    fused: list[tuple[float, UUID]] = []
    for cid in all_ids:
        score = 0.0
        if cid in bm25_map and bm25_map[cid][0] > 0.0:
            score += 1.0 / (rrf_k + bm25_map[cid][1])
        if cid in dense_map:
            score += 1.0 / (rrf_k + dense_map[cid][1])
        fused.append((score, cid))

    fused.sort(key=lambda item: item[0], reverse=True)
    candidates: list[RetrievedCandidate] = []
    for pre_rank, (rrf_score, cid) in enumerate(fused[:top_n], start=1):
        bm = bm25_map.get(cid)
        dn = dense_map.get(cid)
        chunk = bm[2] if bm else dn[2]  # type: ignore[index]
        doc_title = bm[3] if bm else dn[3]  # type: ignore[index]
        candidates.append(
            RetrievedCandidate(
                chunk_id=cid,
                document_id=chunk.document_id,
                document_title=doc_title,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                pre_rank=pre_rank,
                pre_score=round(rrf_score, 6),
                bm25_score=round(bm[0], 6) if bm else None,
                dense_score=round(dn[0], 6) if dn else None,
                rrf_score=round(rrf_score, 6),
            )
        )
    return candidates
