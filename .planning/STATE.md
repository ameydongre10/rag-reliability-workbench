# Project State

- **Current Phase:** Phase 1 — Foundation, Database, Migrations & Auth
- **Status:** Built & unit/build-verified; awaiting Docker Desktop (or Neon `DATABASE_URL` in `.env`) to run live Postgres/pgvector migrations and auth integration tests before committing Phase 1.
- **Completed:**
  - Monorepo scaffold: `docker-compose.yml`, `.env.example`, `.gitignore`, `apps/api` (pinned `requirements.txt` & `requirements-dev.txt`), `apps/web` (pinned `package.json` & `package-lock.json`).
  - Driver note: Switched async driver from `psycopg[binary]` to `asyncpg` because Windows Application Control blocks `psycopg_binary`'s `libpq.dll` on this host; `asyncpg` supports both local Docker Postgres and Neon (`ssl=require`).
  - Implemented all 10 ORM models + Alembic migration `0001_initial_schema.py` (`pgvector` + HNSW + GIN indexes).
  - Implemented Argon2id password hashing, JWT auth (`/auth/register`, `/auth/login`, `/auth/me`), rate limiting, CORS, and `/health`.
  - Built Swiss Modernist Next.js shell (`#F7F7F5` light / slate dark, `IBM Plex Sans` + `IBM Plex Mono`, `BackendStatusBanner` polling `/health` with Render wake-up state, `/login`, `/register`, `/workbench`).
- **Checks Passed:**
  - `ruff check app tests alembic`: passed
  - `pytest tests/test_security_unit.py -v`: 4/4 passed
  - `alembic upgrade head --sql`: exit 0
  - `npm run lint`, `npm run typecheck`, `npm run build` (`apps/web`): passed (Next.js 15.5.31)
- **Pending for Phase 1 Gate:**
  - Live `docker compose up -d` + `alembic upgrade head` + `pytest tests/test_auth_and_health.py` (requires Docker Desktop running on Windows, or `DATABASE_URL` in `.env`).
