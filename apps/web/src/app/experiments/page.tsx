"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, GitCompare, Pause, Play, Plus, Trash2 } from "lucide-react";
import { MetricsTable } from "@/components/MetricsTable";
import { RerankerField, TopFields, defaultReranker } from "@/components/RetrievalFields";
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogForm,
  EmptyState,
  ErrorNotice,
  Field,
  IconButton,
  Loading,
  PageHeader,
  Panel,
  RowActions,
  SignInPrompt,
  Status,
  Table,
  Td,
  Tr,
  buttonClass,
} from "@/components/ui";
import { apiClient, downloadAuthorizedCsv } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RQ_INFO, armLabel, errorText } from "@/lib/format";
import type {
  ExperimentDetail,
  ExperimentSummary,
  HealthResponse,
  QuestionSetSummary,
  RerankerMode,
  RQType,
} from "@/types/api";

function NewExperimentDialog({
  questionSets,
  initialSetId,
  health,
  onClose,
  onDone,
}: {
  questionSets: QuestionSetSummary[];
  initialSetId: string | null;
  health: HealthResponse | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [questionSetId, setQuestionSetId] = useState(
    questionSets.find((q) => q.id === initialSetId)?.id ?? questionSets[0]?.id ?? ""
  );
  const [rqType, setRqType] = useState<RQType>("rq2_retrieval_modes");
  const [reranker, setReranker] = useState<RerankerMode>((health && defaultReranker(health)) ?? "llm");
  const [topN, setTopN] = useState(12);
  const [topK, setTopK] = useState(4);
  const [includeOffOn, setIncludeOffOn] = useState(true);
  const [swapOrder, setSwapOrder] = useState(true);
  const [stripMd, setStripMd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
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
      onDone();
    } catch (err) {
      setError(errorText(err, "The experiment didn't start. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title="New experiment" busy={busy} onClose={onClose}>
      <DialogForm
        submitLabel="Run experiment"
        busyLabel="Starting…"
        busy={busy}
        error={error}
        onSubmit={() => void submit()}
        onCancel={onClose}
      >
        <Field label="Name">
          <input
            type="text"
            required
            maxLength={240}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Retrieval modes, first pass"
            className="control"
          />
        </Field>
        <Field label="Question set">
          <select
            required
            value={questionSetId}
            onChange={(e) => setQuestionSetId(e.target.value)}
            className="control"
          >
            {questionSets.map((qs) => (
              <option key={qs.id} value={qs.id}>
                {qs.name} ({qs.question_count})
              </option>
            ))}
          </select>
        </Field>
        <Field label="What to compare" hint={RQ_INFO[rqType].hint}>
          <select value={rqType} onChange={(e) => setRqType(e.target.value as RQType)} className="control">
            {(Object.keys(RQ_INFO) as RQType[]).map((k) => (
              <option key={k} value={k}>
                {RQ_INFO[k].label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <RerankerField value={reranker} onChange={setReranker} health={health} />
          <TopFields topN={topN} topK={topK} onTopN={setTopN} onTopK={setTopK} />
        </div>
        <div className="space-y-3 border-t border-rule pt-5">
          {(rqType === "rq1_chunking_rerank" || rqType === "rq2_retrieval_modes") && (
            <Checkbox
              checked={includeOffOn}
              onChange={setIncludeOffOn}
              label="Also run every setup without the reranker"
              hint="Doubles the number of runs."
            />
          )}
          <Checkbox
            checked={swapOrder}
            onChange={setSwapOrder}
            label="Judge answers in both orders"
            hint="Checks whether the judge favours whichever answer comes first."
          />
          <Checkbox
            checked={stripMd}
            onChange={setStripMd}
            label="Judge answers without Markdown too"
            hint="Checks whether formatting changes the judge's score."
          />
        </div>
      </DialogForm>
    </Dialog>
  );
}

function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <progress
        aria-label={label}
        max={Math.max(total, 1)}
        value={done}
        className="h-1.5 w-24 appearance-none bg-sunk [&::-moz-progress-bar]:bg-pen [&::-webkit-progress-bar]:bg-sunk [&::-webkit-progress-value]:bg-pen"
      />
      <span className="whitespace-nowrap tabular-nums">
        {done} of {total}
      </span>
    </div>
  );
}

export default function ExperimentsPage() {
  const { user, loading: authLoading } = useAuth();
  const [experiments, setExperiments] = useState<ExperimentSummary[] | null>(null);
  const [questionSets, setQuestionSets] = useState<QuestionSetSummary[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ setId: string | null } | null>(null);
  const [deleting, setDeleting] = useState<ExperimentSummary | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compared, setCompared] = useState<ExperimentDetail[] | null>(null);
  const [comparing, setComparing] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [exps, qsets, h] = await Promise.all([
        apiClient.listExperiments(),
        apiClient.listQuestionSets(),
        apiClient.health(6000).catch(() => null),
      ]);
      setExperiments(exps);
      setQuestionSets(qsets);
      if (h) setHealth(h);
    } catch (err) {
      setError(errorText(err, "Couldn't load your experiments. Check your connection and reload the page."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) void loadAll();
  }, [authLoading, user, loadAll]);

  // A question set page links here with ?set=<id> to start an experiment on that set.
  const ready = experiments !== null;
  useEffect(() => {
    if (!ready) return;
    const setId = new URLSearchParams(window.location.search).get("set");
    if (!setId) return;
    window.history.replaceState(null, "", window.location.pathname);
    setForm({ setId });
  }, [ready]);

  // Poll while anything is queued or running
  useEffect(() => {
    if (!experiments?.some((e) => e.status === "queued" || e.status === "running")) return;
    const t = setInterval(() => {
      void apiClient.listExperiments().then(setExperiments).catch(() => {});
    }, 3000);
    return () => clearInterval(t);
  }, [experiments]);

  const act = async (action: () => Promise<unknown>, fallback: string) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err, fallback));
    }
  };

  const compare = async () => {
    setComparing(true);
    await act(async () => setCompared(await apiClient.compareExperiments(compareIds)), "The comparison didn't load. Try again.");
    setComparing(false);
  };

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <SignInPrompt>Sign in to compare retrieval setups on your question sets.</SignInPrompt>;

  const newButton = (
    <Button variant="primary" onClick={() => setForm({ setId: null })}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      New experiment
    </Button>
  );
  const noSets = ready && questionSets.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Experiments" actions={ready && !noSets && newButton}>
        Run a whole question set through several setups and compare how well each one finds and uses evidence.
      </PageHeader>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      <Panel>
        {experiments === null ? (
          loading && <Loading>Loading experiments…</Loading>
        ) : experiments.length === 0 ? (
          noSets ? (
            <EmptyState
              title="Create a question set first"
              action={
                <Link href="/question-sets" className={buttonClass("primary")}>
                  Go to question sets
                </Link>
              }
            >
              Experiments score each setup against questions with known answers.
            </EmptyState>
          ) : (
            <EmptyState title="No experiments yet" action={newButton}>
              Start with retrieval modes to see whether keyword, vector or hybrid search suits your documents.
            </EmptyState>
          )
        ) : (
          <>
            {experiments.length > 1 && (
              <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-2.5">
                <p className="text-sm text-soft">
                  {compareIds.length < 2
                    ? "Select two or more experiments to compare them."
                    : `${compareIds.length} selected`}
                </p>
                <div className="flex gap-1">
                  {compareIds.length > 0 && (
                    <Button variant="quiet" size="sm" onClick={() => setCompareIds([])}>
                      Clear
                    </Button>
                  )}
                  <Button size="sm" disabled={compareIds.length < 2} busy={comparing} onClick={() => void compare()}>
                    <GitCompare className="h-4 w-4" aria-hidden="true" />
                    Compare
                  </Button>
                </div>
              </div>
            )}
            <Table head={["Experiment", "Status", "Progress", "Actions"]}>
              {experiments.map((exp) => (
                <Tr key={exp.id}>
                  <Td>
                    <div className="flex items-start gap-3">
                      {experiments.length > 1 && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${exp.name} to compare`}
                          checked={compareIds.includes(exp.id)}
                          onChange={() =>
                            setCompareIds((prev) =>
                              prev.includes(exp.id) ? prev.filter((x) => x !== exp.id) : [...prev, exp.id]
                            )
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 accent-pen"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="break-words font-medium">{exp.name}</p>
                        <p className="text-meta text-soft">{RQ_INFO[exp.rq_type]?.label ?? exp.rq_type}</p>
                      </div>
                    </div>
                  </Td>
                  <Td label="Status">
                    <Status value={exp.status} />
                    {exp.error_message && (
                      <p className="max-w-[36ch] break-words text-meta text-soft">{exp.error_message}</p>
                    )}
                  </Td>
                  <Td label="Progress">
                    <Progress done={exp.completed_items} total={exp.total_items} label={`${exp.name} progress`} />
                  </Td>
                  <RowActions>
                    {exp.status === "running" && (
                      <Button
                        size="sm"
                        onClick={() =>
                          void act(
                            () => apiClient.updateExperiment(exp.id, { status: "paused" }).then(loadAll),
                            "Couldn't pause the experiment. Try again."
                          )
                        }
                      >
                        <Pause className="h-4 w-4" aria-hidden="true" />
                        Pause
                      </Button>
                    )}
                    {(exp.status === "paused" || exp.status === "failed" || exp.status === "queued") && (
                      <Button
                        size="sm"
                        onClick={() =>
                          void act(
                            () => apiClient.resumeExperiment(exp.id).then(loadAll),
                            "Couldn't resume the experiment. Try again."
                          )
                        }
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        Resume
                      </Button>
                    )}
                    <Link href={`/experiments/${exp.id}`} className={buttonClass("secondary", "sm")}>
                      View results
                    </Link>
                    <IconButton
                      label={`Download ${exp.name} as CSV`}
                      onClick={() =>
                        void act(
                          () =>
                            downloadAuthorizedCsv(
                              `/api/v1/experiments/${exp.id}/export.csv`,
                              `experiment-${exp.id}.csv`
                            ),
                          "The download didn't work. Try again."
                        )
                      }
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                    <IconButton label={`Delete ${exp.name}`} onClick={() => setDeleting(exp)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                  </RowActions>
                </Tr>
              ))}
            </Table>
          </>
        )}
      </Panel>

      {form && (
        <NewExperimentDialog
          questionSets={questionSets}
          initialSetId={form.setId}
          health={health}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            setError(null);
            void loadAll();
          }}
        />
      )}
      {compared && (
        <Dialog title="Compare experiments" size="lg" onClose={() => setCompared(null)}>
          <div className="min-h-0 overflow-y-auto">
            <MetricsTable
              rows={compared.flatMap((exp) =>
                exp.runs.map((run) => ({
                  id: run.id,
                  label: armLabel(run.arm_label),
                  sub: exp.name,
                  metrics: run.metrics_json,
                }))
              )}
            />
          </div>
        </Dialog>
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this experiment?"
          confirmLabel="Delete experiment"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await apiClient.deleteExperiment(deleting.id);
            setCompareIds((prev) => prev.filter((x) => x !== deleting.id));
            void loadAll();
          }}
        >
          <strong className="font-medium">{deleting.name}</strong> and all its results will be removed. Its question set
          stays. This can&apos;t be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}
