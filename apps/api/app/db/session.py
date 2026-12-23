from collections.abc import AsyncGenerator
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings


def normalize_async_db_url(url: str) -> str:
    """Normalize PostgreSQL URLs to SQLAlchemy's asyncpg dialect with Neon SSL compatibility."""
    if url.startswith("postgresql+psycopg://"):
        url = url.replace("postgresql+psycopg://", "postgresql+asyncpg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
    elif url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+asyncpg://", 1)

    parsed = urlparse(url)
    if parsed.query:
        params = []
        for key, value in parse_qsl(parsed.query, keep_blank_values=True):
            if key == "sslmode":
                if value in ("require", "verify-ca", "verify-full"):
                    params.append(("ssl", "require"))
                elif value == "disable":
                    params.append(("ssl", "disable"))
            elif key == "channel_binding":
                continue
            else:
                params.append((key, value))
        url = urlunparse(parsed._replace(query=urlencode(params)))
    return url


settings = get_settings()
engine = create_async_engine(
    normalize_async_db_url(settings.database_url),
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
)
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
