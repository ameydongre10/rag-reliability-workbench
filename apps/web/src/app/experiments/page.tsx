"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Download,
  GitCompare,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { ApiError, apiClient, downloadAuthorizedCsv } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type {
  ExperimentDetail,
  ExperimentSummary,
  HealthResponse,
  QuestionSetSummary,
  RerankerMode,
  RQType,
} from "@/types/api";

const RQ_LABELS: Record<RQType, string> = {
  rq1_chunking_rerank: "RQ1: Chunkers × Rerank Off/On",
  rq2_retrieval_modes: "RQ2: BM25 vs Dense vs Hybrid",
  rq3_faithfulness_human: "RQ3: Claim Faithfulness vs Human",
  rq4_closed_book_vs_rag: "RQ4: Closed-Book vs RAG",
  rq5_judge_bias: "RQ5: Judge Swap & MD-Strip",
  custom: "Custom Evaluation",
};

export default function ExperimentsPage() {
  const { user, loading: authLoading } = useAuth();
  const [experiments, setExperiments] = useState<ExperimentSummary[]>([]);
  const [questionSets, setQuestionSets] = useState<QuestionSetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [name, setName] = useState("");
  const [questionSetId, setQuestionSetId] = useState("");
  const [rqType, setRqType] = useState<RQType>("rq2_retrieval_modes");
  const [reranker, setReranker] = useState<RerankerMode>("llm");
  const [healthInfo, setHealthInfo] = useState<HealthResponse | null>(null);
  const [topN, setTopN] = useState(12);
  const [topK, setTopK] = useState(4);
  const [includeOffOn, setIncludeOffOn] = useState(true);
  const [swapOrder, setSwapOrder] = useState(true);
  const [stripMd, setStripMd] = useState(true);
  const [creating, setCreating] = useState(false);

  // Side-by-side comparison
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compared, setCompared] = useState<ExperimentDetail[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [exps, qsets, health] = await Promise.all([
        apiClient.listExperiments(),
        apiClient.listQuestionSets(),
        apiClient.health(6000).catch(() => null),
      ]);
      setExperiments(exps);
      setQuestionSets(qsets);
      if (health) {
        setHealthInfo(health);
        const def = health.providers.reranker.default_provider;
        if (def === "cohere" || def === "jina" || def === "llm" || def === "none") {
          setReranker(def);
        }
      }
      if (!questionSetId && qsets.length > 0) {
        setQuestionSetId(qsets[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load experiments.");
    } finally {
      setLoading(false);
    }
  }, [questionSetId]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadAll();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadAll]);

  // Poll active running/queued experiments
  useEffect(() => {
    const hasActive = experiments.some((e) => e.status === "queued" || e.status === "running");
    if (!hasActive) return;
    const t = setInterval(() => {
      void apiClient.listExperiments().then(setExperiments).catch(() => {});
    }, 3000);
    return () => clearInterval(t);
  }, [experiments]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionSetId) {
      setError("Create a Question Set first.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await apiClient.createExperiment({
        name,
        question_set_id: questionSetId,
        rq_type: rqType,
        top_n: topN,
        top_k: topK,
        reranker_mode: reranker,
        include_rerank_off_on: includeOffOn,
        swap_order: swapOrder,
        strip_markdown: stripMd,
        run_immediately: true,
      });
      setName("");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to launch experiment.");
    } finally {
      setCreating(false);
    }
  };

  const handleCompare = async () => {
    if (compareIds.length === 0) return;
    setError(null);
    try {
      setCompared(await apiClient.compareExperiments(compareIds));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Comparison failed.");
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6">
        <p className="text-sm mb-3">Sign in to run RQ1–RQ5 reliability experiments.</p>
        <Link href="/login" className="underline text-xs font-semibold">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule-light dark:border-rule-dark pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Experiments &amp; Evaluation (RQ1–RQ5)
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Resumable Postgres-checkpointed jobs. Deterministic retrieval metrics (Recall@k, MRR,
            nDCG) paired with explicitly labeled LLM Estimate scores.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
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

      <form
        onSubmit={handleCreate}
        className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div>
            <label htmlFor="exp-name" className="block text-xs font-medium mb-1">
              Experiment Name
            </label>
            <input
              id="exp-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. RQ2 Retrieval Matrix"
              className="w-full h-10 px-3 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>

          <div>
            <label htmlFor="exp-qset" className="block text-xs font-medium mb-1">
              Question Set
            </label>
            <select
              id="exp-qset"
              value={questionSetId}
              onChange={(e) => setQuestionSetId(e.target.value)}
              className="w-full h-10 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              {questionSets.map((qs) => (
                <option key={qs.id} value={qs.id}>
                  {qs.name} ({qs.question_count}q)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="exp-rq" className="block text-xs font-medium mb-1">
              Research Question (RQ)
            </label>
            <select
              id="exp-rq"
              value={rqType}
              onChange={(e) => setRqType(e.target.value as RQType)}
              className="w-full h-10 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              {(Object.keys(RQ_LABELS) as RQType[]).map((k) => (
                <option key={k} value={k}>
                  {RQ_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="exp-rr" className="block text-xs font-medium mb-1">
              Reranker
            </label>
            <select
              id="exp-rr"
              value={reranker}
              onChange={(e) => setReranker(e.target.value as RerankerMode)}
              className="w-full h-10 px-2.5 text-xs font-mono border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              <option value="cohere">
                cohere {healthInfo ? (healthInfo.providers.reranker.cohere_configured ? "(ready)" : "(key not set)") : ""}
              </option>
              <option value="jina">
                jina {healthInfo ? (healthInfo.providers.reranker.jina_configured ? "(ready)" : "(key not set)") : ""}
              </option>
              <option value="llm">
                llm {healthInfo ? (healthInfo.providers.llm.configured ? "(Gemini ready)" : "") : ""}
              </option>
              <option value="none">none</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="exp-topn" className="block text-xs font-medium mb-1">
                Top-N
              </label>
              <input
                id="exp-topn"
                type="number"
                min={1}
                max={50}
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value))}
                className="w-full h-10 px-2 text-xs font-mono tabular-nums border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              />
            </div>
            <div>
              <label htmlFor="exp-topk" className="block text-xs font-medium mb-1">
                Keep k
              </label>
              <input
                id="exp-topk"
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

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-rule-light dark:border-rule-dark text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={includeOffOn}
                onChange={(e) => setIncludeOffOn(e.target.checked)}
              />
              <span>Compare Rerank Off vs On (RQ1/RQ2)</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={swapOrder}
                onChange={(e) => setSwapOrder(e.target.checked)}
              />
              <span>RQ5 Order-Swap Judge</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={stripMd}
                onChange={(e) => setStripMd(e.target.checked)}
              />
              <span>RQ5 Markdown-Strip Check</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="h-10 px-5 inline-flex items-center gap-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {creating ? "Starting…" : "Run Experiment"}
          </button>
        </div>
      </form>

      <div className="flex items-center justify-between">
        <h2 className="text-xs font-mono uppercase tracking-wider font-semibold">
          Experiment Runs
        </h2>
        {compareIds.length > 0 && (
          <button
            type="button"
            onClick={() => void handleCompare()}
            className="inline-flex h-8 items-center gap-1.5 border border-slate-900 dark:border-slate-200 px-3 text-xs font-medium"
          >
            <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
            Compare Selected ({compareIds.length})
          </button>
        )}
      </div>

      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
              <th className="py-2.5 px-3">Cmp</th>
              <th className="py-2.5 px-3">Name / RQ</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Progress</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="py-6 px-3 font-mono text-slate-500">
                  Loading experiments…
                </td>
              </tr>
            ) : experiments.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 px-3 text-center text-slate-500">
                  No experiments yet.
                </td>
              </tr>
            ) : (
              experiments.map((exp) => (
                <tr key={exp.id} className="border-b border-rule-light dark:border-rule-dark">
                  <td className="py-2.5 px-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${exp.name} for comparison`}
                      checked={compareIds.includes(exp.id)}
                      onChange={() =>
                        setCompareIds((prev) =>
                          prev.includes(exp.id)
                            ? prev.filter((x) => x !== exp.id)
                            : [...prev, exp.id]
                        )
                      }
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium">{exp.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {RQ_LABELS[exp.rq_type] || exp.rq_type}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono">{exp.status}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {exp.completed_items} / {exp.total_items}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={`/experiments/${exp.id}`}
                        className="inline-flex h-8 items-center gap-1 border border-slate-900 dark:border-slate-200 px-2.5 font-medium"
                      >
                        Results
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                      {exp.status === "running" && (
                        <button
                          type="button"
                          onClick={() =>
                            void apiClient
                              .updateExperiment(exp.id, { status: "paused" })
                              .then(loadAll)
                          }
                          className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2"
                        >
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          Pause
                        </button>
                      )}
                      {(exp.status === "paused" || exp.status === "failed" || exp.status === "queued") && (
                        <button
                          type="button"
                          onClick={() => void apiClient.resumeExperiment(exp.id).then(loadAll)}
                          className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Resume
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void downloadAuthorizedCsv(
                            `/api/v1/experiments/${exp.id}/export.csv`,
                            `experiment-${exp.id}.csv`
                          )
                        }
                        className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => void apiClient.deleteExperiment(exp.id).then(loadAll)}
                        className="inline-flex h-8 items-center gap-1 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 px-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {compared.length > 0 && (
        <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 overflow-x-auto space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Side-by-Side Experiment Arm Comparison</h2>
            <button type="button" onClick={() => setCompared([])} className="text-xs underline">
              Close
            </button>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
                <th className="py-2 px-3">Experiment / Arm</th>
                <th className="py-2 px-3">Recall@k</th>
                <th className="py-2 px-3">MRR</th>
                <th className="py-2 px-3">nDCG@k</th>
                <th className="py-2 px-3">Faithfulness (LLM Estimate)</th>
                <th className="py-2 px-3">Correctness (LLM Estimate)</th>
                <th className="py-2 px-3">Latency (ms)</th>
              </tr>
            </thead>
            <tbody>
              {compared.flatMap((exp) =>
                exp.runs.map((run) => (
                  <tr key={run.id} className="border-b border-rule-light dark:border-rule-dark">
                    <td className="py-2 px-3">
                      <div className="font-medium">{exp.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{run.arm_label}</div>
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {String(run.metrics_json.recall_at_k ?? "—")}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {String(run.metrics_json.mrr ?? "—")}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {String(run.metrics_json.ndcg_at_k ?? "—")}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {String(run.metrics_json.avg_faithfulness_estimate ?? "—")}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {String(run.metrics_json.avg_correctness_estimate ?? "—")}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {String(run.metrics_json.avg_latency_ms ?? "—")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
