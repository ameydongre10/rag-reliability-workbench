# Phase 1 Plan: Foundation, Database, Migrations & Authentication

## Objective
Stand up the monorepo foundation (`apps/api` and `apps/web`), PostgreSQL + `pgvector` schema via Alembic, secure user registration/login with strict per-user isolation, `/health` readiness endpoint, and the Swiss Modernist Next.js application shell with a Render cold-start wake-up indicator.

## Deliverables
1. **Infrastructure & Config**
   - `.gitignore`, `.env.example`, `docker-compose.yml` (`pgvector/pgvector:pg16` on port `5433` to avoid colliding with any local Postgres on `5432`).
   - `.venv` in `apps/api` with exact pinned `requirements.txt`.
2. **Backend (`apps/api`)**
   - `app/core/config.py`: Pydantic Settings reading env vars only, never leaking keys in serialization.
   - `app/core/security.py`: Argon2/bcrypt (`passlib` / `argon2-cffi` / `pwdlib` — let's use `pwdlib[argon2]` or `argon2-cffi` + `PyJWT` cleanly without `passlib` Python 3.13 deprecation issues!) password hashing & JWT issue/verify.
   - `app/core/limiter.py`: `slowapi` rate limiting on auth & upload/query routes.
   - `app/db/session.py` & `app/db/base.py`: Async SQLAlchemy engine (`postgresql+psycopg://`, `pool_pre_ping=True`, SSL-ready for Neon).
   - `app/models/`: All 10 SQLAlchemy ORM tables (`User`, `Document`, `DocumentChunk` with `Vector(768)`, `RagQuery`, `QuestionSet`, `Question`, `Experiment`, `ExperimentRun`, `ExperimentResult`, `ResearchStudy`) so the full schema is migrated cleanly from day 1.
   - `alembic/`: Initial migration enabling `pgvector` (`CREATE EXTENSION IF NOT EXISTS vector;`) and creating all tables + HNSW/GIN indexes.
   - `app/api/v1/auth.py`: `/auth/register`, `/auth/login`, `/auth/me`.
   - `app/api/v1/health.py`: `/health` checking DB + pgvector + reporting configured provider/model names (never keys).
   - `tests/`: Automated `pytest` suite covering `/health`, auth register/login, invalid credentials, token validation, and cross-user isolation dependency guard.
3. **Frontend (`apps/web`)**
   - Next.js (App Router, TypeScript, Tailwind CSS) with pinned dependencies and `package-lock.json`.
   - Swiss Modernist / Scientific Precision design tokens (`#F7F7F5` light canvas, slate dark mode, `1px` rules, `IBM Plex Sans` + `IBM Plex Mono` with `tabular-nums`, zero 3D/glass).
   - Persistent top navigation shell + **Render Wake-Up Banner** polling `/health` with elapsed timer and manual retry button.
   - Working `/login`, `/register`, and authenticated `/workbench` shell with sign-out & theme toggle.

## Verification Gate
- `docker compose up -d` & `alembic upgrade head` & `alembic downgrade base` & `alembic upgrade head`.
- `pytest` passes all Phase 1 tests.
- `npm run lint`, `npx tsc --noEmit`, `npm run build` pass in `apps/web`.
- Git commit Phase 1 before starting Phase 2.
