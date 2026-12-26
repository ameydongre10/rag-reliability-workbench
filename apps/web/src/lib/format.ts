import { ApiError } from "@/lib/api";
import type { RerankerMode, RQType, ScreeningStage } from "@/types/api";

export function errorText(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  return err.provider ? `${err.message} (${err.provider}/${err.model || "unknown model"})` : err.message;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "–";
  return ms < 1000 ? `${Math.round(ms)}\u00a0ms` : `${(ms / 1000).toFixed(1)}\u00a0s`;
}

export function formatBytes(bytes: number): string {
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export const RETRIEVAL_LABELS: Record<string, string> = {
  bm25: "BM25 keyword",
  dense: "Dense vector",
  hybrid: "Hybrid (RRF)",
};

export const RERANKER_LABELS: Record<RerankerMode, string> = {
  cohere: "Cohere",
  jina: "Jina",
  llm: "LLM",
  none: "No reranker",
};

export function rerankerLabel(mode: string): string {
  return RERANKER_LABELS[mode as RerankerMode] ?? mode;
}

export const STAGE_LABELS: Record<ScreeningStage, string> = {
  identified: "Identified",
  title_abstract: "Title and abstract",
  full_text: "Full text",
  included: "Included",
  excluded: "Excluded",
};

/** "chunk=fixed | rerank=none" becomes "fixed chunks, no reranker". */
export function armLabel(raw: string): string {
  return raw
    .replace(/chunk=(\w+)/, "$1 chunks")
    .replace("rerank=none", "no reranker")
    .replace(/rerank=(\w+)/, "$1 reranker")
    .replace("closed_book", "closed book")
    .replace("judge_bias", "judge bias")
    .replace(" | ", ", ")
    .replace(/\b(bm25|llm|rag)\b/g, (m) => m.toUpperCase())
    .replace(/^[a-z]/, (m) => m.toUpperCase());
}

/** RQ numbers match the research questions in the README. */
export const RQ_INFO: Record<RQType, { label: string; hint: string }> = {
  rq1_chunking_rerank: {
    label: "Chunking methods (RQ1)",
    hint: "Fixed, recursive and semantic chunks. Needs documents chunked each way.",
  },
  rq2_retrieval_modes: {
    label: "Retrieval modes (RQ2)",
    hint: "BM25 keyword, dense vector and hybrid search.",
  },
  rq3_faithfulness_human: {
    label: "Faithfulness against human labels (RQ3)",
    hint: "How often the judge agrees with your faithfulness labels.",
  },
  rq4_closed_book_vs_rag: {
    label: "With and without retrieval (RQ4)",
    hint: "Finds questions the model can already answer without your documents.",
  },
  rq5_judge_bias: {
    label: "Judge bias (RQ5)",
    hint: "Whether answer order or formatting changes the judge's score.",
  },
  custom: { label: "Single setup", hint: "Hybrid search with the reranker you choose." },
};
