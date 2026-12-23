from app.core.config import Settings, get_settings
from app.services.providers.base import ProviderError
from app.services.providers.embeddings import (
    EmbeddingProvider,
    GeminiEmbeddingProvider,
    MockEmbeddingProvider,
)
from app.services.providers.llm import GeminiLLMProvider, LLMProvider, MockLLMProvider
from app.services.providers.reranker import (
    CohereRerankProvider,
    JinaRerankProvider,
    LLMRerankProvider,
    MockRerankProvider,
    NoneRerankProvider,
    RerankProvider,
)


def _assert_mock_allowed(settings: Settings, component: str) -> None:
    if settings.environment != "test":
        raise ProviderError(
            "mock",
            component,
            "Mock providers are restricted to automated tests only (ENVIRONMENT=test).",
            status_code=403,
        )


def build_embedding_provider(settings: Settings | None = None) -> EmbeddingProvider:
    cfg = settings or get_settings()
    if cfg.embedding_provider == "mock":
        _assert_mock_allowed(cfg, "embedding")
        return MockEmbeddingProvider(dim=cfg.embedding_dim)
    return GeminiEmbeddingProvider(
        api_key=cfg.gemini_api_key,
        model=cfg.embedding_model,
        dim=cfg.embedding_dim,
        batch_size=cfg.embedding_batch_size,
    )


def build_llm_provider(settings: Settings | None = None) -> LLMProvider:
    cfg = settings or get_settings()
    if cfg.llm_provider == "mock":
        _assert_mock_allowed(cfg, "llm")
        return MockLLMProvider()
    return GeminiLLMProvider(api_key=cfg.gemini_api_key, model=cfg.llm_model)


def build_judge_provider(settings: Settings | None = None) -> LLMProvider:
    cfg = settings or get_settings()
    if cfg.judge_provider == "mock":
        _assert_mock_allowed(cfg, "judge")
        return MockLLMProvider(model="mock-judge-test")
    return GeminiLLMProvider(api_key=cfg.effective_judge_api_key, model=cfg.judge_model)


def build_rerank_provider(mode: str, settings: Settings | None = None) -> RerankProvider:
    cfg = settings or get_settings()
    norm = mode.strip().lower()
    if norm == "auto":
        norm = cfg.resolved_default_reranker()
    if norm == "none":
        return NoneRerankProvider()
    if norm == "cohere":
        return CohereRerankProvider(api_key=cfg.cohere_api_key, model=cfg.cohere_rerank_model)
    if norm == "jina":
        return JinaRerankProvider(api_key=cfg.jina_api_key, model=cfg.jina_rerank_model)
    if norm == "llm":
        return LLMRerankProvider(build_llm_provider(cfg))
    if norm == "mock":
        _assert_mock_allowed(cfg, "reranker")
        return MockRerankProvider()
    raise ProviderError("reranker", norm, f"Unknown reranker mode '{mode}'.", status_code=400)
