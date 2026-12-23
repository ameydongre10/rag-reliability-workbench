from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
async def health_check(db: AsyncSession = Depends(get_db)) -> dict[str, object]:
    settings = get_settings()
    try:
        await db.execute(text("SELECT 1"))
        vec_res = await db.execute(
            text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
        )
        pgvector_version = vec_res.scalar_one_or_none()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database health check failed: {type(exc).__name__}",
        ) from exc

    return {
        "status": "ok",
        "environment": settings.environment,
        "database": {
            "connected": True,
            "pgvector_version": pgvector_version,
        },
        "providers": settings.safe_provider_summary(),
    }
