# Phase 2 Plan: Core RAG Pipeline End-to-End

## Objective
Build and verify the mandatory core pipeline end-to-end:
`upload -> extract text -> chunk -> embed -> store -> retrieve -> rerank -> generate answer with citations`

## Deliverables
1. **Extraction & Chunking**
   - `app/services/extraction/extractor.py`: In-memory stream validation & text extraction for PDF (`pypdf`), TXT, and MD.
   - `app/services/chunking/chunker.py`: `fixed`, `recursive`, and `semantic` (API-batched) chunking with adjustable `chunk_size` and `chunk_overlap`.
2. **Provider Adapters (Zero Silent Fallback)**
   - `app/services/providers/base.py`: `ProviderError` & `retry_with_backoff`.
   - `app/services/providers/embeddings.py`: `GeminiEmbeddingProvider` (`gemini-embedding-001`, 768d, L2-normalized, batched) + test-only `MockEmbeddingProvider`.
   - `app/services/providers/llm.py`: `GeminiLLMProvider` (`gemini-2.5-flash`) + test-only `MockLLMProvider`.
   - `app/services/providers/reranker.py`: `CohereRerankProvider`, `JinaRerankProvider`, `LLMRerankProvider`, `NoneRerankProvider`, + test-only `MockRerankProvider`.
3. **Retrieval & Grounded Generation**
   - `app/services/retrieval/bm25.py`: Okapi BM25 scorer.
   - `app/services/retrieval/retriever.py`: `bm25`, `dense` (pgvector `<=>`), and `hybrid` (Reciprocal Rank Fusion).
   - `app/services/rag/pipeline.py`: `retrieve (top_n) -> rerank (top_k) -> grounded cited answer / abstention`, persisting full pre/post rank & score trace.
4. **API & UI**
   - `POST/GET/PATCH/DELETE /api/v1/documents`, `POST /api/v1/rag/query`, `GET /api/v1/rag/history`.
   - `/documents`, `/workbench`, `/history` in Next.js Swiss Modernist UI.
5. **Verification**
   - Automated unit + mock-backed API tests covering Acceptance Tests 1, 2, and 3 (upload + cited answer, abstention on unanswerable question, rerank rank delta visibility, and strict error propagation when real provider fails or keys are missing).
   - `ruff check`, `pytest`, `npm run lint`, `npm run typecheck`, `npm run build`, and git commit.
