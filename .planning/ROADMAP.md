# Roadmap — RAG Reliability Workbench

## Phase 0: Architecture & Planning (Current)
- **Goal:** Lock requirements, provider strategy, database schema, API endpoints, Next.js pages, and execution roadmap.
- **Deliverables:** `.planning/PROJECT.md`, `.planning/REQUIREMENTS.md`, `.planning/ARCHITECTURE.md`, `.planning/ROADMAP.md`, `.planning/STATE.md`.
- **Gate:** STOP for user approval (and receive attached paper if available for Phase 3/4 alignment).

## Phase 1: Foundation, Database, Migrations & Auth
- **Goal:** Monorepo skeleton, pinned lockfiles, Docker Postgres+pgvector, Alembic migrations, FastAPI `/health`, user auth (hashed passwords + JWT), strict per-user isolation, and Next.js Swiss Modernist shell with Render wake-up banner.
- **Verification:** `pytest` auth & isolation tests, Alembic upgrade/downgrade on Docker pgvector, Next.js lint/typecheck/build, git commit.

## Phase 2: Core RAG Pipeline End-to-End
- **Goal:** Direct-to-backend upload (PDF/TXT/MD), `fixed`/`recursive`/`semantic` chunkers, batched Gemini 768d embeddings, BM25 + Dense + Hybrid RRF retrieval, Cohere/Jina/LLM/None reranking with pre/post rank & score trace, grounded cited answers & abstention, zero silent fallbacks.
- **Verification:** Acceptance Tests 1, 2, 3 (upload + cited answer, abstention on unanswerable query, real/mocked rerank rank changes visible); unit + integration tests; UI smoke test; git commit.

## Phase 3: Experiments & Evaluation (RQ1–RQ5)
- **Goal:** Question sets & gold passage/human label CRUD, resumable DB-backed experiment job runner, RQ1–RQ5 pipelines, deterministic retrieval metrics (`Recall@k`, `MRR`, `nDCG`), claim-level faithfulness vs human labels, closed-book vs RAG flagging, judge order-swap & Markdown-strip agreement, side-by-side comparison, CSV export.
- **Verification:** Acceptance Tests 4, 7 (experiment comparing all 3 retrieval modes with reranking off/on; restart resumes unfinished job with zero data loss); tests + build; git commit.

## Phase 4: Research Study Manager (Screening & Extraction)
- **Goal:** Full CRUD for research studies, multi-stage screening workflow (`identified` → `title_abstract` → `full_text` → `included`/`excluded`), structured data extraction form/table, CSV export.
- **Verification:** Acceptance Test 5 (all CRUD actions work across documents, question sets, questions, experiments, and studies); tests + build; git commit.

## Phase 5: UI Polish, Security Hardening & Deployment Deliverables
- **Goal:** Swiss Modernist audit (light `#F7F7F5` / slate dark, WCAG contrast, keyboard nav, responsive tables), rate limiting, CORS & upload validation hardening, `render.yaml`, `vercel.json`, `.env.example`, sample seed data, Neon migration verification (if Neon URL provided), click-by-click `README.md`.
- **Verification:** Acceptance Tests 6 & 8 (cross-user isolation verified, all pytest + Playwright/UI + lint + typecheck + production builds pass). Mark any missing live API/cloud checks explicitly as "pending".
