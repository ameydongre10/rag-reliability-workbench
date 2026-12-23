# Empirical Notes on Retrieval-Augmented Generation Reliability

## 1. Chunking Strategies and Retrieval Granularity (RQ1)
Fixed-size window chunking preserves uniform token budgets but can split definitions mid-sentence. Recursive character chunking respects Markdown headings and paragraph boundaries, reducing broken context spans. Semantic chunking groups adjacent sentences using embedding cosine similarity breakpoints, keeping topically coherent passages together at the cost of extra embedding calls during ingestion.

## 2. Lexical, Dense, and Hybrid Fusion Retrieval (RQ2)
BM25 excels at exact lexical anchors such as model identifiers, error codes, and proper nouns. Dense pgvector cosine retrieval captures paraphrases and conceptual similarity across 768-dimensional normalized embeddings. Hybrid Reciprocal Rank Fusion (RRF) combines both ranked lists using `1 / (60 + rank_bm25) + 1 / (60 + rank_dense)`, improving recall before reranking.

## 3. Cross-Encoder Reranking and Abstention (RQ3)
First-stage bi-encoders score query and document independently. Cross-encoder rerankers such as Cohere Rerank v3.5 and Jina Reranker jointly attend over query-passage pairs, promoting relevant evidence from lower initial ranks into the top-k context window. Grounded answer generators must cite exact chunk IDs and abstain explicitly when retrieved evidence is insufficient.

## 4. Closed-Book Baselines and LLM Judge Controls (RQ4 & RQ5)
Comparing closed-book parametric answers against RAG isolates questions that genuinely depend on external documents versus questions the base model already answers reliably without retrieval. LLM-as-a-judge evaluations exhibit position bias and formatting sensitivity; swapping candidate/reference order (A/B vs B/A) and stripping Markdown formatting before judging reveals agreement stability, and all judge metrics remain estimates compared against human annotations.
