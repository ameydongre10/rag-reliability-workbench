import pytest
from httpx import AsyncClient

from tests.conftest import unique_email


@pytest.mark.asyncio
async def test_health_reports_pgvector_and_safe_providers(client: AsyncClient) -> None:
    resp = await client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"]["connected"] is True
    assert body["database"]["pgvector_version"] is not None
    assert "providers" in body
    # Ensure no API keys are exposed in /health payload
    raw = str(body).lower()
    assert "api_key" not in raw


@pytest.mark.asyncio
async def test_register_login_and_me_flow(client: AsyncClient) -> None:
    email = unique_email("researcher")
    password = "StrongPassword!123"

    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Ada Lovelace"},
    )
    assert reg.status_code == 201
    reg_data = reg.json()
    assert reg_data["access_token"]
    assert reg_data["user"]["email"] == email
    assert "password_hash" not in reg_data["user"]

    # Duplicate registration must fail
    dup = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Dup"},
    )
    assert dup.status_code == 409

    # Wrong password rejected
    bad_login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "wrong-password"},
    )
    assert bad_login.status_code == 401

    # Valid login works
    good_login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert good_login.status_code == 200
    token = good_login.json()["access_token"]

    # Authenticated /me succeeds; unauthenticated fails
    unauth = await client.get("/api/v1/auth/me")
    assert unauth.status_code == 401

    me = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me.status_code == 200
    assert me.json()["email"] == email
