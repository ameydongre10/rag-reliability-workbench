import asyncio
import hashlib
from abc import ABC, abstractmethod
from collections.abc import Sequence

import numpy as np
from google import genai
from google.genai import types

from app.services.providers.base import ProviderError, retry_with_backoff


def l2_normalize(vec: Sequence[float]) -> list[float]:
    arr = np.asarray(vec, dtype=np.float32)
    norm = float(np.linalg.norm(arr))
    if norm > 0.0:
        arr = arr / norm
    return arr.tolist()


class EmbeddingProvider(ABC):
    provider_name: str
    model_name: str
    dim: int

    @abstractmethod
    async def embed_texts(
        self, texts: Sequence[str], *, task_type: str = "RETRIEVAL_DOCUMENT"
    ) -> list[list[float]]:
        """Embed a sequence of texts into L2-normalized vectors."""


class GeminiEmbeddingProvider(EmbeddingProvider):
    def __init__(
        self,
        api_key: str | None,
        model: str = "gemini-embedding-001",
        dim: int = 768,
        batch_size: int = 32,
    ) -> None:
        self.provider_name = "gemini"
        self.model_name = model
        self.dim = dim
        self.batch_size = max(1, batch_size)
        if not api_key:
            raise ProviderError(
                "gemini",
                model,
                "GEMINI_API_KEY is not configured in backend environment.",
                status_code=503,
            )
        self._client = genai.Client(api_key=api_key)

    async def embed_texts(
        self, texts: Sequence[str], *, task_type: str = "RETRIEVAL_DOCUMENT"
    ) -> list[list[float]]:
        if not texts:
            return []
        vectors: list[list[float]] = []
        for i in range(0, len(texts), self.batch_size):
            batch = list(texts[i : i + self.batch_size])

            async def _call(b: list[str] = batch) -> list[list[float]]:
                def _sync() -> list[list[float]]:
                    res = self._client.models.embed_content(
                        model=self.model_name,
                        contents=b,
                        config=types.EmbedContentConfig(
                            output_dimensionality=self.dim,
                            task_type=task_type,
                        ),
                    )
                    if not res.embeddings:
                        raise RuntimeError("Gemini returned empty embeddings list.")
                    return [l2_normalize(emb.values) for emb in res.embeddings]

                return await asyncio.to_thread(_sync)

            batch_vecs = await retry_with_backoff(
                _call, provider=self.provider_name, model=self.model_name
            )
            vectors.extend(batch_vecs)
        return vectors


class MockEmbeddingProvider(EmbeddingProvider):
    """Deterministic bag-of-trigrams hashing embedder ONLY for automated tests."""

    def __init__(self, dim: int = 768) -> None:
        self.provider_name = "mock"
        self.model_name = "mock-deterministic-768"
        self.dim = dim

    async def embed_texts(
        self, texts: Sequence[str], *, task_type: str = "RETRIEVAL_DOCUMENT"
    ) -> list[list[float]]:
        _ = task_type
        out: list[list[float]] = []
        for text in texts:
            vec = np.zeros(self.dim, dtype=np.float32)
            tokens = [t.strip(".,!?;:\"'()[]{}").lower() for t in text.split() if t.strip()]
            if not tokens:
                tokens = ["empty"]
            for tok in tokens:
                digest = hashlib.sha256(tok.encode("utf-8")).digest()
                bucket = int.from_bytes(digest[:4], "big") % self.dim
                sign = 1.0 if digest[4] % 2 == 0 else -1.0
                vec[bucket] += sign
            out.append(l2_normalize(vec.tolist()))
        return out
