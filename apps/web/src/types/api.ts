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
      configured_mode?: string;
      default_provider: string;
      cohere_model: string;
      cohere_configured: boolean;
      jina_model: string;
      jina_configured: boolean;
      llm_configured?: boolean;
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

export interface GoldPassage {
  document_id: string | null;
  text_snippet: string;
  notes: string;
}

export type HumanFaithfulnessLabel = "faithful" | "unfaithful" | "partial";
export type HumanCitationLabel = "valid" | "invalid" | "missing";

export interface QuestionItem {
  id: string;
  question_set_id: string;
  prompt: string;
  reference_answer: string | null;
  unanswerable: boolean;
  gold_chunk_ids: string[];
  gold_passages: GoldPassage[];
  human_faithfulness_label: HumanFaithfulnessLabel | null;
  human_citation_label: HumanCitationLabel | null;
  human_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuestionSetSummary {
  id: string;
  name: string;
  description: string;
  question_count: number;
  created_at: string;
  updated_at: string;
}

export interface QuestionSetDetail extends QuestionSetSummary {
  questions: QuestionItem[];
}

export type RQType =
  | "rq1_chunking_rerank"
  | "rq2_retrieval_modes"
  | "rq3_faithfulness_human"
  | "rq4_closed_book_vs_rag"
  | "rq5_judge_bias"
  | "custom";

export interface ExperimentRun {
  id: string;
  arm_label: string;
  config_json: Record<string, unknown>;
  metrics_json: Record<string, number | boolean | null>;
  status: string;
  created_at: string;
}

export interface ExperimentResult {
  id: string;
  experiment_run_id: string;
  question_id: string;
  status: string;
  mode: string;
  answer: string;
  abstained: boolean;
  cited_chunk_ids: string[];
  candidates_trace: CandidateTrace[];
  retrieval_metrics: Record<string, number | null>;
  claim_checks: Array<{
    claim: string;
    supported: boolean;
    cited_chunk_ids: string[];
    reason: string;
  }>;
  faithfulness_score_estimate: number | null;
  correctness_score_estimate: number | null;
  needs_no_retrieval_flag: boolean | null;
  judge_bias_trace: Record<string, unknown> | null;
  provider_meta: Record<string, unknown>;
  latency_ms: Record<string, number>;
  token_usage: Record<string, number>;
  error_message: string | null;
  created_at: string;
}

export interface ExperimentSummary {
  id: string;
  question_set_id: string;
  name: string;
  rq_type: RQType;
  config_json: Record<string, unknown>;
  status: string;
  total_items: number;
  completed_items: number;
  error_message: string | null;
  summary_metrics_json: Record<string, unknown>;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExperimentDetail extends ExperimentSummary {
  runs: ExperimentRun[];
  results: ExperimentResult[];
}

export type ScreeningStage =
  | "identified"
  | "title_abstract"
  | "full_text"
  | "included"
  | "excluded";

export interface StudyExtractionData {
  study_design: string;
  corpus_dataset: string;
  chunking_methods: string;
  retrieval_methods: string;
  reranking_methods: string;
  evaluation_metrics: string;
  main_findings: string;
  limitations: string;
  quality_notes: string;
}

export interface ResearchStudy {
  id: string;
  title: string;
  authors: string;
  year: number | null;
  venue: string | null;
  doi_or_url: string | null;
  abstract: string | null;
  screening_stage: ScreeningStage;
  exclusion_reason: string | null;
  screening_notes: string | null;
  extraction_json: StudyExtractionData;
  created_at: string;
  updated_at: string;
}
