"""Idempotent seed script for sample documents, question sets, and research studies.

Usage (from apps/api):
    python -m app.db.seed            # uses configured GEMINI_API_KEY
    python -m app.db.seed --mock     # dev-only deterministic mock embeddings (no API call)
"""

import argparse
import asyncio
import hashlib
from pathlib import Path

from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models.document import Document
from app.models.question import Question, QuestionSet
from app.models.study import ResearchStudy
from app.models.user import User
from app.services.providers.embeddings import MockEmbeddingProvider
from app.services.rag.pipeline import chunk_and_embed_document

SAMPLE_DOC_PATH = Path(__file__).resolve().parents[2] / "sample_data" / "rag_reliability_notes.md"


async def run_seed(*, use_mock: bool = False) -> None:
    settings = get_settings()
    async with AsyncSessionLocal() as db:
        email = "demo@ragworkbench.local"
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            user = User(
                email=email,
                password_hash=hash_password("DemoPass!2026"),
                full_name="Demo Researcher",
                is_active=True,
            )
            db.add(user)
            await db.commit()
            await db.refresh(user)

        raw_text = SAMPLE_DOC_PATH.read_text(encoding="utf-8")
        sha = hashlib.sha256(raw_text.encode("utf-8")).hexdigest()
        doc = (
            await db.execute(
                select(Document).where(Document.user_id == user.id, Document.sha256 == sha)
            )
        ).scalar_one_or_none()

        if doc is None:
            doc = Document(
                user_id=user.id,
                title="RAG Reliability Reference Notes",
                filename="rag_reliability_notes.md",
                mime_type="text/markdown",
                file_size_bytes=len(raw_text.encode("utf-8")),
                sha256=sha,
                raw_text=raw_text,
                chunk_strategy="recursive",
                chunk_size=360,
                chunk_overlap=40,
                status="uploaded",
            )
            db.add(doc)
            await db.commit()
            await db.refresh(doc)

            emb = MockEmbeddingProvider(dim=settings.embedding_dim) if use_mock else None
            await chunk_and_embed_document(
                db,
                document=doc,
                strategy="recursive",
                chunk_size=360,
                chunk_overlap=40,
                embedding_provider=emb,
                settings=settings,
            )

        qset = (
            await db.execute(
                select(QuestionSet).where(
                    QuestionSet.user_id == user.id,
                    QuestionSet.name == "RQ1-RQ5 Sample Evaluation Set",
                )
            )
        ).scalar_one_or_none()
        if qset is None:
            qset = QuestionSet(
                user_id=user.id,
                name="RQ1-RQ5 Sample Evaluation Set",
                description="Starter benchmark covering chunking, hybrid retrieval, reranking, abstention, and judge bias.",
            )
            db.add(qset)
            await db.commit()
            await db.refresh(qset)

            sample_questions = [
                Question(
                    user_id=user.id,
                    question_set_id=qset.id,
                    prompt="How does Hybrid Reciprocal Rank Fusion combine BM25 and dense ranks?",
                    reference_answer="RRF combines both ranked lists using 1 / (60 + rank_bm25) + 1 / (60 + rank_dense).",
                    unanswerable=False,
                    gold_passages=[{"document_id": str(doc.id), "text_snippet": "Reciprocal Rank Fusion", "notes": "Section 2"}],
                    human_faithfulness_label="faithful",
                    human_citation_label="valid",
                ),
                Question(
                    user_id=user.id,
                    question_set_id=qset.id,
                    prompt="What is the exact boiling point of liquid nitrogen in Kelvin?",
                    reference_answer=None,
                    unanswerable=True,
                    gold_passages=[],
                    human_faithfulness_label="faithful",
                    human_citation_label="valid",
                    human_notes="Should abstain because the corpus does not mention cryogenics.",
                ),
            ]
            db.add_all(sample_questions)
            await db.commit()

        existing_study = (
            await db.execute(
                select(ResearchStudy).where(
                    ResearchStudy.user_id == user.id,
                    ResearchStudy.title == "Empirical Evaluation of Reranking & Grounded Faithfulness in RAG",
                )
            )
        ).scalar_one_or_none()
        if existing_study is None:
            db.add(
                ResearchStudy(
                    user_id=user.id,
                    title="Empirical Evaluation of Reranking & Grounded Faithfulness in RAG",
                    authors="Workbench Seed Study",
                    year=2025,
                    venue="RAG Reliability Literature",
                    screening_stage="included",
                    extraction_json={
                        "study_design": "Controlled multi-arm ablation (RQ1-RQ5)",
                        "corpus_dataset": "Domain technical documentation",
                        "chunking_methods": "Fixed, Recursive, Semantic",
                        "retrieval_methods": "BM25, Dense (pgvector), Hybrid (RRF)",
                        "reranking_methods": "Cohere Rerank v3.5, Jina Reranker, LLM Reranker",
                        "evaluation_metrics": "Recall@k, MRR, nDCG, Claim Faithfulness, Judge Agreement",
                        "main_findings": "Cross-encoder reranking lifts MRR/nDCG; order swapping exposes judge position bias.",
                        "limitations": "LLM-judged scores remain estimates and require human label calibration.",
                        "quality_notes": "Reproducible seed entry.",
                    },
                )
            )
            await db.commit()
    print("Seed complete (demo@ragworkbench.local / DemoPass!2026)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mock", action="store_true", help="Use deterministic mock embeddings for offline dev seed")
    args = parser.parse_args()
    asyncio.run(run_seed(use_mock=args.mock))
