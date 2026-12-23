# Phase 0 Architecture, Schema, API & Pages Specification

## 1. Repository & Monorepo Layout
```text
d:\rag reranking\
├── .planning/                  # GSD planning, phase plans, verifications
├── apps/
│   ├── api/                    # FastAPI backend (deployed on Render)
│   │   ├── alembic/            # Alembic migrations + env.py
│   │   ├── app/
│   │   │   ├── api/v1/         # Route handlers (auth, health, documents, query, question_sets, experiments, studies)
│   │   │   ├── core/           # Config, security (JWT, password hashing), rate limiter, logging
│   │   │   ├── db/             # Async engine/session (psycopg3 + pgvector), base models
│   │   │   ├── models/         # SQLAlchemy ORM models
│   │   │   ├── schemas/        # Pydantic v2 request/response schemas
│   │   │   ├── services/
│   │   │   │   ├── chunking/   # fixed, recursive, semantic (API-batched)
│   │   │   │   ├── extraction/ # PDF, TXT, MD streaming extractors
│   │   │   │   ├── providers/  # Gemini LLM, Gemini Embedding (768d), Cohere Rerank, Jina Rerank, Judge
│   │   │   │   ├── retrieval/  # BM25, pgvector dense, RRF hybrid
│   │   │   │   ├── rag/        # Pipeline orchestrator, citation verifier, abstention logic
│   │   │   │   └── experiments/# Resumable job runner, RQ1-RQ5 evaluators, metrics (Recall@k, MRR, nDCG)
│   │   │   └── main.py         # FastAPI app, CORS, lifespan job resumer
│   │   ├── tests/              # pytest suite (unit + API + mock provider tests)
│   │   ├── alembic.ini
│   │   ├── requirements.in
│   │   └── requirements.txt    # Pinned lockfile (`pip-compile` / exact == pins)
│   └── web/                    # Next.js App Router + TypeScript + Tailwind (deployed on Vercel)
│       ├── src/
│       │   ├── app/            # App Router pages
│       │   ├── components/     # Swiss Modernist UI primitives, tables, telemetry badges
│       │   ├── lib/            # Direct-to-backend API client, wake-up poller, auth store
│       │   └── types/          # Strict TS API contracts
│       ├── package.json        # Pinned versions
│       ├── package-lock.json
│       └── vercel.json
├── docker-compose.yml          # Local PostgreSQL 16 + pgvector (`pgvector/pgvector:pg16`)
├── render.yaml                 # Render Blueprint for FastAPI web service
├── .env.example                # Documented env vars (no secrets)
└── README.md                   # Architecture + click-by-click Render/Vercel/Neon setup
```

---

## 2. Database Schema (PostgreSQL + pgvector)
All user-owned tables carry `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE` and indexed `(user_id, ...)` lookups.
`pgvector` extension enabled in initial migration (`CREATE EXTENSION IF NOT EXISTS vector;`).

1. **`users`**
   - `id` (UUID PK), `email` (VARCHAR unique, indexed), `password_hash` (TEXT), `full_name` (VARCHAR), `is_active` (BOOL), `created_at` (TIMESTAMPTZ).
2. **`documents`**
   - `id` (UUID PK), `user_id` (UUID FK), `title` (VARCHAR), `filename` (VARCHAR), `mime_type` (VARCHAR), `file_size_bytes` (INT), `sha256` (CHAR(64)), `raw_text` (TEXT), `chunk_strategy` (ENUM: `fixed|recursive|semantic`), `chunk_size` (INT), `chunk_overlap` (INT), `embedding_provider` (VARCHAR), `embedding_model` (VARCHAR), `embedding_dim` (INT default 768), `status` (ENUM: `uploaded|processing|ready|failed`), `error_message` (TEXT nullable), `created_at`, `updated_at`.
3. **`document_chunks`**
   - `id` (UUID PK), `user_id` (UUID FK), `document_id` (UUID FK ON DELETE CASCADE), `chunk_index` (INT), `content` (TEXT), `token_count` (INT), `char_start` (INT), `char_end` (INT), `metadata_json` (JSONB), `tsv` (`TSVECTOR` generated/updated for Postgres search + BM25 corpus stats), `embedding` (`VECTOR(768)`), `created_at`.
   - Indexes: `HNSW` or `IVFFlat` cosine index on `embedding` (`vector_cosine_ops`), GIN index on `tsv`, B-tree on `(document_id, chunk_index)`.
4. **`rag_queries`** (Interactive Query Workbench history)
   - `id` (UUID PK), `user_id` (UUID FK), `document_ids` (JSONB array of UUIDs), `question` (TEXT), `retrieval_mode` (ENUM: `bm25|dense|hybrid`), `chunk_strategy_filter` (VARCHAR nullable), `top_n` (INT), `top_k` (INT), `reranker_mode` (ENUM: `cohere|jina|llm|none`), `answer` (TEXT), `abstained` (BOOL), `abstention_reason` (TEXT nullable), `cited_chunk_ids` (JSONB), `llm_provider` (VARCHAR), `llm_model` (VARCHAR), `rerank_provider` (VARCHAR nullable), `rerank_model` (VARCHAR nullable), `latency_ms` (JSONB: `{retrieval, rerank, generation, total}`), `token_usage` (JSONB: `{input_tokens, output_tokens}`), `candidates_trace` (JSONB: list of `{chunk_id, document_id, pre_rank, pre_score, bm25_score, dense_score, rrf_score, post_rank, post_score, rank_delta, kept}`), `error_message` (TEXT nullable), `created_at`.
5. **`question_sets`**
   - `id` (UUID PK), `user_id` (UUID FK), `name` (VARCHAR), `description` (TEXT), `created_at`, `updated_at`.
6. **`questions`**
   - `id` (UUID PK), `user_id` (UUID FK), `question_set_id` (UUID FK ON DELETE CASCADE), `prompt` (TEXT), `reference_answer` (TEXT nullable), `unanswerable` (BOOL default false), `gold_chunk_ids` (JSONB array of UUIDs), `gold_passages` (JSONB array of `{document_id, text_snippet, notes}`), `human_faithfulness_label` (ENUM nullable: `faithful|unfaithful|partial`), `human_citation_label` (ENUM nullable: `valid|invalid|missing`), `human_notes` (TEXT nullable), `created_at`, `updated_at`.
7. **`experiments`**
   - `id` (UUID PK), `user_id` (UUID FK), `question_set_id` (UUID FK), `name` (VARCHAR), `rq_type` (ENUM: `rq1_chunking_rerank|rq2_retrieval_modes|rq3_faithfulness_human|rq4_closed_book_vs_rag|rq5_judge_bias|custom`), `config_json` (JSONB: matrix of retrieval modes, rerankers, chunk strategies, top_n, top_k, judge flags: `swap_order`, `strip_markdown`), `status` (ENUM: `queued|running|paused|completed|failed`), `total_items` (INT), `completed_items` (INT), `error_message` (TEXT nullable), `summary_metrics_json` (JSONB), `started_at`, `completed_at`, `created_at`, `updated_at`.
8. **`experiment_runs`** (Individual variant/arm in an experiment, e.g., `hybrid + cohere` vs `bm25 + none`)
   - `id` (UUID PK), `user_id` (UUID FK), `experiment_id` (UUID FK ON DELETE CASCADE), `arm_label` (VARCHAR), `config_json` (JSONB), `metrics_json` (JSONB: `recall_at_k`, `mrr`, `ndcg`, `avg_correctness_estimate`, `avg_faithfulness_estimate`, `human_agreement`, `avg_latency_ms`, `total_tokens`), `status` (ENUM), `created_at`.
9. **`experiment_results`** (Checkpoint unit — one per `(experiment_run_id, question_id)`)
   - `id` (UUID PK), `user_id` (UUID FK), `experiment_id` (UUID FK ON DELETE CASCADE), `experiment_run_id` (UUID FK ON DELETE CASCADE), `question_id` (UUID FK), `status` (ENUM: `pending|completed|failed`), `mode` (VARCHAR: `rag|closed_book`), `answer` (TEXT), `abstained` (BOOL), `cited_chunk_ids` (JSONB), `candidates_trace` (JSONB), `retrieval_metrics` (JSONB: `recall_at_k`, `mrr`, `ndcg`), `claim_checks` (JSONB: list of `{claim, supported, cited_chunk_ids, reason}`), `faithfulness_score_estimate` (FLOAT nullable), `correctness_score_estimate` (FLOAT nullable), `needs_no_retrieval_flag` (BOOL nullable), `judge_bias_trace` (JSONB nullable: `{order_ab, order_ba, position_consistent, raw_score, stripped_md_score, md_agreement}`), `provider_meta` (JSONB), `latency_ms` (JSONB), `token_usage` (JSONB), `error_message` (TEXT nullable), `created_at`, `updated_at`.
10. **`research_studies`** (Phase 4 Research Study Manager)
    - `id` (UUID PK), `user_id` (UUID FK), `title` (VARCHAR), `authors` (TEXT), `year` (INT nullable), `venue` (VARCHAR nullable), `doi_or_url` (VARCHAR nullable), `abstract` (TEXT nullable), `screening_stage` (ENUM: `identified|title_abstract|full_text|included|excluded`), `exclusion_reason` (VARCHAR nullable), `screening_notes` (TEXT nullable), `extraction_json` (JSONB: `{study_design, corpus_dataset, chunking_methods, retrieval_methods, reranking_methods, evaluation_metrics, main_findings, limitations, quality_notes}`), `created_at`, `updated_at`.

---

## 3. Backend REST API List (`/api/v1`)
All endpoints except `/health`, `/auth/register`, and `/auth/login` require valid Bearer JWT auth and filter strictly by `current_user.id`.

### System & Auth
- `GET /health` — DB + pgvector ping, active provider/model config (no secrets).
- `POST /api/v1/auth/register` — Create user (hashed password, rate-limited).
- `POST /api/v1/auth/login` — Issue JWT access token (rate-limited).
- `GET /api/v1/auth/me` — Current user profile + active provider settings.

### Documents & Chunks
- `POST /api/v1/documents` — Direct multipart upload (PDF/TXT/MD) + chunk params (`strategy`, `chunk_size`, `chunk_overlap`), extracts, chunks, batches Gemini 768d embeddings, persists.
- `GET /api/v1/documents` — List user's documents (with chunk count & status).
- `GET /api/v1/documents/{doc_id}` — Document details + chunks (paginated).
- `PATCH /api/v1/documents/{doc_id}` — Update title or re-chunk/re-embed with new `chunk_strategy` / `chunk_size` / `chunk_overlap`.
- `DELETE /api/v1/documents/{doc_id}` — Delete document and cascade chunks.

### Core RAG Query Workbench
- `POST /api/v1/rag/query` — Execute `retrieve -> rerank -> cited answer` (returns answer, abstention flag, citations, pre/post rerank trace, provider/model metadata, latency, token usage).
- `GET /api/v1/rag/history` — List past interactive RAG queries.
- `GET /api/v1/rag/history/{query_id}` — Detailed trace of one query.

### Question Sets & Questions (with Gold Passage Labeling)
- `GET /api/v1/question-sets` / `POST /api/v1/question-sets`
- `GET /api/v1/question-sets/{set_id}` / `PATCH /api/v1/question-sets/{set_id}` / `DELETE /api/v1/question-sets/{set_id}`
- `POST /api/v1/question-sets/{set_id}/questions` — Create question + gold chunk IDs / gold passages / human labels.
- `PATCH /api/v1/questions/{question_id}` — Update question, gold chunks, or human faithfulness/citation labels.
- `DELETE /api/v1/questions/{question_id}` — Delete question.

### Experiments (RQ1–RQ5, Resumable Jobs, Comparison, CSV)
- `GET /api/v1/experiments` — List experiments with progress (`completed_items / total_items`) and status.
- `POST /api/v1/experiments` — Create & enqueue resumable experiment job (RQ1–RQ5 or custom matrix).
- `GET /api/v1/experiments/{exp_id}` — Full experiment details, arms, metrics, and item results.
- `PATCH /api/v1/experiments/{exp_id}` — Rename or pause/update metadata.
- `POST /api/v1/experiments/{exp_id}/resume` — Resume an interrupted/paused/failed experiment from last checkpoint.
- `DELETE /api/v1/experiments/{exp_id}` — Delete experiment and cascade runs/results.
- `GET /api/v1/experiments/{exp_id}/export.csv` — RFC-4180 formula-safe CSV export of all run results & metrics.
- `GET /api/v1/experiments/compare?ids=...` — Side-by-side comparison payload across experiments/arms.

### Research Study Manager (Phase 4)
- `GET /api/v1/studies` / `POST /api/v1/studies`
- `GET /api/v1/studies/{study_id}` / `PATCH /api/v1/studies/{study_id}` (screening stage + extraction fields) / `DELETE /api/v1/studies/{study_id}`
- `GET /api/v1/studies/export.csv` — Export screened & extracted study matrix to CSV.

---

## 4. Next.js Pages & Swiss Modernist UI Architecture (`apps/web`)
Top-bar persistent **Backend Status Indicator** (polls `/health`; displays explicit `Waking up Render backend…` state with elapsed timer during cold starts) + **Light (`#F7F7F5`) / Dark (Slate) Theme Toggle** + **Auth Session Menu**.

1. `/login` & `/register` — Minimalist Swiss grid authentication screens.
2. `/` (or `/workbench`) — **Core RAG Query Workbench**:
   - Left/Top control rail: Document scope selector, Retrieval mode (`BM25` | `Dense` | `Hybrid RRF`), `top_n`, Reranker (`Cohere` | `Jina` | `LLM` | `None`), `top_k`.
   - Answer & Citations panel: Shows provider/model telemetry bar, explicit **ABSTAINED** banner (icon + label + color) when evidence is insufficient, clickable `[chunk:...]` citation chips.
   - Pre/Post Rerank Telemetry Table: Monospace `tabular-nums` table showing every candidate chunk's `Pre-Rank`, `Pre-Score`, `Post-Rank`, `Post-Score`, and `Rank Delta` (`↑ +N`, `↓ -N`, `= 0` with icon + label + color), plus expandable chunk text.
3. `/documents` — **Document & Chunking Studio**:
   - Direct-to-Render multipart upload with `chunk_strategy` (`fixed`/`recursive`/`semantic`), `chunk_size`, `chunk_overlap`, re-chunking modal, chunk inspector drawer, and delete.
4. `/question-sets` & `/question-sets/[id]` — **Question Sets & Gold Passage Labeling**:
   - CRUD for question sets and questions; interactive chunk search/picker to attach `gold_chunk_ids`, `gold_passages`, `unanswerable` flag, and RQ3 human labels (`human_faithfulness_label`, `human_citation_label`).
5. `/experiments` & `/experiments/[id]` — **RQ1–RQ5 Experiment Matrix, Resumable Runner & Comparison**:
   - Preset builders for **RQ1** (Chunkers × Rerank Off/On), **RQ2** (BM25 vs Dense vs Hybrid), **RQ3** (Claim-level faithfulness & human agreement), **RQ4** (Closed-book vs RAG + `needs_no_retrieval` flag), **RQ5** (Judge order-swap & Markdown-strip agreement).
   - Live progress bar with **Resume Job** button, dense comparison tables (`Recall@k`, `MRR`, `nDCG`, `Latency`, `Tokens`, and clearly badged **`LLM Estimate`** scores), side-by-side arm diff view, and **Export CSV**.
6. `/studies` — **Research Study Manager**:
   - Full CRUD, screening pipeline filter tabs (`Identified`, `Title/Abstract`, `Full Text`, `Included`, `Excluded`), inline/drawer Data Extraction form, and CSV export.
7. `/history` — **Query Run History**:
   - Filterable audit log of interactive RAG queries with side-by-side trace inspection.
