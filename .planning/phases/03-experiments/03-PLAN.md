# Phase 3 Plan: Experiments & Evaluation (RQ1–RQ5)

## Objective
Implement Question Sets with Gold Passage & Human Labeling CRUD, deterministic retrieval metrics (`Recall@k`, `MRR`, `nDCG@k`), RQ1–RQ5 experiment pipelines with an independently configurable Judge, resumable Postgres-checkpointed background jobs, side-by-side comparison, and formula-safe CSV export.

## Deliverables
1. **Question Sets & Gold Labeling**
   - `app/schemas/question_sets.py`, `app/api/v1/question_sets.py`, plus chunk search helper in `documents.py`.
2. **Metrics & RQ1–RQ5 Evaluators**
   - `app/services/experiments/metrics.py`: `Recall@k`, `MRR`, `nDCG@k`, `strip_markdown`, `sanitize_csv_cell`.
   - `app/services/experiments/evaluators.py`: Claim-level faithfulness + citation verification (RQ3), closed-book vs RAG `needs_no_retrieval` detection (RQ4), judge answer-order swapping & Markdown stripping agreement (RQ5), all LLM-judged scores explicitly flagged as estimates.
3. **Resumable Job Runner & Experiments API**
   - `app/services/experiments/runner.py`: Per-item Postgres checkpoints (`ExperimentResult`), startup auto-resume in `app/main.py` lifespan, pause/resume controls.
   - `app/api/v1/experiments.py`: Full CRUD, `/resume`, `/compare`, `/export.csv`.
4. **Frontend Pages**
   - `/question-sets`, `/question-sets/[id]`, `/experiments`, `/experiments/[id]` with Swiss Modernist dense telemetry tables and explicit `LLM Estimate` badges.
5. **Verification**
   - Unit + API tests covering metrics, RQ1–RQ5 evaluators, Acceptance Test 4 (all 3 retrieval modes × rerank off/on), and Acceptance Test 7 (restart resumes unfinished jobs with zero data loss).
