import json
import re
import time
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.models.document import Document, DocumentChunk
from app.models.rag_query import RagQuery
from app.services.chunking.chunker import (
    ChunkDraft,
    ChunkStrategy,
    chunk_fixed,
    chunk_recursive,
    chunk_semantic_from_embeddings,
    split_sentences_for_semantic,
)
from app.services.providers.base import ProviderError
from app.services.providers.embeddings import EmbeddingProvider
from app.services.providers.factory import (
    build_embedding_provider,
    build_llm_provider,
    build_rerank_provider,
)
from app.services.providers.llm import LLMProvider
from app.services.providers.reranker import RerankProvider
from app.services.retrieval.retriever import RetrievalMode, RetrievedCandidate, retrieve_candidates

GROUNDED_SYSTEM_PROMPT = (
    "You are a strict, evidence-grounded research assistant. "
    "You MUST answer ONLY using facts explicitly stated in the provided CONTEXT_CHUNKS. "
    "Do NOT use outside knowledge or extrapolate. "
    "Cite supporting chunk IDs inline as [chunk:<uuid>] and list them in cited_chunk_ids. "
    "If the context does not contain enough evidence to answer the question reliably, "
    "you MUST abstain by setting abstained=true, explaining why in abstention_reason, "
    "and returning cited_chunk_ids=[]. "
    'Return ONLY valid JSON: {"abstained": bool, "abstention_reason": str|null, "answer": str, "cited_chunk_ids": [str]}'
)


async def chunk_and_embed_document(
    db: AsyncSession,
    *,
    document: Document,
    strategy: ChunkStrategy,
    chunk_size: int,
    chunk_overlap: int,
    embedding_provider: EmbeddingProvider | None = None,
    settings: Settings | None = None,
) -> int:
    """Chunk document.raw_text, batch-embed via configured EmbeddingProvider, and store in Postgres."""
    cfg = settings or get_settings()
    emb = embedding_provider or build_embedding_provider(cfg)

    document.status = "processing"
    document.error_message = None
    document.chunk_strategy = strategy
    document.chunk_size = chunk_size
    document.chunk_overlap = chunk_overlap
    document.embedding_provider = emb.provider_name
    document.embedding_model = emb.model_name
    document.embedding_dim = emb.dim
    await db.flush()

    try:
        drafts: list[ChunkDraft]
        if strategy == "fixed":
            drafts = chunk_fixed(document.raw_text, chunk_size, chunk_overlap)
        elif strategy == "recursive":
            drafts = chunk_recursive(document.raw_text, chunk_size, chunk_overlap)
        elif strategy == "semantic":
            sentences = split_sentences_for_semantic(document.raw_text)
            if len(sentences) <= 1:
                drafts = chunk_recursive(document.raw_text, chunk_size, chunk_overlap)
            else:
                sent_vecs = await emb.embed_texts(sentences, task_type="RETRIEVAL_DOCUMENT")
                drafts = chunk_semantic_from_embeddings(
                    document.raw_text, sentences, sent_vecs, chunk_size, chunk_overlap
                )
        else:
            raise ValueError(f"Unsupported chunk strategy: {strategy}")

        if not drafts:
            raise ValueError("Chunking produced zero chunks.")

        vectors = await emb.embed_texts(
            [d.content for d in drafts],
            task_type="RETRIEVAL_DOCUMENT",
        )

        # Replace any existing chunks atomically
        await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document.id))

        for draft, vec in zip(drafts, vectors, strict=True):
            chunk = DocumentChunk(
                user_id=document.user_id,
                document_id=document.id,
                chunk_index=draft.chunk_index,
                content=draft.content,
                token_count=draft.token_count,
                char_start=draft.char_start,
                char_end=draft.char_end,
                metadata_json={"strategy": strategy},
                tsv=func.to_tsvector("english", draft.content),
                embedding=vec,
            )
            db.add(chunk)

        document.status = "ready"
        await db.commit()
        return len(drafts)
    except Exception as exc:
        document.status = "failed"
        document.error_message = str(exc)
        await db.commit()
        raise


@dataclass
class RagExecutionResult:
    query_id: UUID | None
    question: str
    retrieval_mode: str
    reranker_mode: str
    top_n: int
    top_k: int
    answer: str
    abstained: bool
    abstention_reason: str | None
    cited_chunk_ids: list[str]
    candidates_trace: list[dict[str, Any]]
    llm_provider: str
    llm_model: str
    rerank_provider: str | None
    rerank_model: str | None
    latency_ms: dict[str, float]
    token_usage: dict[str, int]


def _extract_json_dict(raw_text: str) -> dict[str, Any]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.S).strip()
    return dict(json.loads(cleaned))


async def execute_rag_pipeline(
    db: AsyncSession,
    *,
    user_id: UUID,
    question: str,
    retrieval_mode: RetrievalMode,
    reranker_mode: str,
    top_n: int = 12,
    top_k: int = 4,
    document_ids: Sequence[UUID] | None = None,
    chunk_strategy_filter: str | None = None,
    persist_history: bool = True,
    embedding_provider: EmbeddingProvider | None = None,
    rerank_provider: RerankProvider | None = None,
    llm_provider: LLMProvider | None = None,
    settings: Settings | None = None,
) -> RagExecutionResult:
    cfg = settings or get_settings()
    t_start = time.perf_counter()

    # Build real providers upfront so missing keys fail loudly before partial work
    llm = llm_provider or build_llm_provider(cfg)
    reranker = rerank_provider or build_rerank_provider(reranker_mode, cfg)
    emb = (
        embedding_provider
        if embedding_provider is not None
        else (build_embedding_provider(cfg) if retrieval_mode in ("dense", "hybrid") else None)
    )

    t_ret_start = time.perf_counter()
    query_vec: list[float] | None = None
    if retrieval_mode in ("dense", "hybrid"):
        assert emb is not None
        query_vec = (await emb.embed_texts([question], task_type="RETRIEVAL_QUERY"))[0]

    candidates: list[RetrievedCandidate] = await retrieve_candidates(
        db,
        user_id=user_id,
        query=question,
        query_embedding=query_vec,
        mode=retrieval_mode,
        top_n=top_n,
        document_ids=document_ids,
        chunk_strategy_filter=chunk_strategy_filter,
    )
    t_ret_ms = round((time.perf_counter() - t_ret_start) * 1000.0, 2)

    # Abstain cleanly if zero chunks retrieved
    if not candidates:
        total_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
        reason = "No matching document chunks were retrieved for this query."
        answer = "Insufficient evidence: no relevant chunks found in the selected documents."
        query_id: UUID | None = None
        if persist_history:
            rec = RagQuery(
                user_id=user_id,
                document_ids=[str(d) for d in (document_ids or [])],
                question=question,
                retrieval_mode=retrieval_mode,
                chunk_strategy_filter=chunk_strategy_filter,
                top_n=top_n,
                top_k=top_k,
                reranker_mode=reranker_mode,
                answer=answer,
                abstained=True,
                abstention_reason=reason,
                cited_chunk_ids=[],
                llm_provider=llm.provider_name,
                llm_model=llm.model_name,
                rerank_provider=reranker.provider_name,
                rerank_model=reranker.model_name,
                latency_ms={"retrieval": t_ret_ms, "rerank": 0.0, "generation": 0.0, "total": total_ms},
                token_usage={"input_tokens": 0, "output_tokens": 0},
                candidates_trace=[],
            )
            db.add(rec)
            await db.commit()
            await db.refresh(rec)
            query_id = rec.id
        return RagExecutionResult(
            query_id=query_id,
            question=question,
            retrieval_mode=retrieval_mode,
            reranker_mode=reranker_mode,
            top_n=top_n,
            top_k=top_k,
            answer=answer,
            abstained=True,
            abstention_reason=reason,
            cited_chunk_ids=[],
            candidates_trace=[],
            llm_provider=llm.provider_name,
            llm_model=llm.model_name,
            rerank_provider=reranker.provider_name,
            rerank_model=reranker.model_name,
            latency_ms={"retrieval": t_ret_ms, "rerank": 0.0, "generation": 0.0, "total": total_ms},
            token_usage={"input_tokens": 0, "output_tokens": 0},
        )

    # Rerank top_n -> keep top_k
    t_rerank_start = time.perf_counter()
    rerank_res = await reranker.rerank(
        question, [c.content for c in candidates], top_k=top_k
    )
    t_rerank_ms = round((time.perf_counter() - t_rerank_start) * 1000.0, 2)

    post_map: dict[int, tuple[int, float]] = {}
    for post_rank, item in enumerate(rerank_res.items, start=1):
        post_map[item.index] = (post_rank, round(item.score, 6))

    trace: list[dict[str, Any]] = []
    kept_candidates: list[RetrievedCandidate] = []
    for idx, cand in enumerate(candidates):
        post_info = post_map.get(idx)
        kept = post_info is not None
        post_rank = post_info[0] if post_info else None
        post_score = post_info[1] if post_info else None
        rank_delta = (cand.pre_rank - post_rank) if post_rank is not None else None
        trace.append(
            {
                "chunk_id": str(cand.chunk_id),
                "document_id": str(cand.document_id),
                "document_title": cand.document_title,
                "chunk_index": cand.chunk_index,
                "content": cand.content,
                "pre_rank": cand.pre_rank,
                "pre_score": cand.pre_score,
                "bm25_score": cand.bm25_score,
                "dense_score": cand.dense_score,
                "rrf_score": cand.rrf_score,
                "post_rank": post_rank,
                "post_score": post_score,
                "rank_delta": rank_delta,
                "kept": kept,
            }
        )

    # Sort kept candidates by post_rank for generation context
    kept_trace = sorted(
        [row for row in trace if row["kept"]],
        key=lambda r: int(r["post_rank"]),
    )
    kept_id_set = {row["chunk_id"] for row in kept_trace}
    _ = kept_candidates  # kept_trace drives generation

    context_block = "\n\n".join(
        f"[chunk:{row['chunk_id']}] (doc: {row['document_title']} #{row['chunk_index']})\n{row['content']}"
        for row in kept_trace
    )
    gen_prompt = f"CONTEXT_CHUNKS:\n{context_block}\n\nQUESTION: {question}"

    t_gen_start = time.perf_counter()
    llm_res = await llm.generate(
        gen_prompt,
        system_instruction=GROUNDED_SYSTEM_PROMPT,
        temperature=0.0,
        json_mode=True,
    )
    t_gen_ms = round((time.perf_counter() - t_gen_start) * 1000.0, 2)

    try:
        parsed = _extract_json_dict(llm_res.text)
    except Exception as exc:
        raise ProviderError(
            llm.provider_name,
            llm.model_name,
            f"Answer generator returned invalid JSON: {exc}",
        ) from exc

    abstained = bool(parsed.get("abstained", False))
    abstention_reason = parsed.get("abstention_reason")
    answer_text = str(parsed.get("answer", "")).strip()
    raw_cites = [str(cid).strip() for cid in (parsed.get("cited_chunk_ids") or [])]
    valid_cites = [cid for cid in dict.fromkeys(raw_cites) if cid in kept_id_set]

    # Also capture inline [chunk:uuid] citations if LLM omitted them from the array
    inline_cites = re.findall(r"\[chunk:([0-9a-fA-F-]+)\]", answer_text)
    for cid in inline_cites:
        if cid in kept_id_set and cid not in valid_cites:
            valid_cites.append(cid)

    if not abstained and not valid_cites:
        abstained = True
        abstention_reason = (
            abstention_reason
            or "Generated response lacked valid citations to retrieved context chunks."
        )
        answer_text = (
            "Insufficient verifiable evidence: answer abstained because no valid retrieved chunk "
            "citations supported the response."
        )

    total_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
    latency = {
        "retrieval": t_ret_ms,
        "rerank": t_rerank_ms,
        "generation": t_gen_ms,
        "total": total_ms,
    }
    tokens = {
        "input_tokens": llm_res.input_tokens + rerank_res.input_tokens,
        "output_tokens": llm_res.output_tokens + rerank_res.output_tokens,
    }

    # Sort full trace: kept items by post_rank first, dropped items by pre_rank
    trace.sort(
        key=lambda r: (
            0 if r["kept"] else 1,
            r["post_rank"] if r["post_rank"] is not None else 999999,
            r["pre_rank"],
        )
    )

    saved_id: UUID | None = None
    if persist_history:
        rec = RagQuery(
            user_id=user_id,
            document_ids=[str(d) for d in (document_ids or [])],
            question=question,
            retrieval_mode=retrieval_mode,
            chunk_strategy_filter=chunk_strategy_filter,
            top_n=top_n,
            top_k=top_k,
            reranker_mode=reranker_mode,
            answer=answer_text,
            abstained=abstained,
            abstention_reason=abstention_reason,
            cited_chunk_ids=valid_cites,
            llm_provider=llm.provider_name,
            llm_model=llm.model_name,
            rerank_provider=reranker.provider_name,
            rerank_model=reranker.model_name,
            latency_ms=latency,
            token_usage=tokens,
            candidates_trace=trace,
        )
        db.add(rec)
        await db.commit()
        await db.refresh(rec)
        saved_id = rec.id

    return RagExecutionResult(
        query_id=saved_id,
        question=question,
        retrieval_mode=retrieval_mode,
        reranker_mode=reranker_mode,
        top_n=top_n,
        top_k=top_k,
        answer=answer_text,
        abstained=abstained,
        abstention_reason=abstention_reason,
        cited_chunk_ids=valid_cites,
        candidates_trace=trace,
        llm_provider=llm.provider_name,
        llm_model=llm.model_name,
        rerank_provider=reranker.provider_name,
        rerank_model=reranker.model_name,
        latency_ms=latency,
        token_usage=tokens,
    )
