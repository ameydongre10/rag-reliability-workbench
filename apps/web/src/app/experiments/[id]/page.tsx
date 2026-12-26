"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, Play } from "lucide-react";
import { MetricsTable } from "@/components/MetricsTable";
import {
  Button,
  ErrorNotice,
  Loading,
  PageHeader,
  Panel,
  SignInPrompt,
  Status,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import { apiClient, downloadAuthorizedCsv } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RQ_INFO, armLabel, errorText } from "@/lib/format";
import type { ExperimentDetail, ExperimentResult } from "@/types/api";

const score = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toFixed(2));

function ScoreList({ items }: { items: Array<[string, number | null | undefined]> }) {
  const shown = items.filter(([, v]) => v !== null && v !== undefined);
  if (shown.length === 0) return <span className="text-soft">Not scored</span>;
  return (
    <dl className="grid w-max grid-cols-[auto_auto] gap-x-3 tabular-nums">
      {shown.map(([label, v]) => (
        <React.Fragment key={label}>
          <dt className="text-soft">{label}</dt>
          <dd>{score(v)}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function ResultRow({ res, arm }: { res: ExperimentResult; arm: string }) {
  const supported = res.claim_checks.filter((c) => c.supported).length;
  const bias = res.judge_bias_trace;
  return (
    <Tr>
      <Td className="md:w-48">
        <span className="font-medium">{arm}</span>
      </Td>
      <Td label="Answer">
        {res.status === "completed" ? (
          <>
            {res.abstained && <Status value="paused" label="Abstained" />}
            <p className="max-w-[65ch] whitespace-pre-wrap break-words">
              {res.answer.replace(/\s*\[chunk:[0-9a-fA-F-]+\]/g, "") || "–"}
            </p>
            {res.claim_checks.length > 0 && (
              <p className="mt-1 text-meta text-soft">
                {supported} of {res.claim_checks.length} claims supported by the evidence
              </p>
            )}
            {res.needs_no_retrieval_flag && (
              <p className="mt-1 text-meta text-soft">The model can answer this without your documents</p>
            )}
          </>
        ) : (
          <>
            <Status value={res.status} />
            {res.error_message && <p className="break-words text-meta text-soft">{res.error_message}</p>}
          </>
        )}
      </Td>
      <Td label="Retrieval">
        <ScoreList
          items={[
            ["Recall", res.retrieval_metrics.recall_at_k],
            ["MRR", res.retrieval_metrics.mrr],
            ["nDCG", res.retrieval_metrics.ndcg_at_k],
          ]}
        />
      </Td>
      <Td label="LLM estimates">
        <div className="md:flex md:flex-col md:items-end">
          <ScoreList
            items={[
              ["Faithfulness", res.faithfulness_score_estimate],
              ["Correctness", res.correctness_score_estimate],
            ]}
          />
          {bias && (bias.position_consistent === false || bias.md_agreement === false) && (
            <p className="mt-1 text-meta text-warn">
              Judge changed its mind after{" "}
              {[
                bias.position_consistent === false && "an order swap",
                bias.md_agreement === false && "removing Markdown",
              ]
                .filter(Boolean)
                .join(" and ")}
            </p>
          )}
        </div>
      </Td>
    </Tr>
  );
}

export default function ExperimentDetailPage() {
  const { id: expId } = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const [detail, setDetail] = useState<ExperimentDetail | null>(null);
  const [prompts, setPrompts] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    try {
      setDetail(await apiClient.getExperiment(expId));
      setError(null);
    } catch (err) {
      setError(errorText(err, "Couldn't load this experiment. Check your connection and reload the page."));
    } finally {
      setLoading(false);
    }
  }, [expId]);

  useEffect(() => {
    if (!authLoading && user) void loadDetail();
  }, [authLoading, user, loadDetail]);

  useEffect(() => {
    if (!detail || (detail.status !== "queued" && detail.status !== "running")) return;
    const t = setInterval(() => void loadDetail(), 2500);
    return () => clearInterval(t);
  }, [detail, loadDetail]);

  // Results carry only question ids; the wording comes from the question set.
  const setId = detail?.question_set_id;
  useEffect(() => {
    if (!setId) return;
    void apiClient
      .getQuestionSet(setId)
      .then((s) => setPrompts(new Map(s.questions.map((q) => [q.id, q.prompt]))))
      .catch(() => {});
  }, [setId]);

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <SignInPrompt>Sign in to see this experiment.</SignInPrompt>;
  if (loading) return <Loading>Loading experiment…</Loading>;

  const back = (
    <Link href="/experiments" className="inline-flex items-center gap-1.5 text-sm text-soft hover:text-ink">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Experiments
    </Link>
  );

  if (!detail) {
    return (
      <div className="space-y-4">
        {back}
        <ErrorNotice>{error || "This experiment doesn't exist."}</ErrorNotice>
      </div>
    );
  }

  const armOf = new Map(detail.runs.map((r) => [r.id, armLabel(r.arm_label)]));
  const byQuestion = new Map<string, ExperimentResult[]>();
  for (const r of detail.results) {
    byQuestion.set(r.question_id, [...(byQuestion.get(r.question_id) ?? []), r]);
  }

  const act = async (action: () => Promise<unknown>, fallback: string) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err, fallback));
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        {back}
        <PageHeader
          title={detail.name}
          actions={
            <>
              <Button
                onClick={() =>
                  void act(
                    () =>
                      downloadAuthorizedCsv(
                        `/api/v1/experiments/${detail.id}/export.csv`,
                        `experiment-${detail.id}.csv`
                      ),
                    "The export didn't work. Try again."
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>
              {(detail.status === "paused" || detail.status === "failed" || detail.status === "queued") && (
                <Button
                  variant="primary"
                  onClick={() =>
                    void act(
                      () => apiClient.resumeExperiment(detail.id).then(loadDetail),
                      "Couldn't resume the experiment. Try again."
                    )
                  }
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Resume
                </Button>
              )}
            </>
          }
        >
          <span className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Status value={detail.status} />
            <span>{RQ_INFO[detail.rq_type]?.label ?? detail.rq_type}</span>
            <span className="tabular-nums">
              {detail.completed_items} of {detail.total_items} answers
            </span>
          </span>
        </PageHeader>
      </div>

      {error && <ErrorNotice>{error}</ErrorNotice>}
      {detail.error_message && <ErrorNotice>{detail.error_message}</ErrorNotice>}

      <section aria-labelledby="scores-heading" className="space-y-3">
        <h2 id="scores-heading" className="text-lg font-semibold tracking-tight">
          Scores by setup
        </h2>
        <Panel>
          <MetricsTable
            rows={detail.runs.map((r) => ({ id: r.id, label: armLabel(r.arm_label), metrics: r.metrics_json }))}
          />
        </Panel>
      </section>

      {byQuestion.size > 0 && (
        <section aria-labelledby="questions-heading" className="space-y-3">
          <h2 id="questions-heading" className="text-lg font-semibold tracking-tight">
            Results by question
          </h2>
          {[...byQuestion].map(([qid, results], i) => (
            <Panel key={qid}>
              <details open={i === 0}>
                <summary className="cursor-pointer px-4 py-3.5 text-base font-medium marker:text-soft hover:bg-sunk">
                  <span className="ml-1">{prompts.get(qid) ?? `Question ${i + 1}`}</span>
                </summary>
                <div className="border-t border-rule">
                  <Table head={["Setup", "Answer", "Retrieval", "LLM estimates"]}>
                    {results.map((r) => (
                      <ResultRow key={r.id} res={r} arm={armOf.get(r.experiment_run_id) ?? "Unknown setup"} />
                    ))}
                  </Table>
                </div>
              </details>
            </Panel>
          ))}
        </section>
      )}
    </div>
  );
}
