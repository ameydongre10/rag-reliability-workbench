import io

import pytest
from fastapi import HTTPException, UploadFile
from starlette.datastructures import Headers

from app.core.config import Settings
from app.services.chunking.chunker import (
    chunk_fixed,
    chunk_recursive,
    chunk_semantic_from_embeddings,
    split_sentences_for_semantic,
)
from app.services.extraction.extractor import extract_upload
from app.services.providers.base import ProviderError
from app.services.providers.embeddings import MockEmbeddingProvider
from app.services.providers.factory import (
    build_embedding_provider,
    build_llm_provider,
    build_rerank_provider,
)
from app.services.providers.llm import MockLLMProvider
from app.services.providers.reranker import MockRerankProvider, NoneRerankProvider
from app.services.retrieval.bm25 import BM25Scorer


@pytest.mark.asyncio
async def test_extract_upload_validates_and_extracts_md_and_txt() -> None:
    md_bytes = b"# Heading\n\nParagraph one.\n\n\nParagraph two."
    upload = UploadFile(
        file=io.BytesIO(md_bytes),
        filename="notes.md",
        headers=Headers({"content-type": "text/markdown"}),
    )
    doc = await extract_upload(upload, max_bytes=1024 * 1024)
    assert doc.filename == "notes.md"
    assert doc.file_size_bytes == len(md_bytes)
    assert "Heading" in doc.text
    assert "\n\n\n" not in doc.text

    # Reject unsupported extension
    bad_ext = UploadFile(
        file=io.BytesIO(b"hello"),
        filename="script.exe",
        headers=Headers({"content-type": "application/octet-stream"}),
    )
    with pytest.raises(HTTPException) as exc_info:
        await extract_upload(bad_ext, max_bytes=1024)
    assert exc_info.value.status_code == 400

    # Reject spoofed PDF header
    bad_pdf = UploadFile(
        file=io.BytesIO(b"NOT_A_PDF"),
        filename="fake.pdf",
        headers=Headers({"content-type": "application/pdf"}),
    )
    with pytest.raises(HTTPException) as exc_info2:
        await extract_upload(bad_pdf, max_bytes=1024)
    assert exc_info2.value.status_code == 400


@pytest.mark.asyncio
async def test_fixed_recursive_and_semantic_chunkers() -> None:
    text = (
        "# Section A\n\n"
        "Cohere Rerank improves retrieval precision by scoring query-document pairs jointly. "
        "Reciprocal Rank Fusion combines BM25 lexical ranks with dense pgvector cosine ranks.\n\n"
        "# Section B\n\n"
        "Render free tier provides 512 MB RAM and spins down after 15 minutes of inactivity. "
        "Neon stores persistent vectors and resumable experiment checkpoints."
    )

    fixed = chunk_fixed(text, chunk_size=140, chunk_overlap=25)
    assert len(fixed) >= 2
    assert all(len(c.content) <= 140 for c in fixed)

    recursive = chunk_recursive(text, chunk_size=180, chunk_overlap=30)
    assert len(recursive) >= 2
    assert any("Cohere Rerank" in c.content for c in recursive)

    sentences = split_sentences_for_semantic(text)
    assert len(sentences) >= 4
    emb = MockEmbeddingProvider(dim=768)
    sent_vecs = await emb.embed_texts(sentences)
    semantic = chunk_semantic_from_embeddings(
        text, sentences, sent_vecs, chunk_size=220, chunk_overlap=30
    )
    assert len(semantic) >= 2
    assert sum(c.token_count for c in semantic) > 0


def test_bm25_ranks_relevant_passage_first() -> None:
    corpus = [
        "PostgreSQL stores relational tables and pgvector embeddings.",
        "Cohere Rerank v3.5 is a cross-encoder reranking API model.",
        "Next.js renders the Swiss Modernist scientific workbench UI.",
    ]
    scorer = BM25Scorer(corpus)
    scores = scorer.score_all("cross-encoder reranking Cohere")
    assert scores[1] > scores[0]
    assert scores[1] > scores[2]


@pytest.mark.asyncio
async def test_mock_reranker_and_none_baseline_behavior() -> None:
    docs = [
        "General background on databases and schemas.",
        "Render free tier limits RAM to 512 MB and sleeps after 15 minutes.",
        "Unrelated topic about typography and margins.",
    ]
    query = "How much RAM does Render free tier allow?"

    none_res = await NoneRerankProvider().rerank(query, docs, top_k=2)
    assert [item.index for item in none_res.items] == [0, 1]

    mock_res = await MockRerankProvider().rerank(query, docs, top_k=2)
    assert mock_res.items[0].index == 1  # promoted from index 1 -> post_rank 1!
    assert mock_res.items[0].score > mock_res.items[1].score


@pytest.mark.asyncio
async def test_strict_no_silent_fallback_policy() -> None:
    # Mocks forbidden outside test environment
    prod_settings = Settings(
        environment="production",
        jwt_secret_key="prod-secret-key-for-test-only-at-least-32-chars-long",
        llm_provider="mock",
        embedding_provider="mock",
        gemini_api_key=None,
        cohere_api_key=None,
    )
    with pytest.raises(ProviderError):
        build_llm_provider(prod_settings)
    with pytest.raises(ProviderError):
        build_embedding_provider(prod_settings)
    with pytest.raises(ProviderError):
        build_rerank_provider("mock", prod_settings)

    # Missing real keys fail explicitly instead of falling back to mocks
    real_missing = Settings(
        environment="development",
        llm_provider="gemini",
        embedding_provider="gemini",
        gemini_api_key=None,
        cohere_api_key=None,
        jina_api_key=None,
    )
    with pytest.raises(ProviderError) as exc_gem:
        build_llm_provider(real_missing)
    assert "GEMINI_API_KEY" in str(exc_gem.value)

    with pytest.raises(ProviderError) as exc_coh:
        build_rerank_provider("cohere", real_missing)
    assert "COHERE_API_KEY" in str(exc_coh.value)

    with pytest.raises(ProviderError) as exc_jina:
        build_rerank_provider("jina", real_missing)
    assert "JINA_API_KEY" in str(exc_jina.value)


def test_auto_reranker_detection_priority() -> None:
    s_none = Settings(environment="development", reranker_provider="auto")
    assert s_none.resolved_default_reranker() == "none"

    s_llm = Settings(
        environment="development", reranker_provider="auto", gemini_api_key="gem-key"
    )
    assert s_llm.resolved_default_reranker() == "llm"

    s_jina = Settings(
        environment="development",
        reranker_provider="auto",
        gemini_api_key="gem-key",
        jina_api_key="jina-key",
    )
    assert s_jina.resolved_default_reranker() == "jina"

    s_cohere = Settings(
        environment="development",
        reranker_provider="auto",
        gemini_api_key="gem-key",
        jina_api_key="jina-key",
        cohere_api_key="coh-key",
    )
    assert s_cohere.resolved_default_reranker() == "cohere"


@pytest.mark.asyncio
async def test_mock_llm_grounded_citation_and_abstention() -> None:
    llm = MockLLMProvider()
    prompt_hit = (
        "CONTEXT_CHUNKS:\n"
        "[chunk:11111111-1111-1111-1111-111111111111] Neon supports pgvector extensions.\n\n"
        "QUESTION: Does Neon support pgvector?"
    )
    res_hit = await llm.generate(prompt_hit, json_mode=True)
    assert '"abstained": false' in res_hit.text
    assert "11111111-1111-1111-1111-111111111111" in res_hit.text

    prompt_miss = (
        "CONTEXT_CHUNKS:\n"
        "[chunk:11111111-1111-1111-1111-111111111111] Neon supports pgvector extensions.\n\n"
        "QUESTION: What is the boiling point of liquid helium?"
    )
    res_miss = await llm.generate(prompt_miss, json_mode=True)
    assert '"abstained": true' in res_miss.text
