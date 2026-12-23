"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Eye, RefreshCw, ShieldAlert } from "lucide-react";
import { ApiError, apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RagHistoryItem, RagQueryResponse } from "@/types/api";

export default function HistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<RagHistoryItem[]>([]);
  const [selected, setSelected] = useState<RagQueryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await apiClient.listRagHistory();
      setItems(rows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load query history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadHistory();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadHistory]);

  const inspect = async (id: string) => {
    setError(null);
    try {
      const detail = await apiClient.getRagHistoryItem(id);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load trace.");
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6">
        <p className="text-sm mb-3">Sign in to inspect your RAG query history.</p>
        <Link href="/login" className="underline text-xs font-semibold">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-rule-light dark:border-rule-dark pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Query Run History</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Persistent audit log of interactive RAG queries, provider metadata, latency, and rerank
            traces.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex h-9 items-center gap-1.5 border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface px-3 text-xs font-medium"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-red-400 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs text-red-900 dark:text-red-200 flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
              <th className="py-2.5 px-3">Question</th>
              <th className="py-2.5 px-3">Retrieval / Rerank</th>
              <th className="py-2.5 px-3">Outcome</th>
              <th className="py-2.5 px-3">Providers</th>
              <th className="py-2.5 px-3">Latency</th>
              <th className="py-2.5 px-3 text-right">Trace</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="py-6 px-3 font-mono text-slate-500">
                  Loading history…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 px-3 text-center text-slate-500">
                  No queries recorded yet. Run a query in the Workbench first.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="border-b border-rule-light dark:border-rule-dark">
                  <td className="py-2.5 px-3 max-w-md">
                    <div className="font-medium truncate">{item.question}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {new Date(item.created_at).toLocaleString()}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {item.retrieval_mode} / {item.reranker_mode} ({item.top_n}→{item.top_k})
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {item.abstained ? (
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        ABSTAINED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.cited_chunk_ids.length} citations
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    {item.llm_provider}/{item.llm_model}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {item.latency_ms.total ?? 0} ms
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => void inspect(item.id)}
                      className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2.5 hover:bg-canvas-muted dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Inspect
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-rule-light dark:border-rule-dark pb-2">
            <h2 className="text-sm font-semibold">Trace: {selected.question}</h2>
            <button type="button" onClick={() => setSelected(null)} className="text-xs underline">
              Close
            </button>
          </div>
          <p className="text-xs whitespace-pre-wrap">{selected.answer}</p>
          <div className="text-[11px] font-mono text-slate-500">
            Candidates ({selected.candidates_trace.length}):{" "}
            {selected.candidates_trace
              .map(
                (c) =>
                  `[#${c.pre_rank}→${c.post_rank ?? "drop"} Δ${c.rank_delta ?? "—"} ${c.document_title}]`
              )
              .join(" · ")}
          </div>
        </div>
      )}
    </div>
  );
}
