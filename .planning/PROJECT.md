# RAG Reliability Workbench

## Vision
A full-stack, research-grade **RAG Reliability Workbench** for evaluating retrieval, chunking, reranking, citation faithfulness, closed-book baselines, and LLM-as-a-judge bias across empirical Research Questions (RQ1–RQ5), paired with a systematic Research Study Manager (screening and data extraction).

## Core Value
Every answer, rank shift, abstention, faithfulness flag, and metric is traceable to real retrieved chunks, real provider/model calls (never silent mock fallbacks in production), and persistent PostgreSQL/pgvector state—designed to operate cleanly under Render's 512 MB free-tier memory limit, cold-start sleep, and Vercel's frontend constraints.

## Stack & Constraints
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, deployed on **Vercel** (`apps/web`).
- **Backend:** FastAPI, SQLAlchemy (async with `psycopg` v3), Alembic, deployed on **Render** (`apps/api`).
- **Database:** PostgreSQL with `pgvector` (`vector(768)` + `tsvector`), verified locally via Docker Postgres + pgvector first, then **Neon Postgres**.
- **Pinning:** Exact pinned dependencies with committed lockfiles (`package-lock.json`, `requirements.lock` / `uv.lock`).
- **Memory & Disk Budget:** Render Free Tier = 512 MB RAM, ephemeral local disk, 15-min inactivity sleep. Zero local ML/embedding/reranker models; all heavy text/vector work uses streaming/batched API calls and persists exclusively in Postgres.
- **Direct Upload:** Browser uploads directly to FastAPI backend (CORS-protected), bypassing Vercel's payload size/timeout limits.

## Provider Matrix (Environment-Variable Driven)
- **LLM (Answer Generation & LLM Rerank):** Google Gemini (`google-genai` SDK, default `gemini-2.5-flash`).
- **Embeddings:** Google Gemini (`gemini-embedding-001`, `output_dimensionality=768`, L2-normalized, `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY` task types).
- **Reranker:**
  - Primary API: **Cohere Rerank** (`cohere.ClientV2`, default `rerank-v3.5`).
  - Alternative API Adapter: **Jina Reranker** (`https://api.jina.ai/v1/rerank`, default `jina-reranker-v3` / `jina-reranker-v2-base-multilingual`).
  - Secondary Option: **LLM-based Reranker** (via configured LLM provider).
  - Baseline Option: `none` (comparison only).
- **Judge:** Separately configurable (`JUDGE_PROVIDER`, `JUDGE_MODEL`, `JUDGE_API_KEY` optional override) so the evaluation judge can differ from the answer generation model.
- **Strict No-Fallback Policy:** Mocks are permitted **only** in automated tests. Production/runtime requests display the exact provider & model used; any API failure surfaces a structured error and never falls back silently.

## Design System: Swiss Modernist / Scientific Precision
- **Modes:** `#F7F7F5` archival off-white light mode and slate dark mode.
- **Surface:** Dense, scannable tables with crisp `1px` rules, `tabular-nums` monospace telemetry, zero decorative 3D or glass effects.
- **Signal Encoding:** Rerank rank deltas (`+Δ` / `-Δ` / `=`), abstentions, and faithfulness flags always combine **text label + SVG icon + semantic color** (accessible, colorblind-safe).
- **LLM Judge Labeling:** All LLM-judged scores explicitly carry an **"LLM Estimate"** badge/label to distinguish them from deterministic retrieval metrics and human labels.

## Paper Grounding Note
At Phase 0 initialization, no paper file was present in `d:\rag reranking`. RQ1–RQ5, metrics, and the Study Manager schema follow the Master Prompt specification and will be aligned with any paper file provided before Phase 3/4 execution.
