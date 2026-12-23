import asyncio
import random
from collections.abc import Awaitable, Callable
from typing import TypeVar

T = TypeVar("T")


class ProviderError(Exception):
    """Explicit provider failure; never silently swallow or fall back."""

    def __init__(self, provider: str, model: str, message: str, status_code: int = 502) -> None:
        self.provider = provider
        self.model = model
        self.message = message
        self.status_code = status_code
        super().__init__(f"[{provider}/{model}] {message}")


def _is_transient(exc: Exception) -> bool:
    text = f"{type(exc).__name__} {exc}".lower()
    return any(
        marker in text
        for marker in ("429", "resource_exhausted", "rate limit", "503", "502", "timeout", "timed out")
    )


async def retry_with_backoff(
    fn: Callable[[], Awaitable[T]],
    *,
    provider: str,
    model: str,
    max_attempts: int = 3,
    base_delay_s: float = 1.0,
) -> T:
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return await fn()
        except ProviderError:
            raise
        except Exception as exc:
            last_exc = exc
            if attempt >= max_attempts or not _is_transient(exc):
                break
            delay = base_delay_s * (2 ** (attempt - 1)) + random.uniform(0.0, 0.4)
            await asyncio.sleep(delay)
    raise ProviderError(provider, model, f"{type(last_exc).__name__}: {last_exc}")
