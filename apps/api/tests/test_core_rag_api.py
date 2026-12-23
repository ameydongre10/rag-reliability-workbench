import pytest
from httpx import AsyncClient

from app.core.config import Settings
from app.main import app
from app.services.providers.embeddings import MockEmbeddingProvider
from app.services.providers.llm import MockLLMProvider
from app.services.providers.reranker import MockRerankProvider
from tests.conftest import unique_email


async def _register_and_headers(client: AsyncClient, prefix: str) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": unique_email(prefix),
            "password": "StrongPassword!123",
            "full_name": prefix,
        },
    )
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_acceptance_1_2_3_and_isolation(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    test_settings = Settings(
        environment="test",
        llm_provider="mock",
        embedding_provider="mock",
        reranker_provider="mock",
        judge_provider="mock",
    )
    monkeypatch.setattr("app.api.v1.documents.settings", test_settings)
    monkeypatch.setattr("app.api.v1.rag.settings", test_settings)
    _ = (MockEmbeddingProvider, MockLLMProvider, MockRerankProvider, app)

    headers_a = await _register_and_headers(client, "alice")
    headers_b = await _register_and_headers(client, "bob")

    sample_md = (
        b"# Architecture Notes\n\n"
        b"Paragraph one discusses general typography, 1px rules, and tabular numerals.\n\n"
        b"Paragraph two explains that Render free tier provides 512 MB RAM and sleeps after 15 minutes.\n\n"
        b"Paragraph three covers Neon Postgres with pgvector cosine similarity indexing."
    )

    # Acceptance Test 1: Upload document -> chunk -> embed -> store
    up = await client.post(
        "/api/v1/documents",
        headers=headers_a,
        files={"file": ("arch.md", sample_md, "text/markdown")},
        data={
            "title": "Architecture Spec",
            "chunk_strategy": "recursive",
            "chunk_size": "160",
            "chunk_overlap": "20",
        },
    )
    assert up.status_code == 201
    doc = up.json()
    assert doc["status"] == "ready"
    assert doc["chunk_count"] >= 3

    # Isolation check: User B cannot view or delete User A's document
    bob_get = await client.get(f"/api/v1/documents/{doc['id']}", headers=headers_b)
    assert bob_get.status_code == 404

    # Acceptance Test 1 & 3: Query with hybrid + reranking -> cited answer + before/after ranks
    q_hit = await client.post(
        "/api/v1/rag/query",
        headers=headers_a,
        json={
            "question": "How much RAM does Render free tier provide?",
            "document_ids": [doc["id"]],
            "retrieval_mode": "hybrid",
            "top_n": 10,
            "top_k": 2,
            "reranker_mode": "mock",
        },
    )
    assert q_hit.status_code == 200
    body_hit = q_hit.json()
    assert body_hit["abstained"] is False
    assert len(body_hit["cited_chunk_ids"]) >= 1
    assert any(
        c["pre_rank"] is not None and c["post_rank"] is not None and c["rank_delta"] is not None
        for c in body_hit["candidates_trace"]
    )

    # Acceptance Test 2: Unanswerable question abstains
    q_miss = await client.post(
        "/api/v1/rag/query",
        headers=headers_a,
        json={
            "question": "What is the melting point of tungsten in Kelvin?",
            "document_ids": [doc["id"]],
            "retrieval_mode": "hybrid",
            "top_n": 10,
            "top_k": 2,
            "reranker_mode": "mock",
        },
    )
    assert q_miss.status_code == 200
    assert q_miss.json()["abstained"] is True
    assert q_miss.json()["cited_chunk_ids"] == []
