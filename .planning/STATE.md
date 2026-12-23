# Project State

- **Current Phase:** Phase 2 — Core RAG Pipeline
- **Status:** Built & unit/build-verified (pending live Postgres + API keys for live integration tests)
- **Checks Passed (Phase 2):**
  - `ruff check app tests alembic`: passed
  - `pytest tests/test_security_unit.py tests/test_core_rag_unit.py`: 10/10 passed
  - `apps/web` `npm run lint`: passed
- **Pending Live Checks:**
  - `test_auth_and_health.py` and `test_core_rag_api.py` require running Docker Postgres + `pgvector` (or Neon `DATABASE_URL`)
  - Live Gemini, Cohere, and Jina API calls require keys in `.env`
