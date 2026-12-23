export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface HealthResponse {
  status: string;
  environment: string;
  database: {
    connected: boolean;
    pgvector_version: string | null;
  };
  providers: {
    llm: { provider: string; model: string; configured: boolean };
    embedding: { provider: string; model: string; dim: number; configured: boolean };
    reranker: {
      default_provider: string;
      cohere_model: string;
      cohere_configured: boolean;
      jina_model: string;
      jina_configured: boolean;
    };
    judge: { provider: string; model: string; configured: boolean };
  };
}

export type ChunkStrategy = "fixed" | "recursive" | "semantic";
export type RetrievalMode = "bm25" | "dense" | "hybrid";
export type RerankerMode = "cohere" | "jina" | "llm" | "none";

export interface DocumentSummary {
  id: string;
  title: string;
  filename: string;
  mime_type: string;
  file_size_bytes: number;
  chunk_strategy: ChunkStrategy;
  chunk_size: number;
  chunk_overlap: number;
  embedding_provider: string;
  embedding_model: string;
  embedding_dim: number;
  status: string;
  error_message: string | null;
  chunk_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentChunk {
  id: string;
  chunk_index: number;
  content: string;
  token_count: number;
  char_start: number;
  char_end: number;
  metadata_json: Record<string, unknown>;
}

export interface DocumentDetail extends DocumentSummary {
  raw_text_preview: string;
  chunks: DocumentChunk[];
}

export interface CandidateTrace {
  chunk_id: string;
  document_id: string;
  document_title: string;
  chunk_index: number;
  content: string;
  pre_rank: number;
  pre_score: number;
  bm25_score: number | null;
  dense_score: number | null;
  rrf_score: number | null;
  post_rank: number | null;
  post_score: number | null;
  rank_delta: number | null;
  kept: boolean;
}

export interface RagQueryResponse {
  query_id: string | null;
  question: string;
  retrieval_mode: string;
  reranker_mode: string;
  top_n: number;
  top_k: number;
  answer: string;
  abstained: boolean;
  abstention_reason: string | null;
  cited_chunk_ids: string[];
  candidates_trace: CandidateTrace[];
  llm_provider: string;
  llm_model: string;
  rerank_provider: string | null;
  rerank_model: string | null;
  latency_ms: {
    retrieval?: number;
    rerank?: number;
    generation?: number;
    total?: number;
  };
  token_usage: {
    input_tokens?: number;
    output_tokens?: number;
  };
  created_at?: string | null;
}

export interface RagHistoryItem {
  id: string;
  question: string;
  retrieval_mode: string;
  reranker_mode: string;
  top_n: number;
  top_k: number;
  answer: string;
  abstained: boolean;
  cited_chunk_ids: string[];
  llm_provider: string;
  llm_model: string;
  rerank_provider: string | null;
  rerank_model: string | null;
  latency_ms: Record<string, number>;
  token_usage: Record<string, number>;
  created_at: string;
}
