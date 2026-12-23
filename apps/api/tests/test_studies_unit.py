import pytest
from pydantic import ValidationError

from app.schemas.studies import StudyCreateRequest, StudyExtractionData, StudyUpdateRequest


def test_study_schemas_validation_and_extraction_defaults() -> None:
    req = StudyCreateRequest(
        title="Evaluating Reranking and Faithfulness in RAG",
        authors="Doe et al.",
        year=2025,
        screening_stage="title_abstract",
        extraction_json=StudyExtractionData(
            study_design="Empirical ablation",
            retrieval_methods="BM25, Dense, RRF",
            reranking_methods="Cohere Rerank v3.5",
        ),
    )
    assert req.screening_stage == "title_abstract"
    assert req.extraction_json.reranking_methods == "Cohere Rerank v3.5"

    upd = StudyUpdateRequest(screening_stage="included", screening_notes="Meets inclusion criteria")
    assert upd.screening_stage == "included"

    with pytest.raises(ValidationError):
        StudyCreateRequest(title="Bad stage", screening_stage="invalid_stage")  # type: ignore[arg-type]
