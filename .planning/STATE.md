# Project State

- **Current Phase:** Phase 3 — Experiments & Evaluation (RQ1–RQ5)
- **Status:** Built & unit/lint-verified; awaiting Next.js build completion before commit (live DB integration tests pending Docker/Neon)
- **Checks Passed (Phase 3):**
  - `ruff check app tests alembic`: passed
  - `pytest` unit tests (`test_security_unit.py`, `test_core_rag_unit.py`, `test_experiments_unit.py`): 14/14 passed
  - `apps/web` `npm run lint`: passed
- **Pending Live Checks:**
  - `test_auth_and_health.py`, `test_core_rag_api.py`, `test_experiments_api.py` (requires Postgres + `pgvector`)
