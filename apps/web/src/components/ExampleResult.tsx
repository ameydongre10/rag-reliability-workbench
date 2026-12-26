import React from "react";
import { AnswerView } from "@/components/AnswerView";
import type { CandidateTrace, RagQueryResponse } from "@/types/api";

const passage = (
  n: number,
  chunk_index: number,
  pre_rank: number,
  post_rank: number | null,
  scores: [number, number | null],
  content: string
): CandidateTrace => ({
  chunk_id: `0000000${n}`,
  document_id: "example",
  document_title: "RAG reliability notes",
  chunk_index,
  content,
  pre_rank,
  pre_score: scores[0],
  bm25_score: null,
  dense_score: null,
  rrf_score: null,
  post_rank,
  post_score: scores[1],
  rank_delta: post_rank === null ? null : pre_rank - post_rank,
  kept: post_rank !== null,
});

// Passages quote apps/api/sample_data/rag_reliability_notes.md. Ranks and timings are illustrative.
const EXAMPLE: RagQueryResponse = {
  query_id: null,
  question: "Why rerank after hybrid retrieval?",
  retrieval_mode: "hybrid",
  reranker_mode: "cohere",
  top_n: 3,
  top_k: 2,
  answer:
    "First-stage retrieval scores the query and each document separately, so relevant evidence can rank low. A cross-encoder reads both together and moves that evidence into the context window [chunk:00000001]. Hybrid fusion helps before this step by improving recall [chunk:00000002].",
  abstained: false,
  abstention_reason: null,
  cited_chunk_ids: ["00000001", "00000002"],
  candidates_trace: [
    passage(1, 2, 3, 1, [0.0161, 0.9412], "Cross-encoder rerankers such as Cohere Rerank v3.5 and Jina Reranker jointly attend over query-passage pairs, promoting relevant evidence from lower initial ranks into the top-k context window."),
    passage(2, 1, 1, 2, [0.0328, 0.7135], "Hybrid Reciprocal Rank Fusion (RRF) combines both ranked lists using 1 / (60 + rank_bm25) + 1 / (60 + rank_dense), improving recall before reranking."),
    passage(3, 0, 2, null, [0.0325, null], "Fixed-size window chunking preserves uniform token budgets but can split definitions mid-sentence."),
  ],
  llm_provider: "gemini",
  llm_model: "gemini-3.5-flash-lite",
  rerank_provider: "cohere",
  rerank_model: "rerank-v3.5",
  latency_ms: { retrieval: 210, rerank: 340, generation: 1250, total: 1800 },
  token_usage: { input_tokens: 640, output_tokens: 72 },
};

export function ExampleResult() {
  return (
    <section aria-labelledby="example-heading" className="space-y-3">
      <div>
        <h2 id="example-heading" className="text-lg font-semibold tracking-tight">
          Example: “{EXAMPLE.question}”
        </h2>
        <p className="text-sm text-soft">
          Select a highlighted number to jump to the passage it cites. Ranks and timings are illustrative.
        </p>
      </div>
      <AnswerView result={EXAMPLE} />
    </section>
  );
}
