from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.limiter import limiter
from app.db.session import get_db
from app.models.rag_query import RagQuery
from app.models.user import User
from app.schemas.rag import (
    CandidateTraceOut,
    RagHistoryItemOut,
    RagQueryRequest,
    RagQueryResponse,
)
from app.services.rag.pipeline import execute_rag_pipeline

router = APIRouter(prefix="/rag", tags=["rag"])
settings = get_settings()


@router.post("/query", response_model=RagQueryResponse)
@limiter.limit(settings.rate_limit_query)
async def query_rag(
    request: Request,
    payload: RagQueryRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RagQueryResponse:
    if payload.top_k > payload.top_n:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="top_k must be less than or equal to top_n.",
        )

    res = await execute_rag_pipeline(
        db,
        user_id=current_user.id,
        question=payload.question,
        retrieval_mode=payload.retrieval_mode,
        reranker_mode=payload.reranker_mode,
        top_n=payload.top_n,
        top_k=payload.top_k,
        document_ids=payload.document_ids or None,
        chunk_strategy_filter=payload.chunk_strategy_filter,
        persist_history=True,
        settings=settings,
    )
    return RagQueryResponse(
        query_id=res.query_id,
        question=res.question,
        retrieval_mode=res.retrieval_mode,
        reranker_mode=res.reranker_mode,
        top_n=res.top_n,
        top_k=res.top_k,
        answer=res.answer,
        abstained=res.abstained,
        abstention_reason=res.abstention_reason,
        cited_chunk_ids=res.cited_chunk_ids,
        candidates_trace=[CandidateTraceOut(**c) for c in res.candidates_trace],
        llm_provider=res.llm_provider,
        llm_model=res.llm_model,
        rerank_provider=res.rerank_provider,
        rerank_model=res.rerank_model,
        latency_ms=res.latency_ms,
        token_usage=res.token_usage,
    )


@router.get("/history", response_model=list[RagHistoryItemOut])
async def list_history(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[RagHistoryItemOut]:
    rows = (
        await db.execute(
            select(RagQuery)
            .where(RagQuery.user_id == current_user.id)
            .order_by(RagQuery.created_at.desc())
            .limit(100)
        )
    ).scalars().all()
    return [RagHistoryItemOut.model_validate(r) for r in rows]


@router.get("/history/{query_id}", response_model=RagQueryResponse)
async def get_history_item(
    query_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RagQueryResponse:
    row = (
        await db.execute(
            select(RagQuery).where(RagQuery.id == query_id, RagQuery.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Query record not found.")

    return RagQueryResponse(
        query_id=row.id,
        question=row.question,
        retrieval_mode=row.retrieval_mode,
        reranker_mode=row.reranker_mode,
        top_n=row.top_n,
        top_k=row.top_k,
        answer=row.answer,
        abstained=row.abstained,
        abstention_reason=row.abstention_reason,
        cited_chunk_ids=row.cited_chunk_ids,
        candidates_trace=[CandidateTraceOut(**c) for c in row.candidates_trace],
        llm_provider=row.llm_provider,
        llm_model=row.llm_model,
        rerank_provider=row.rerank_provider,
        rerank_model=row.rerank_model,
        latency_ms=row.latency_ms,
        token_usage=row.token_usage,
        created_at=row.created_at,
    )
