import pytest
from httpx import AsyncClient

from tests.conftest import unique_email


@pytest.mark.asyncio
async def test_acceptance_5_and_6_studies_crud_and_isolation(client: AsyncClient) -> None:
    reg_a = await client.post(
        "/api/v1/auth/register",
        json={"email": unique_email("sa"), "password": "StrongPassword!123", "full_name": "A"},
    )
    reg_b = await client.post(
        "/api/v1/auth/register",
        json={"email": unique_email("sb"), "password": "StrongPassword!123", "full_name": "B"},
    )
    h_a = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}
    h_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    create = await client.post(
        "/api/v1/studies",
        headers=h_a,
        json={
            "title": "=Malicious Formula Title",
            "authors": "Smith & Lee",
            "year": 2025,
            "venue": "ACL",
            "screening_stage": "identified",
        },
    )
    assert create.status_code == 201
    study_id = create.json()["id"]

    # Cross-user isolation (Acceptance Test 6)
    assert (await client.get(f"/api/v1/studies/{study_id}", headers=h_b)).status_code == 404
    assert (
        await client.patch(
            f"/api/v1/studies/{study_id}", headers=h_b, json={"screening_stage": "excluded"}
        )
    ).status_code == 404
    assert (await client.delete(f"/api/v1/studies/{study_id}", headers=h_b)).status_code == 404

    # Update screening stage + extraction
    upd = await client.patch(
        f"/api/v1/studies/{study_id}",
        headers=h_a,
        json={
            "screening_stage": "included",
            "extraction_json": {
                "study_design": "Benchmark study",
                "corpus_dataset": "Natural Questions",
                "chunking_methods": "Fixed, Recursive",
                "retrieval_methods": "BM25, Dense, RRF",
                "reranking_methods": "Cohere Rerank",
                "evaluation_metrics": "Recall@k, MRR, nDCG",
                "main_findings": "Reranking lifts MRR@5",
                "limitations": "English only",
                "quality_notes": "Reproducible",
            },
        },
    )
    assert upd.status_code == 200
    assert upd.json()["screening_stage"] == "included"
    assert upd.json()["extraction_json"]["reranking_methods"] == "Cohere Rerank"

    # CSV export neutralizes leading '=' formula
    csv_resp = await client.get("/api/v1/studies/export.csv", headers=h_a)
    assert csv_resp.status_code == 200
    assert "'=Malicious Formula Title" in csv_resp.text

    # Delete
    assert (await client.delete(f"/api/v1/studies/{study_id}", headers=h_a)).status_code == 204
    assert (await client.get(f"/api/v1/studies/{study_id}", headers=h_a)).status_code == 404
