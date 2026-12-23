from functools import lru_cache
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded strictly from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "RAG Reliability Workbench API"
    environment: Literal["development", "test", "production"] = "development"
    debug: bool = False

    # Database
    database_url: str = Field(
        default="postgresql+psycopg://raguser:ragpass@localhost:5433/rag_workbench"
    )
    database_direct_url: str | None = None

    # Security & CORS
    jwt_secret_key: str = Field(default="dev-only-change-in-production-64-char-secret-key-0123456789abcdef")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440
    cors_origins: str = "https://rag-reliability-workbench.vercel.app,http://localhost:3000"

    # LLM Provider
    llm_provider: Literal["gemini", "mock"] = "gemini"
    llm_model: str = "gemini-3.5-flash-lite"
    gemini_api_key: str | None = None

    # Embedding Provider
    embedding_provider: Literal["gemini", "mock"] = "gemini"
    embedding_model: str = "gemini-embedding-001"
    embedding_dim: int = 768
    embedding_batch_size: int = 32

    # Reranker Provider
    reranker_provider: Literal["auto", "cohere", "jina", "llm", "none", "mock"] = "auto"
    cohere_api_key: str | None = None
    cohere_rerank_model: str = "rerank-v3.5"
    jina_api_key: str | None = None
    jina_rerank_model: str = "jina-reranker-v3"

    # Judge Provider (independently configurable from answer LLM)
    judge_provider: Literal["gemini", "mock"] = "gemini"
    judge_model: str = "gemini-3.5-flash-lite"
    judge_api_key: str | None = None

    # Upload & Rate limits
    max_upload_bytes: int = 15 * 1024 * 1024
    rate_limit_auth: str = "10/minute"
    rate_limit_query: str = "30/minute"

    @model_validator(mode="after")
    def validate_production_secret(self) -> "Settings":
        if self.environment == "production" and (
            self.jwt_secret_key.startswith("dev-only-") or len(self.jwt_secret_key) < 32
        ):
            raise ValueError(
                "JWT_SECRET_KEY must be set to a strong >=32-char secret in production."
            )
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def effective_judge_api_key(self) -> str | None:
        return self.judge_api_key or self.gemini_api_key

    def resolved_default_reranker(self) -> str:
        """Pick the highest-priority configured reranker when RERANKER_PROVIDER=auto."""
        if self.reranker_provider != "auto":
            return self.reranker_provider
        if self.cohere_api_key:
            return "cohere"
        if self.jina_api_key:
            return "jina"
        if self.gemini_api_key:
            return "llm"
        return "none"

    def safe_provider_summary(self) -> dict[str, object]:
        """Return non-secret provider metadata for /health and UI display."""
        llm_ok = bool(self.gemini_api_key) if self.llm_provider == "gemini" else False
        return {
            "llm": {
                "provider": self.llm_provider,
                "model": self.llm_model,
                "configured": llm_ok,
            },
            "embedding": {
                "provider": self.embedding_provider,
                "model": self.embedding_model,
                "dim": self.embedding_dim,
                "configured": llm_ok if self.embedding_provider == "gemini" else False,
            },
            "reranker": {
                "configured_mode": self.reranker_provider,
                "default_provider": self.resolved_default_reranker(),
                "cohere_model": self.cohere_rerank_model,
                "cohere_configured": bool(self.cohere_api_key),
                "jina_model": self.jina_rerank_model,
                "jina_configured": bool(self.jina_api_key),
                "llm_configured": llm_ok,
            },
            "judge": {
                "provider": self.judge_provider,
                "model": self.judge_model,
                "configured": bool(self.effective_judge_api_key) if self.judge_provider == "gemini" else False,
            },
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
