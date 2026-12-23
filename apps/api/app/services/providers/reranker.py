import asyncio
import json
from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import dataclass

import cohere
import httpx

from app.services.providers.base import ProviderError, retry_with_backoff
from app.services.providers.llm import LLMProvider


@dataclass(frozen=True)
class RerankItem:
    index: int
    score: float


@dataclass(frozen=True)
class RerankResult:
    items: list[RerankItem]
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0


class RerankProvider(ABC):
    provider_name: str
    model_name: str

    @abstractmethod
    async def rerank(
        self, query: str, documents: Sequence[str], *, top_k: int
    ) -> RerankResult:
        """Rerank documents for a query and return top_k sorted indices & scores."""


class CohereRerankProvider(RerankProvider):
    def __init__(self, api_key: str | None, model: str = "rerank-v3.5") -> None:
        self.provider_name = "cohere"
        self.model_name = model
        if not api_key:
            raise ProviderError(
                "cohere",
                model,
                "COHERE_API_KEY is not configured in backend environment.",
                status_code=503,
            )
        self._client = cohere.ClientV2(api_key=api_key)

    async def rerank(
        self, query: str, documents: Sequence[str], *, top_k: int
    ) -> RerankResult:
        if not documents:
            return RerankResult(items=[], provider=self.provider_name, model=self.model_name)

        async def _call() -> RerankResult:
            def _sync() -> RerankResult:
                resp = self._client.rerank(
                    model=self.model_name,
                    query=query,
                    documents=list(documents),
                    top_n=min(top_k, len(documents)),
                )
                items = [
                    RerankItem(index=int(r.index), score=float(r.relevance_score))
                    for r in resp.results
                ]
                return RerankResult(
                    items=items,
                    provider=self.provider_name,
                    model=self.model_name,
                )

            return await asyncio.to_thread(_sync)

        return await retry_with_backoff(_call, provider=self.provider_name, model=self.model_name)


class JinaRerankProvider(RerankProvider):
    ENDPOINT = "https://api.jina.ai/v1/rerank"

    def __init__(self, api_key: str | None, model: str = "jina-reranker-v3") -> None:
        self.provider_name = "jina"
        self.model_name = model
        if not api_key:
            raise ProviderError(
                "jina",
                model,
                "JINA_API_KEY is not configured in backend environment.",
                status_code=503,
            )
        self._api_key = api_key

    async def rerank(
        self, query: str, documents: Sequence[str], *, top_k: int
    ) -> RerankResult:
        if not documents:
            return RerankResult(items=[], provider=self.provider_name, model=self.model_name)

        async def _call() -> RerankResult:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(
                    self.ENDPOINT,
                    headers={
                        "Authorization": f"Bearer {self._api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": self.model_name,
                        "query": query,
                        "documents": list(documents),
                        "top_n": min(top_k, len(documents)),
                    },
                )
                if resp.status_code >= 400:
                    raise RuntimeError(f"HTTP {resp.status_code}: {resp.text[:300]}")
                data = resp.json()
                items = [
                    RerankItem(index=int(r["index"]), score=float(r["relevance_score"]))
                    for r in data.get("results", [])
                ]
                usage = data.get("usage", {})
                return RerankResult(
                    items=items,
                    provider=self.provider_name,
                    model=self.model_name,
                    input_tokens=int(usage.get("total_tokens", 0) or 0),
                )

        return await retry_with_backoff(_call, provider=self.provider_name, model=self.model_name)


class LLMRerankProvider(RerankProvider):
    def __init__(self, llm: LLMProvider) -> None:
        self.provider_name = f"llm:{llm.provider_name}"
        self.model_name = llm.model_name
        self._llm = llm

    async def rerank(
        self, query: str, documents: Sequence[str], *, top_k: int
    ) -> RerankResult:
        if not documents:
            return RerankResult(items=[], provider=self.provider_name, model=self.model_name)

        formatted = "\n\n".join(
            f"[{idx}] {doc[:1000]}" for idx, doc in enumerate(documents)
        )
        prompt = (
            "RERANK_CANDIDATES\n"
            "Score each candidate passage for relevance to the query from 0.0 to 1.0. "
            'Return strict JSON: {"rankings": [{"index": int, "score": float}, ...]} '
            "sorted descending by score.\n\n"
            f"QUERY: {query}\n\nCANDIDATES:\n{formatted}"
        )
        res = await self._llm.generate(
            prompt,
            system_instruction="You are a precise relevance reranker. Output valid JSON only.",
            temperature=0.0,
            json_mode=True,
        )
        try:
            parsed = json.loads(res.text)
            raw_rankings = parsed.get("rankings", [])
        except Exception as exc:
            raise ProviderError(
                self.provider_name,
                self.model_name,
                f"LLM reranker returned invalid JSON: {exc}",
            ) from exc

        seen: set[int] = set()
        items: list[RerankItem] = []
        for entry in raw_rankings:
            idx = int(entry["index"])
            if 0 <= idx < len(documents) and idx not in seen:
                seen.add(idx)
                score = max(0.0, min(1.0, float(entry["score"])))
                items.append(RerankItem(index=idx, score=score))

        items.sort(key=lambda x: x.score, reverse=True)
        # Ensure deterministic fill if LLM omitted any index
        if len(items) < min(top_k, len(documents)):
            for idx in range(len(documents)):
                if idx not in seen:
                    items.append(RerankItem(index=idx, score=0.0))

        return RerankResult(
            items=items[: min(top_k, len(documents))],
            provider=self.provider_name,
            model=self.model_name,
            input_tokens=res.input_tokens,
            output_tokens=res.output_tokens,
        )


class NoneRerankProvider(RerankProvider):
    """Comparison-only baseline keeping retrieval order untouched."""

    def __init__(self) -> None:
        self.provider_name = "none"
        self.model_name = "no-rerank-baseline"

    async def rerank(
        self, query: str, documents: Sequence[str], *, top_k: int
    ) -> RerankResult:
        _ = query
        limit = min(top_k, len(documents))
        items = [RerankItem(index=i, score=1.0 / (i + 1)) for i in range(limit)]
        return RerankResult(items=items, provider=self.provider_name, model=self.model_name)


class MockRerankProvider(RerankProvider):
    """Test-only reranker scoring by exact lexical overlap to produce deterministic rank shifts."""

    def __init__(self) -> None:
        self.provider_name = "mock"
        self.model_name = "mock-cross-encoder"

    async def rerank(
        self, query: str, documents: Sequence[str], *, top_k: int
    ) -> RerankResult:
        q_terms = {t.strip(".,!?;:\"'()").lower() for t in query.split() if len(t.strip(".,!?;:")) > 2}
        scored: list[RerankItem] = []
        for idx, doc in enumerate(documents):
            d_terms = {t.strip(".,!?;:\"'()").lower() for t in doc.split()}
            overlap = len(q_terms & d_terms)
            score = round(min(0.99, 0.1 + overlap / max(1, len(q_terms))), 4)
            scored.append(RerankItem(index=idx, score=score))
        scored.sort(key=lambda x: (x.score, -x.index), reverse=True)
        return RerankResult(
            items=scored[: min(top_k, len(documents))],
            provider=self.provider_name,
            model=self.model_name,
        )
