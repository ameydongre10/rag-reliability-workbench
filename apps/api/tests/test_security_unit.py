from uuid import uuid4

import jwt
import pytest

from app.core.config import Settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.db.session import normalize_async_db_url


def test_normalize_async_db_url_for_docker_and_neon() -> None:
    docker_url = "postgresql://raguser:ragpass@localhost:5433/rag_workbench"
    assert (
        normalize_async_db_url(docker_url)
        == "postgresql+asyncpg://raguser:ragpass@localhost:5433/rag_workbench"
    )
    neon_url = (
        "postgresql+psycopg://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb"
        "?sslmode=require&channel_binding=require"
    )
    assert (
        normalize_async_db_url(neon_url)
        == "postgresql+asyncpg://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?ssl=require"
    )


def test_password_hash_and_verify() -> None:
    pw = "SuperSecret!Pass123"
    hashed = hash_password(pw)
    assert hashed != pw
    assert hashed.startswith("$argon2")
    assert verify_password(pw, hashed) is True
    assert verify_password("wrong-password", hashed) is False


def test_jwt_roundtrip_and_invalid_rejection() -> None:
    uid = uuid4()
    token = create_access_token(uid, "ada@example.test")
    payload = decode_access_token(token)
    assert payload["sub"] == str(uid)
    assert payload["email"] == "ada@example.test"

    with pytest.raises(jwt.PyJWTError):
        decode_access_token(token + "tamper")


def test_production_rejects_default_jwt_secret() -> None:
    with pytest.raises(ValueError):
        Settings(environment="production", jwt_secret_key="dev-only-change-in-production-64-char-secret")

    prod_ok = Settings(
        environment="production",
        jwt_secret_key="a-strong-unique-production-secret-at-least-32-chars",
    )
    assert prod_ok.environment == "production"


def test_root_endpoint_returns_service_links() -> None:
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as client:
        resp = client.get("/")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert body["health"] == "/health"
        assert body["docs"] == "/docs"


def test_cors_origins_strips_trailing_slashes() -> None:
    s = Settings(cors_origins="https://rag-reliability-workbench.vercel.app/, http://localhost:3000/")
    assert s.cors_origin_list == [
        "https://rag-reliability-workbench.vercel.app",
        "http://localhost:3000",
    ]


def test_safe_provider_summary_never_exposes_keys() -> None:
    s = Settings(
        gemini_api_key="secret-gemini-key",
        cohere_api_key="secret-cohere-key",
        jina_api_key="secret-jina-key",
        judge_api_key="secret-judge-key",
    )
    summary = str(s.safe_provider_summary())
    assert "secret-gemini-key" not in summary
    assert "secret-cohere-key" not in summary
    assert "secret-jina-key" not in summary
    assert "secret-judge-key" not in summary
