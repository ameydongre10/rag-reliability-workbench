# Requirements — RAG Reliability Workbench

## 1. Foundation, Auth & Multi-Tenant Isolation (Phase 1)
- **REQ-F01:** Monorepo with pinned dependencies and lockfiles (`apps/api`, `apps/web`, `docker-compose.yml`).
- **REQ-F02:** PostgreSQL + `pgvector` schema managed exclusively via Alembic migrations (tested on local Docker pgvector first, Neon-compatible).
- **REQ-F03:** User registration & login with Argon2/bcrypt hashed passwords, JWT/HTTP-only or Bearer session auth, and rate-limited auth endpoints.
- **REQ-F04:** Strict per-user data isolation (`user_id` ownership enforced on every query and mutation; cross-user access returns `403`/`404`).
- **REQ-F05:** Backend-only API keys (`GEMINI_API_KEY`, `COHERE_API_KEY`, `JINA_API_KEY`, `JUDGE_API_KEY`); never exposed to the browser, never committed or logged.
- **REQ-F06:** `/health` endpoint returning DB connectivity, pgvector extension status, and active provider configuration metadata (names/models only, never keys).
- **REQ-F07:** Frontend global backend wake-up monitor handling Render free-tier cold starts (`30–60s` waking-up state with retry/progress banner).

## 2. Core RAG Pipeline (Phase 2)
- **REQ-R01:** Document upload & parsing for **PDF** (`pypdf` / `pymupdf` lightweight streaming), **TXT**, and **MD** with file size/MIME/extension validation; browser uploads directly to FastAPI.
- **REQ-R02:** Zero local disk persistence on Render: parse uploaded stream in memory (bounded to 512 MB RAM limits) and store extracted text + metadata in Postgres.
- **REQ-R03:** Three configurable chunkers with adjustable `chunk_size` and `chunk_overlap`:
  - `fixed` (token/char window + overlap)
  - `recursive` (markdown/paragraph/sentence hierarchical splitting + overlap)
  - `semantic` (sentence grouping via lightweight embedding similarity breakpoints using the Gemini embedding API in batches—zero local models)
- **REQ-R04:** Batched Gemini embedding (`gemini-embedding-001`, `output_dimensionality=768`, L2-normalized) with exponential backoff on `429` / transient errors and rate-limit awareness.
- **REQ-R05:** Three retrieval modes with adjustable `top_n`:
  - `bm25` (real BM25 scoring over document/corpus chunks using tokenized term statistics / Postgres + deterministic BM25 scorer)
  - `dense` (pgvector cosine similarity search `<=>` over `vector(768)`)
  - `hybrid` (Reciprocal Rank Fusion: `1 / (k + rank_bm25) + 1 / (k + rank_dense)`)
- **REQ-R06:** Reranking stage (retrieve `top_n`, keep `top_k`):
  - `cohere` (real Cohere Rerank API via `ClientV2`)
  - `jina` (real Jina Reranker API adapter via `httpx`)
  - `llm` (LLM-based listwise/pointwise reranker via configured LLM)
  - `none` (comparison baseline only)
- **REQ-R07:** Traceability: persist and display each candidate chunk's **pre-rerank rank & score** and **post-rerank rank, score & rank delta** (`+Δ` / `-Δ` / `=`).
- **REQ-R08:** Grounded answer generation:
  - Uses ONLY retrieved context (`top_k` chunks).
  - Cites exact chunk IDs (e.g., `[chunk:<id>]`) inline and in structured citation records.
  - **Abstains** explicitly (`abstained=true`) when retrieved evidence is insufficient to answer the question.
- **REQ-R09:** Provider transparency & strict error policy: return `provider`, `model`, `reranker_provider`, `reranker_model`, latency breakdown, and token usage on every query; surface provider errors clearly without silent fallback.

## 3. Question Sets, Gold Labeling & Experiments RQ1–RQ5 (Phase 3)
- **REQ-E01:** Full CRUD for Question Sets and Questions, including **gold chunk / gold passage labeling** UI & API (so retrieval Recall@k, MRR, nDCG are computed against ground truth).
- **REQ-E02:** Resumable Experiment Job Engine:
  - Experiment runs and individual item checkpoints saved in Postgres.
  - On backend restart/crash, unfinished (`pending`/`running`) jobs automatically resume from the last completed item on startup or explicit resume trigger without losing completed items.
  - Respects API rate limits via batched execution and backoff.
- **REQ-E03:** Experiment Configurations & RQ1–RQ5 Support:
  - **RQ1 (Chunkers & Reranking):** Matrix over chunker (`fixed`, `recursive`, `semantic`) × reranker (`off`/`on`), measuring retrieval quality, latency, and token/API cost.
  - **RQ2 (Retrieval Modes):** Compare `bm25`, `dense`, and `hybrid` (RRF) on the same question set, with reranking off and on.
  - **RQ3 (Claim-Level Faithfulness & Citations):** Extract atomic claims from generated answers, verify claim support & citation validity against cited chunks, and compare against **human labels** (precision/recall/agreement/confusion matrix).
  - **RQ4 (Closed-Book vs RAG):** Run every question both without context (`closed_book`) and with RAG (`rag`), and flag answers where closed-book already answers correctly without retrieval (`needs_no_retrieval` flag).
  - **RQ5 (LLM Judge Bias Controls):** Run configurable judge with **answer-order swapping** (A/B vs B/A position consistency) and **Markdown stripping** (formatted vs plain text), reporting raw vs bias-controlled agreement rates.
- **REQ-E04:** Metrics Suite:
  - Deterministic retrieval metrics: `Recall@k`, `MRR`, `nDCG@k`.
  - Generation & evaluation metrics: `answer_correctness`, `faithfulness` (claim-level + judge), `citation_precision/recall`, `latency_ms` (retrieval, rerank, generation, total), `input_tokens`, `output_tokens`.
  - Every LLM-judged metric is explicitly labeled **"LLM Estimate"** in API payloads, UI tables, and CSV exports.
- **REQ-E05:** Run history, side-by-side comparison view, and **CSV export** (including RFC-4180 formula-injection neutralization).

## 4. Research Study Manager (Phase 4)
- **REQ-S01:** Full CRUD for Research Studies (literature/experiment corpus tracking).
- **REQ-S02:** Two-stage screening workflow (`identified` → `title_abstract_screened` → `full_text_screened` → `included` / `excluded`) with inclusion/exclusion reason codes and reviewer notes.
- **REQ-S03:** Structured Data Extraction form & table per included study (e.g., paper metadata, dataset/corpus, chunking/retrieval/reranker methods evaluated, baselines, metrics reported, key findings, limitations) + CSV export.

## 5. Polish, Security & Deployment Readiness (Phase 5)
- **REQ-D01:** Security hardening: upload size/type checks, CORS allowlist, per-route rate limiting (`slowapi` or equivalent), sanitized error responses, formula-safe CSV export.
- **REQ-D02:** Swiss Modernist / Scientific Precision UI polish across desktop and mobile, WCAG AA contrast, keyboard navigation, accessible labels+icons+colors for deltas/abstentions/flags, `#F7F7F5` light & slate dark mode toggle.
- **REQ-D03:** Complete deployment artifacts: `render.yaml`, `vercel.json` / Vercel settings doc, `.env.example`, Alembic migrations, idempotent seed script/sample data, and step-by-step `README.md`.
- **REQ-D04:** All 8 Acceptance Tests verified; unit, integration, lint, typecheck, and production build checks passing cleanly.
