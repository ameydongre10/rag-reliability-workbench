# RAG Reliability Workbench

An empirical full-stack workbench for evaluating **RAG chunking, retrieval (BM25 / dense / hybrid RRF), cross-encoder & LLM reranking, grounded citation abstention, RQ1–RQ5 experiments, and systematic research study screening/extraction**.

## Live URLs & Repository
- **Frontend (Vercel):** https://rag-reliability-workbench.vercel.app/workbench
- **Backend API (Render):** https://rag-reliability-workbench-api.onrender.com ([/health](https://rag-reliability-workbench-api.onrender.com/health) · [/docs](https://rag-reliability-workbench-api.onrender.com/docs))
- **GitHub Repository:** https://github.com/ameydongre10/rag-reliability-workbench

## Architecture
- **Frontend (`apps/web`)**: Next.js 15 (App Router), TypeScript, Tailwind CSS (Swiss Modernist / Scientific Precision, ballpoint blue on cool paper, indigo dark mode, yellow only for cited evidence). Deployed on **Vercel**. Uploads go **directly** from the browser to FastAPI (`NEXT_PUBLIC_API_URL`) to bypass Vercel payload/timeout limits.
- **Backend (`apps/api`)**: FastAPI, async SQLAlchemy (`asyncpg`), Alembic, `pgvector` (`vector(768)` + `tsvector`). Deployed on **Render** (`512 MB RAM` budget—zero local ML models, batched embeddings, rate-limit backoff).
- **Database**: PostgreSQL 16 + `pgvector` (local Docker via `docker-compose.yml` first, then **Neon Postgres**).

## Providers (Environment-Variable Driven, Zero Silent Fallback)
- **LLM:** Google Gemini (`gemini-3.5-flash-lite` via `google-genai`)
- **Embeddings:** Google Gemini (`gemini-embedding-001`, `output_dimensionality=768`, L2-normalized)
- **Reranker:** `RERANKER_PROVIDER=auto` automatically selects the highest-priority configured adapter (`cohere` `rerank-v3.5` → `jina` `jina-reranker-v3` → `llm` via Gemini → `none`), while strictly displaying the real provider/model used and surfacing errors without silent fallbacks.
- **Judge:** Independently configurable (`JUDGE_PROVIDER`, `JUDGE_MODEL`, optional `JUDGE_API_KEY`). All LLM-judged metrics are explicitly labeled **LLM Estimate**.

---

## Local Development Setup

### 1. Start Local Postgres + pgvector
```bash
docker compose up -d --wait
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the repo root (and `apps/web/.env.local`) and insert your API keys locally (never commit `.env`):
- `GEMINI_API_KEY`
- `COHERE_API_KEY` (and/or `JINA_API_KEY`)
- `JWT_SECRET_KEY` (generate a random 64-char hex string)

### 3. Run Backend Migrations, Seed Data & API
```bash
cd apps/api
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
python -m pip install -r requirements-dev.txt
alembic upgrade head
python -m app.db.seed            # or `--mock` only for offline dev smoke testing
uvicorn app.main:app --reload --port 8000
```

### 4. Run Frontend
```bash
cd apps/web
npm ci
npm run dev
```
Open `http://localhost:3000`.

### 5. Run Tests, Lint & Builds
```bash
# Backend
cd apps/api
python -m ruff check app tests alembic
python -m pytest -v

# Frontend
cd apps/web
npm run lint
npm run typecheck
npm run build
```

---

## Click-by-Click Production Deployment (Neon + Render + Vercel)

### Step 1: Neon Postgres (`pgvector`)
1. Log in to **Neon Console** → **New Project** → select Postgres 16.
2. Open **SQL Editor** and run:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
3. Click **Connect** on your Neon branch and copy two connection strings:
   - **Pooled connection** (hostname includes `-pooler`) → use for `DATABASE_URL`
   - **Direct connection** (unpooled hostname) → use for `DATABASE_DIRECT_URL` (used by Alembic migrations).

### Step 2: Render Backend (`apps/api`)
1. Push this repository to GitHub/GitLab.
2. In **Render Dashboard** → **New +** → **Blueprint** → select your repository (Render reads `render.yaml` automatically).
   *(Or create a Web Service manually with Root Directory `apps/api`, Build Command `pip install -r requirements.txt`, Start Command `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`, Health Check Path `/health`.)*
3. In Render **Environment** settings, set the `sync: false` secrets:
   - `DATABASE_URL` = your Neon **pooled** connection string
   - `DATABASE_DIRECT_URL` = your Neon **direct** connection string
   - `GEMINI_API_KEY`, `COHERE_API_KEY`, `JINA_API_KEY` (as needed), optional `JUDGE_API_KEY`
   - `CORS_ORIGINS` = `https://rag-reliability-workbench.vercel.app`
4. Deploy and wait until `https://rag-reliability-workbench-api.onrender.com/health` returns `{"status":"ok","database":{"connected":true,"pgvector_version":...}}`.
5. Note: Render's free tier sleeps after 15 minutes of inactivity; the workbench automatically displays a `Waking up the server.` banner while `/health` warms up, and any interrupted experiments resume automatically via FastAPI startup `lifespan`.

### Step 3: Vercel Frontend (`apps/web`)
1. In **Vercel Dashboard** → **Add New… → Project** → import the same repository.
2. Under **Root Directory**, click **Edit** and set it to `apps/web`.
3. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_API_URL` = `https://rag-reliability-workbench-api.onrender.com` (make sure **Build** / Production + Preview environments are checked; no trailing slash).
4. Click **Deploy**.
5. Once deployed, confirm `https://rag-reliability-workbench.vercel.app` is set in Render's `CORS_ORIGINS` environment variable and redeploy Render if needed.
