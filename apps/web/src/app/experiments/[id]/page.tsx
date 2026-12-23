"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Flag,
  Play,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { ApiError, apiClient, downloadAuthorizedCsv } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ExperimentDetail } from "@/types/api";

export default function ExperimentDetailPage() {
  const params = useParams<{ id: string }>();
  const expId = params.id;
  const { user, loading: authLoading } = useAuth();
  const [detail, setDetail] = useState<ExperimentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setError(null);
    try {
      setDetail(await apiClient.getExperiment(expId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load experiment.");
    } finally {
      setLoading(false);
    }
  }, [expId]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadDetail();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadDetail]);

  useEffect(() => {
    if (!detail || (detail.status !== "queued" && detail.status !== "running")) return;
    const t = setInterval(() => void loadDetail(), 2500);
    return () => clearInterval(t);
  }, [detail, loadDetail]);

  if (loading) {
    return <div className="p-6 text-xs font-mono">Loading experiment…</div>;
  }

  if (!detail) {
    return <div className="p-6 text-xs text-red-600">{error || "Experiment not found."}</div>;
  }

  const runMap = new Map(detail.runs.map((r) => [r.id, r]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule-light dark:border-rule-dark pb-4">
        <div>
          <Link
            href="/experiments"
            className="inline-flex items-center gap-1 text-xs underline text-slate-600 dark:text-slate-400 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All Experiments
          </Link>
          <h1 className="text-lg font-semibold tracking-tight">{detail.name}</h1>
          <div className="font-mono text-xs text-slate-500 tabular-nums">
            {detail.rq_type} · Status: {detail.status} · Progress: {detail.completed_items}/
            {detail.total_items}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(detail.status === "paused" || detail.status === "failed" || detail.status === "queued") && (
            <button
              type="button"
              onClick={() => void apiClient.resumeExperiment(detail.id).then(loadDetail)}
              className="inline-flex h-9 items-center gap-1.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 px-3 text-xs font-semibold"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Resume Job
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadDetail()}
            className="inline-flex h-9 items-center gap-1.5 border border-rule-light dark:border-rule-dark px-3 text-xs font-medium"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadAuthorizedCsv(
                `/api/v1/experiments/${detail.id}/export.csv`,
                `experiment-${detail.id}.csv`
              )
            }
            className="inline-flex h-9 items-center gap-1.5 border border-rule-light dark:border-rule-dark px-3 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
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
        <div className="border-b border-rule-light dark:border-rule-dark px-4 py-2.5 flex items-center justify-between">
          <h2 className="text-xs font-mono font-semibold uppercase tracking-wider">
            Arm Metrics Comparison
          </h2>
          <span className="font-mono text-[11px] border border-amber-500 px-2 py-0.5 text-amber-800 dark:text-amber-300">
            Note: Faithfulness &amp; Correctness scores are LLM Estimates
          </span>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
              <th className="py-2 px-3">Arm</th>
              <th className="py-2 px-3">Recall@k</th>
              <th className="py-2 px-3">MRR</th>
              <th className="py-2 px-3">nDCG@k</th>
              <th className="py-2 px-3">Faith (LLM Est.)</th>
              <th className="py-2 px-3">Correct (LLM Est.)</th>
              <th className="py-2 px-3">RQ3 Human Agr.</th>
              <th className="py-2 px-3">RQ5 Swap/MD Agr.</th>
              <th className="py-2 px-3">Latency (ms)</th>
              <th className="py-2 px-3">Tokens (In/Out)</th>
            </tr>
          </thead>
          <tbody>
            {detail.runs.map((run) => {
              const m = run.metrics_json;
              return (
                <tr key={run.id} className="border-b border-rule-light dark:border-rule-dark">
                  <td className="py-2.5 px-3 font-mono font-medium">{run.arm_label}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{String(m.recall_at_k ?? "—")}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{String(m.mrr ?? "—")}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{String(m.ndcg_at_k ?? "—")}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {String(m.avg_faithfulness_estimate ?? "—")}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {String(m.avg_correctness_estimate ?? "—")}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {String(m.human_faithfulness_agreement ?? "—")}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {String(m.judge_position_consistency ?? "—")} /{" "}
                    {String(m.judge_markdown_agreement ?? "—")}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {String(m.avg_latency_ms ?? "—")}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {String(m.total_input_tokens ?? 0)} / {String(m.total_output_tokens ?? 0)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
        <div className="border-b border-rule-light dark:border-rule-dark px-4 py-2.5">
          <h2 className="text-xs font-mono font-semibold uppercase tracking-wider">
            Item-Level Results &amp; Flags ({detail.results.length})
          </h2>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
              <th className="py-2 px-3">Arm / Mode</th>
              <th className="py-2 px-3">Flags</th>
              <th className="py-2 px-3">Retrieval (R / MRR / nDCG)</th>
              <th className="py-2 px-3">LLM Estimates</th>
              <th className="py-2 px-3">Answer &amp; Claim Checks</th>
            </tr>
          </thead>
          <tbody>
            {detail.results.map((res) => {
              const arm = runMap.get(res.experiment_run_id);
              return (
                <tr key={res.id} className="border-b border-rule-light dark:border-rule-dark align-top">
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                    <div>{arm?.arm_label || res.experiment_run_id.slice(0, 8)}</div>
                    <div className="text-[11px] text-slate-500">
                      {res.mode} · {res.status}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] space-y-1">
                    {res.abstained && (
                      <div className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-300">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        ABSTAINED
                      </div>
                    )}
                    {res.needs_no_retrieval_flag && (
                      <div className="inline-flex items-center gap-1 text-sky-800 dark:text-sky-300">
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                        NEEDS NO RETRIEVAL
                      </div>
                    )}
                    {res.error_message && (
                      <div className="text-red-700 dark:text-red-300">{res.error_message}</div>
                    )}
                    {!res.abstained && !res.needs_no_retrieval_flag && !res.error_message && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        OK
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                    {String(res.retrieval_metrics.recall_at_k ?? "—")} /{" "}
                    {String(res.retrieval_metrics.mrr ?? "—")} /{" "}
                    {String(res.retrieval_metrics.ndcg_at_k ?? "—")}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                    <div>Faith Est: {res.faithfulness_score_estimate ?? "—"}</div>
                    <div>Corr Est: {res.correctness_score_estimate ?? "—"}</div>
                    {res.judge_bias_trace && (
                      <div className="text-[11px] text-slate-500">
                        Swap:{String(res.judge_bias_trace.position_consistent)} · MD:
                        {String(res.judge_bias_trace.md_agreement)}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 max-w-xl space-y-1">
                    <p className="whitespace-pre-wrap">{res.answer || "—"}</p>
                    {res.claim_checks.length > 0 && (
                      <div className="text-[11px] font-mono text-slate-500">
                        Claims ({res.claim_checks.filter((c) => c.supported).length}/
                        {res.claim_checks.length} supported)
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
