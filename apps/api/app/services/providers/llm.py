import asyncio
import json
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any

from google import genai
from google.genai import types

from app.services.providers.base import ProviderError, retry_with_backoff


@dataclass(frozen=True)
class LLMResult:
    text: str
    input_tokens: int
    output_tokens: int
    provider: str
    model: str


class LLMProvider(ABC):
    provider_name: str
    model_name: str

    @abstractmethod
    async def generate(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
        temperature: float = 0.0,
        json_mode: bool = False,
    ) -> LLMResult:
        """Generate text or JSON from the configured LLM."""


class GeminiLLMProvider(LLMProvider):
    def __init__(self, api_key: str | None, model: str = "gemini-3.5-flash-lite") -> None:
        self.provider_name = "gemini"
        self.model_name = model
        if not api_key:
            raise ProviderError(
                "gemini",
                model,
                "GEMINI_API_KEY (or JUDGE_API_KEY) is not configured in backend environment.",
                status_code=503,
            )
        self._client = genai.Client(api_key=api_key)

    async def generate(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
        temperature: float = 0.0,
        json_mode: bool = False,
    ) -> LLMResult:
        async def _call() -> LLMResult:
            def _sync() -> LLMResult:
                cfg_kwargs: dict[str, Any] = {"temperature": temperature}
                if system_instruction:
                    cfg_kwargs["system_instruction"] = system_instruction
                if json_mode:
                    cfg_kwargs["response_mime_type"] = "application/json"
                resp = self._client.models.generate_content(
                    model=self.model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(**cfg_kwargs),
                )
                text = (resp.text or "").strip()
                if not text:
                    raise RuntimeError("Gemini returned an empty response.")
                usage = getattr(resp, "usage_metadata", None)
                in_tok = int(getattr(usage, "prompt_token_count", 0) or 0)
                out_tok = int(getattr(usage, "candidates_token_count", 0) or 0)
                return LLMResult(
                    text=text,
                    input_tokens=in_tok,
                    output_tokens=out_tok,
                    provider=self.provider_name,
                    model=self.model_name,
                )

            return await asyncio.to_thread(_sync)

        return await retry_with_backoff(_call, provider=self.provider_name, model=self.model_name)


class MockLLMProvider(LLMProvider):
    """Deterministic mock LLM ONLY for automated pytest runs."""

    def __init__(self, model: str = "mock-gemini-test") -> None:
        self.provider_name = "mock"
        self.model_name = model

    async def generate(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
        temperature: float = 0.0,
        json_mode: bool = False,
    ) -> LLMResult:
        _ = (system_instruction, temperature)
        in_tok = max(1, len(prompt.split()))

        # Handle LLM reranker prompt
        if "RERANK_CANDIDATES" in prompt and json_mode:
            import re

            ids = re.findall(r"\[(\d+)\]", prompt)
            scored = [
                {"index": int(idx), "score": round(max(0.05, 0.95 - pos * 0.08), 4)}
                for pos, idx in enumerate(reversed(ids))
            ]
            payload = {"rankings": scored}
            txt = json.dumps(payload)
            return LLMResult(
                text=txt,
                input_tokens=in_tok,
                output_tokens=max(1, len(txt.split())),
                provider=self.provider_name,
                model=self.model_name,
            )

        # Handle RAG grounded JSON generation prompt
        if "CONTEXT_CHUNKS:" in prompt and json_mode:
            import re

            question_match = re.search(r"QUESTION:\s*(.+)", prompt)
            question = question_match.group(1).strip().lower() if question_match else ""
            chunks = re.findall(r"\[chunk:([0-9a-fA-F-]+)\]\s*(.+?)(?=\n\[chunk:|\nQUESTION:|\Z)", prompt, re.S)

            q_terms = {w.strip("?.!,") for w in question.split() if len(w.strip("?.!,")) > 3}
            best_id = None
            best_text = ""
            best_overlap = 0
            for cid, ctext in chunks:
                c_words = {w.strip("?.!,\"'()").lower() for w in ctext.split()}
                overlap = len(q_terms & c_words)
                if overlap > best_overlap:
                    best_overlap = overlap
                    best_id = cid
                    best_text = ctext.strip()

            if best_id is None or best_overlap == 0:
                payload = {
                    "abstained": True,
                    "abstention_reason": "Retrieved context lacks evidence matching the question.",
                    "answer": "Insufficient evidence in the provided documents to answer this question.",
                    "cited_chunk_ids": [],
                }
            else:
                snippet = best_text[:220].strip()
                payload = {
                    "abstained": False,
                    "abstention_reason": None,
                    "answer": f"Based on the retrieved context, {snippet} [chunk:{best_id}]",
                    "cited_chunk_ids": [best_id],
                }
            txt = json.dumps(payload)
            return LLMResult(
                text=txt,
                input_tokens=in_tok,
                output_tokens=max(1, len(txt.split())),
                provider=self.provider_name,
                model=self.model_name,
            )

        # Generic JSON fallback for evaluation prompts in tests
        if json_mode:
            txt = json.dumps({"score": 0.85, "supported": True, "reason": "Mock test evaluation."})
        else:
            txt = "Mock LLM response."
        return LLMResult(
            text=txt,
            input_tokens=in_tok,
            output_tokens=max(1, len(txt.split())),
            provider=self.provider_name,
            model=self.model_name,
        )
