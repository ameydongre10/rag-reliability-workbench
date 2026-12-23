import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.db.session import AsyncSessionLocal
from app.models.experiment import Experiment, ExperimentResult
from app.services.experiments.runner import resume_unfinished_experiments
from tests.conftest import unique_email


@pytest.mark.asyncio
async def test_acceptance_4_and_7_experiments_and_resume(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    test_settings = Settings(
        environment="test",
        llm_provider="mock",
        embedding_provider="mock",
        reranker_provider="mock",
        judge_provider="mock",
    )
    monkeypatch.setattr("app.api.v1.documents.settings", test_settings)
    monkeypatch.setattr("app.api.v1.experiments.settings", test_settings)

    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": unique_email("exp"),
            "password": "StrongPassword!123",
            "full_name": "Experiment Runner",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Upload sample doc
    sample = (
        b"Neon Postgres supports pgvector with 768 dimensional embeddings.\n\n"
        b"Cohere Rerank v3.5 improves top-k precision over initial BM25 and dense ranks."
    )
    up = await client.post(
        "/api/v1/documents",
        headers=headers,
        files={"file": ("corpus.md", sample, "text/markdown")},
        data={"title": "Corpus", "chunk_strategy": "recursive", "chunk_size": "120", "chunk_overlap": "10"},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]
    doc_detail = (await client.get(f"/api/v1/documents/{doc_id}", headers=headers)).json()
    chunk_ids = [c["id"] for c in doc_detail["chunks"]]

    # Create question set + gold-labeled question
    qs_resp = await client.post(
        "/api/v1/question-sets",
        headers=headers,
        json={"name": "RQ2 Benchmark Set", "description": "Test retrieval modes"},
    )
    assert qs_resp.status_code == 201
    qset_id = qs_resp.json()["id"]

    q_resp = await client.post(
        f"/api/v1/question-sets/{qset_id}/questions",
        headers=headers,
        json={
            "prompt": "Which reranker model improves top-k precision?",
            "reference_answer": "Cohere Rerank v3.5 improves top-k precision.",
            "gold_chunk_ids": [chunk_ids[-1]],
            "human_faithfulness_label": "faithful",
            "human_citation_label": "valid",
        },
    )
    assert q_resp.status_code == 201

    # Acceptance Test 4: Compare all 3 retrieval modes with reranking off and on
    exp_resp = await client.post(
        "/api/v1/experiments",
        headers=headers,
        json={
            "name": "RQ2 All Modes Off/On",
            "question_set_id": qset_id,
            "rq_type": "rq2_retrieval_modes",
            "document_ids": [doc_id],
            "top_n": 6,
            "top_k": 2,
            "reranker_mode": "mock",
            "retrieval_modes": ["bm25", "dense", "hybrid"],
            "include_rerank_off_on": True,
            "run_immediately": True,
        },
    )
    assert exp_resp.status_code == 201
    exp_data = exp_resp.json()
    assert exp_data["status"] == "completed"
    assert len(exp_data["runs"]) == 6
    assert exp_data["completed_items"] == 6

    # CSV export works and sanitizes
    csv_resp = await client.get(f"/api/v1/experiments/{exp_data['id']}/export.csv", headers=headers)
    assert csv_resp.status_code == 200
    assert "recall_at_k" in csv_resp.text

    # Acceptance Test 7: Simulate interrupted job mid-flight and resume on restart
    exp2_resp = await client.post(
        "/api/v1/experiments",
        headers=headers,
        json={
            "name": "Interrupted Job",
            "question_set_id": qset_id,
            "rq_type": "rq2_retrieval_modes",
            "document_ids": [doc_id],
            "top_n": 6,
            "top_k": 2,
            "reranker_mode": "mock",
            "retrieval_modes": ["bm25", "hybrid"],
            "include_rerank_off_on": False,
            "run_immediately": False,
        },
    )
    assert exp2_resp.status_code == 201
    exp2_id = exp2_resp.json()["id"]

    # Mark experiment queued as if restarted while still queued
    exp2_row = (
        await db_session.execute(select(Experiment).where(Experiment.id == exp2_id))
    ).scalar_one()
    exp2_row.status = "running"
    await db_session.commit()

    bind = db_session.get_bind()
    sf = (
        async_sessionmaker(bind=bind, class_=AsyncSession, expire_on_commit=False)
        if isinstance(bind, AsyncEngine)
        else AsyncSessionLocal
    )
    resumed = await resume_unfinished_experiments(sf, test_settings)
    assert exp2_row.id in resumed
    # Wait for resumed task to complete
    from app.services.experiments.runner import _ACTIVE_TASKS

    task = _ACTIVE_TASKS.get(exp2_row.id)
    if task is not None:
        await task

    remaining = (
        await db_session.execute(
            select(ExperimentResult).where(
                ExperimentResult.experiment_id == exp2_row.id,
                ExperimentResult.status == "pending",
            )
        )
    ).scalars().all()
    assert len(remaining) == 0
