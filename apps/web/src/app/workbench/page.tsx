"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Loader2,
  Minus,
  Play,
  ShieldAlert,
} from "lucide-react";
import { ApiError, apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type {
  DocumentSummary,
  HealthResponse,
  RagQueryResponse,
  RerankerMode,
  RetrievalMode,
} from "@/types/api";

export default function WorkbenchPage() {
  const { user, loading: authLoading } = useAuth();
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode>("hybrid");
  const [rerankerMode, setRerankerMode] = useState<RerankerMode>("llm");
  const [healthInfo, setHealthInfo] = useState<HealthResponse | null>(null);
  const [topN, setTopN] = useState(12);
  const [topK, setTopK] = useState(4);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RagQueryResponse | null>(null);
  const [highlightedChunk, setHighlightedChunk] = useState<string | null>(null);

  const loadDocs = useCallback(async () => {
    try {
      const list = await apiClient.listDocuments();
      setDocs(list.filter((d) => d.status === "ready"));
    } catch {
      // handled in query or documents view
    }
  }, []);

  useEffect(() => {
    void apiClient
      .health(6000)
      .then((h) => {
        setHealthInfo(h);
        const def = h.providers.reranker.default_provider;
        if (def === "cohere" || def === "jina" || def === "llm" || def === "none") {
          setRerankerMode(def);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadDocs();
    }
  }, [authLoading, user, loadDocs]);

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRunQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRunning(true);
    setHighlightedChunk(null);
    try {
      const res = await apiClient.queryRag({
        question,
        document_ids: selectedDocIds,
        retrieval_mode: retrievalMode,
        top_n: topN,
        top_k: topK,
        reranker_mode: rerankerMode,
      });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError) {
        const prefix = err.provider ? `[${err.provider}/${err.model || "?"}] ` : "";
        setError(`${prefix}${err.message}`);
      } else {
        setError("Query execution failed.");
      }
    } finally {
      setRunning(false);
    }
  };

  if (authLoading) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6 text-xs font-mono">
        Loading session…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-8 max-w-2xl">
        <h1 className="text-xl font-semibold tracking-tight mb-2 text-balance">
          RAG Reliability Workbench
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 text-pretty mb-6">
          Sign in or register an isolated workspace account to upload documents, run BM25 / dense /
          hybrid retrieval with Cohere / Jina / LLM reranking, inspect rank deltas, and run RQ1–RQ5
          experiments.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex h-10 items-center bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 px-4 text-xs font-semibold"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="inline-flex h-10 items-center border border-rule-light dark:border-rule-dark px-4 text-xs font-medium hover:bg-canvas-muted dark:hover:bg-slate-800"
          >
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-rule-light dark:border-rule-dark pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Query &amp; Rerank Workbench</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Retrieve top-N candidates, apply cross-encoder or LLM reranking to keep top-k, inspect
            rank deltas, and verify grounded citations.
          </p>
        </div>
        <Link
          href="/documents"
          className="inline-flex h-9 items-center border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface px-3 text-xs font-medium hover:bg-canvas-muted dark:hover:bg-slate-800"
        >
          Manage Documents ({docs.length} ready)
        </Link>
      </div>

      <form
        onSubmit={handleRunQuery}
        className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div className="md:col-span-2">
            <label htmlFor="wb-question" className="block text-xs font-medium mb-1.5">
              Question
            </label>
            <input
              id="wb-question"
              type="text"
              required
              minLength={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question grounded in your uploaded documents…"
              className="w-full h-10 px-3 text-sm border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>

          <div>
            <label htmlFor="wb-retrieval" className="block text-xs font-medium mb-1.5">
              Retrieval
            </label>
            <select
              id="wb-retrieval"
              value={retrievalMode}
              onChange={(e) => setRetrievalMode(e.target.value as RetrievalMode)}
              className="w-full h-10 px-2.5 text-xs font-mono border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              <option value="bm25">bm25</option>
              <option value="dense">dense (pgvector)</option>
              <option value="hybrid">hybrid (RRF)</option>
            </select>
          </div>

          <div>
            <label htmlFor="wb-rerank" className="block text-xs font-medium mb-1.5">
              Reranker
            </label>
            <select
              id="wb-rerank"
              value={rerankerMode}
              onChange={(e) => setRerankerMode(e.target.value as RerankerMode)}
              className="w-full h-10 px-2.5 text-xs font-mono border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              <option value="cohere">
                cohere {healthInfo ? (healthInfo.providers.reranker.cohere_configured ? "(ready)" : "(key not set)") : ""}
              </option>
              <option value="jina">
                jina {healthInfo ? (healthInfo.providers.reranker.jina_configured ? "(ready)" : "(key not set)") : ""}
              </option>
              <option value="llm">
                llm reranker {healthInfo ? (healthInfo.providers.llm.configured ? "(Gemini ready)" : "") : ""}
              </option>
              <option value="none">none (baseline only)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="wb-topn" className="block text-xs font-medium mb-1.5">
                Top-N
              </label>
              <input
                id="wb-topn"
                type="number"
                min={1}
                max={50}
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value))}
                className="w-full h-10 px-2 text-xs font-mono tabular-nums border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              />
            </div>
            <div>
              <label htmlFor="wb-topk" className="block text-xs font-medium mb-1.5">
                Keep k
              </label>
              <input
                id="wb-topk"
                type="number"
                min={1}
                max={20}
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="w-full h-10 px-2 text-xs font-mono tabular-nums border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-rule-light dark:border-rule-dark">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-[11px] uppercase text-slate-500">Scope:</span>
            {docs.length === 0 ? (
              <span className="text-slate-500">All ready documents (none uploaded yet)</span>
            ) : (
              docs.map((doc) => {
                const checked = selectedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => toggleDoc(doc.id)}
                    className={`px-2.5 py-1 border text-xs font-mono transition-colors ${
                      checked
                        ? "border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950"
                        : "border-rule-light dark:border-rule-dark hover:bg-canvas-muted dark:hover:bg-slate-800"
                    }`}
                  >
                    {doc.title}
                  </button>
                );
              })
            )}
            {selectedDocIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                className="text-[11px] underline text-slate-500"
              >
                Clear filter (use all)
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={running}
            className="h-10 px-5 inline-flex items-center gap-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{running ? "Running Pipeline…" : "Run RAG Query"}</span>
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="border border-red-500 dark:border-red-700 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-xs text-red-950 dark:text-red-100 flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">Provider / Pipeline Error (No Silent Fallback)</div>
            <div className="font-mono mt-0.5">{error}</div>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-6">
          <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface">
            <div className="border-b border-rule-light dark:border-rule-dark px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {result.abstained ? (
                  <span className="inline-flex items-center gap-1.5 border border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 px-2.5 py-1 font-mono font-semibold">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    ABSTAINED — INSUFFICIENT EVIDENCE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 border border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 px-2.5 py-1 font-mono font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    GROUNDED CITED ANSWER
                  </span>
                )}
              </div>

              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums flex flex-wrap gap-3">
                <span>
                  LLM: {result.llm_provider}/{result.llm_model}
                </span>
                <span>
                  Rerank: {result.rerank_provider || "none"}/{result.rerank_model || "none"}
                </span>
                <span>
                  Latency: {result.latency_ms.total ?? 0} ms (ret {result.latency_ms.retrieval ?? 0} ·
                  rr {result.latency_ms.rerank ?? 0} · gen {result.latency_ms.generation ?? 0})
                </span>
                <span>
                  Tokens: {result.token_usage.input_tokens ?? 0} in /{" "}
                  {result.token_usage.output_tokens ?? 0} out
                </span>
              </div>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{result.answer}</p>
              {result.abstention_reason && (
                <p className="text-xs font-mono text-amber-800 dark:text-amber-300">
                  Abstention reason: {result.abstention_reason}
                </p>
              )}
              {result.cited_chunk_ids.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rule-light dark:border-rule-dark">
                  <span className="text-xs font-mono text-slate-500">Cited Chunks:</span>
                  {result.cited_chunk_ids.map((cid) => (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => setHighlightedChunk(cid)}
                      className={`px-2 py-1 text-[11px] font-mono border ${
                        highlightedChunk === cid
                          ? "border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950"
                          : "border-rule-light dark:border-rule-dark hover:bg-canvas-muted dark:hover:bg-slate-800"
                      }`}
                    >
                      chunk:{cid.slice(0, 8)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
            <div className="border-b border-rule-light dark:border-rule-dark px-4 py-2.5 flex items-center justify-between">
              <h2 className="text-xs font-semibold font-mono uppercase tracking-wider">
                Pre-Rerank vs Post-Rerank Candidate Telemetry ({result.candidates_trace.length}{" "}
                candidates)
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                Top-{result.top_k} kept for answer generation
              </span>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
                  <th className="py-2 px-3">Kept</th>
                  <th className="py-2 px-3">Pre-Rank</th>
                  <th className="py-2 px-3">Pre-Score</th>
                  <th className="py-2 px-3">Post-Rank</th>
                  <th className="py-2 px-3">Post-Score</th>
                  <th className="py-2 px-3">Rank Δ</th>
                  <th className="py-2 px-3">Source / Passage</th>
                </tr>
              </thead>
              <tbody>
                {result.candidates_trace.map((c) => {
                  const isCited = result.cited_chunk_ids.includes(c.chunk_id);
                  const isHl = highlightedChunk === c.chunk_id;
                  const delta = c.rank_delta;
                  return (
                    <tr
                      key={c.chunk_id}
                      className={`border-b border-rule-light dark:border-rule-dark align-top ${
                        isHl
                          ? "bg-amber-50 dark:bg-amber-950/30"
                          : c.kept
                          ? ""
                          : "opacity-65"
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        {c.kept ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            KEPT
                          </span>
                        ) : (
                          <span className="text-slate-500">DROPPED</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">#{c.pre_rank}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {c.pre_score.toFixed(4)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {c.post_rank !== null ? `#${c.post_rank}` : "—"}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {c.post_score !== null ? c.post_score.toFixed(4) : "—"}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                        {delta === null ? (
                          <span className="text-slate-400">—</span>
                        ) : delta > 0 ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />+{delta} up
                          </span>
                        ) : delta < 0 ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-semibold">
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                            {delta} down
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />0 same
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-xl">
                        <div className="font-mono text-[11px] text-slate-500 mb-1 flex flex-wrap gap-2">
                          <span>
                            {c.document_title} #{c.chunk_index}
                          </span>
                          <span>id:{c.chunk_id.slice(0, 8)}</span>
                          {isCited && (
                            <span className="px-1.5 py-0.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold">
                              CITED
                            </span>
                          )}
                        </div>
                        <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                          {c.content}
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
