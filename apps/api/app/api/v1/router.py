from fastapi import APIRouter

from app.api.v1 import auth, documents, experiments, question_sets, rag, studies

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(documents.router)
api_router.include_router(rag.router)
api_router.include_router(question_sets.router)
api_router.include_router(experiments.router)
api_router.include_router(studies.router)
