"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Pencil, Plus, Trash2, X } from "lucide-react";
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
  Table,
  Td,
  Tr,
  buttonClass,
} from "@/components/ui";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorText, plural } from "@/lib/format";
import type {
  DocumentChunk,
  HumanCitationLabel,
  HumanFaithfulnessLabel,
  QuestionItem,
  QuestionSetDetail,
} from "@/types/api";

const FAITHFULNESS: Record<HumanFaithfulnessLabel, string> = {
  faithful: "Faithful",
  partial: "Partly faithful",
  unfaithful: "Unfaithful",
};
const CITATION: Record<HumanCitationLabel, string> = {
  valid: "Valid",
  invalid: "Invalid",
  missing: "Missing",
};

function GoldChunkPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<DocumentChunk[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setHits(await apiClient.searchChunks(query.trim()));
    } catch (err) {
      setError(errorText(err, "The search didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <Field label="Find the chunks that hold the answer" className="min-w-0 flex-1">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Enter here searches; without this it would submit the question form.
              if (e.key === "Enter") {
                e.preventDefault();
                void search();
              }
            }}
            placeholder="Keyword from the passage"
            className="control"
          />
        </Field>
        <Button onClick={() => void search()} busy={busy}>
          Search
        </Button>
      </div>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {hits !== null &&
        (hits.length === 0 ? (
          <p className="text-sm text-soft">No chunks contain that text. Try another word.</p>
        ) : (
          <ul className="max-h-60 divide-y divide-rule overflow-y-auto border border-rule">
            {hits.map((c) => (
              <li key={c.id}>
                <label
                  className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm ${
                    value.includes(c.id) ? "bg-sunk" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={value.includes(c.id)}
                    onChange={() => toggle(c.id)}
                    className="mt-1 h-4 w-4 shrink-0 accent-pen"
                  />
                  <span className="line-clamp-3">{c.content}</span>
                </label>
              </li>
            ))}
          </ul>
        ))}
      {value.length > 0 && (
        <div>
          <p className="text-sm">{plural(value.length, "chunk")} marked as evidence</p>
          <ul className="mt-1.5 flex flex-wrap gap-2">
            {value.map((id) => (
              <li key={id} className="flex items-center border border-rule pl-2.5 font-mono text-xs" title={id}>
                {id.slice(0, 8)}
                <button
                  type="button"
                  aria-label={`Remove chunk ${id.slice(0, 8)}`}
                  onClick={() => toggle(id)}
                  className="flex h-8 w-8 items-center justify-center text-soft hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function QuestionDialog({
  setId,
  question,
  onClose,
  onDone,
}: {
  setId: string;
  question: QuestionItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [prompt, setPrompt] = useState(question?.prompt ?? "");
  const [refAnswer, setRefAnswer] = useState(question?.reference_answer ?? "");
  const [unanswerable, setUnanswerable] = useState(question?.unanswerable ?? false);
  const [goldChunkIds, setGoldChunkIds] = useState<string[]>(question?.gold_chunk_ids ?? []);
  const [goldSnippet, setGoldSnippet] = useState(question?.gold_passages?.[0]?.text_snippet ?? "");
  const [humanFaith, setHumanFaith] = useState<HumanFaithfulnessLabel | "">(question?.human_faithfulness_label ?? "");
  const [humanCite, setHumanCite] = useState<HumanCitationLabel | "">(question?.human_citation_label ?? "");
  const [humanNotes, setHumanNotes] = useState(question?.human_notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const payload = {
      prompt,
      reference_answer: refAnswer.trim() || null,
      unanswerable,
      gold_chunk_ids: goldChunkIds,
      gold_passages: goldSnippet.trim()
        ? [{ document_id: null, text_snippet: goldSnippet.trim(), notes: "" }]
        : [],
      human_faithfulness_label: humanFaith || null,
      human_citation_label: humanCite || null,
      human_notes: humanNotes.trim() || null,
    };
    try {
      if (question) await apiClient.updateQuestion(question.id, payload);
      else await apiClient.createQuestion(setId, payload);
      onDone();
    } catch (err) {
      setError(errorText(err, "The question wasn't saved. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title={question ? "Edit question" : "Add question"} busy={busy} onClose={onClose}>
      <DialogForm
        submitLabel={question ? "Save" : "Add question"}
        busyLabel="Saving…"
        busy={busy}
        error={error}
        onSubmit={() => void submit()}
        onCancel={onClose}
      >
        <Field label="Question">
          <textarea
            required
            minLength={2}
            maxLength={4000}
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="control"
          />
        </Field>
        <Checkbox
          checked={unanswerable}
          onChange={setUnanswerable}
          label="The documents can't answer this"
          hint="The system should abstain."
        />
        <Field label="Reference answer (optional)" hint="Used to score correctness and to check the judge for bias.">
          <textarea
            maxLength={8000}
            rows={3}
            value={refAnswer}
            onChange={(e) => setRefAnswer(e.target.value)}
            className="control"
          />
        </Field>

        <fieldset className="space-y-4 border-t border-rule pt-5">
          <legend className="float-left mb-4 w-full text-base font-semibold">Evidence</legend>
          <div className="clear-both space-y-4">
            <GoldChunkPicker value={goldChunkIds} onChange={setGoldChunkIds} />
            <Field label="Or match by text (optional)" hint="Any chunk containing this exact text counts as evidence.">
              <input
                type="text"
                maxLength={2000}
                value={goldSnippet}
                onChange={(e) => setGoldSnippet(e.target.value)}
                className="control"
              />
            </Field>
          </div>
        </fieldset>

        <fieldset className="border-t border-rule pt-5">
          <legend className="float-left mb-4 w-full text-base font-semibold">Human review</legend>
          <div className="clear-both grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Is the answer faithful?">
              <select
                value={humanFaith}
                onChange={(e) => setHumanFaith(e.target.value as HumanFaithfulnessLabel | "")}
                className="control"
              >
                <option value="">Not labelled</option>
                {Object.entries(FAITHFULNESS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Are the citations valid?">
              <select
                value={humanCite}
                onChange={(e) => setHumanCite(e.target.value as HumanCitationLabel | "")}
                className="control"
              >
                <option value="">Not labelled</option>
                {Object.entries(CITATION).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notes (optional)" className="sm:col-span-2">
              <textarea
                maxLength={2000}
                rows={2}
                value={humanNotes}
                onChange={(e) => setHumanNotes(e.target.value)}
                className="control"
              />
            </Field>
          </div>
        </fieldset>
      </DialogForm>
    </Dialog>
  );
}

export default function QuestionSetDetailPage() {
  const { id: setId } = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const [detail, setDetail] = useState<QuestionSetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ question: QuestionItem | null } | null>(null);
  const [deleting, setDeleting] = useState<QuestionItem | null>(null);

  const loadDetail = useCallback(async () => {
    setError(null);
    try {
      setDetail(await apiClient.getQuestionSet(setId));
    } catch (err) {
      setError(errorText(err, "Couldn't load this question set. Check your connection and reload the page."));
    } finally {
      setLoading(false);
    }
  }, [setId]);

  useEffect(() => {
    if (!authLoading && user) void loadDetail();
  }, [authLoading, user, loadDetail]);

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <SignInPrompt>Sign in to see this question set.</SignInPrompt>;
  if (loading) return <Loading>Loading question set…</Loading>;

  const back = (
    <Link href="/question-sets" className="inline-flex items-center gap-1.5 text-sm text-soft hover:text-ink">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Question sets
    </Link>
  );

  if (!detail) {
    return (
      <div className="space-y-4">
        {back}
        <ErrorNotice>{error || "This question set doesn't exist."}</ErrorNotice>
      </div>
    );
  }

  const addButton = (
    <Button variant="primary" onClick={() => setForm({ question: null })}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      Add question
    </Button>
  );

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {back}
        <PageHeader
          title={detail.name}
          actions={
            <>
              {detail.questions.length > 0 && (
                <Link href={`/experiments?set=${detail.id}`} className={buttonClass()}>
                  Run experiment
                </Link>
              )}
              {addButton}
            </>
          }
        >
          {detail.description}
        </PageHeader>
      </div>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      <Panel>
        {detail.questions.length === 0 ? (
          <EmptyState title="No questions yet" action={addButton}>
            Add a question, then mark the chunks that should be found for it.
          </EmptyState>
        ) : (
          <Table head={["Question", "Evidence", "Human review", "Actions"]}>
            {detail.questions.map((q) => {
              const labelled = q.gold_chunk_ids.length > 0 || q.gold_passages.length > 0;
              return (
                <Tr key={q.id}>
                  <Td>
                    <p className="max-w-[65ch] break-words font-medium">{q.prompt}</p>
                    {q.reference_answer && (
                      <p className="mt-0.5 line-clamp-3 max-w-[65ch] text-meta text-soft">{q.reference_answer}</p>
                    )}
                  </Td>
                  <Td label="Evidence">
                    {q.unanswerable ? (
                      <span className="text-warn">Should abstain</span>
                    ) : labelled ? (
                      <>
                        {q.gold_chunk_ids.length > 0 && (
                          <span className="block">{plural(q.gold_chunk_ids.length, "chunk")}</span>
                        )}
                        {q.gold_passages.length > 0 && <span className="block">Text match</span>}
                      </>
                    ) : (
                      <span className="text-soft">Not labelled</span>
                    )}
                  </Td>
                  <Td label="Human review">
                    {q.human_faithfulness_label || q.human_citation_label ? (
                      <>
                        {q.human_faithfulness_label && (
                          <span className="block">{FAITHFULNESS[q.human_faithfulness_label]}</span>
                        )}
                        {q.human_citation_label && (
                          <span className="block">Citations {CITATION[q.human_citation_label].toLowerCase()}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-soft">Not labelled</span>
                    )}
                  </Td>
                  <RowActions>
                    <Button size="sm" onClick={() => setForm({ question: q })}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit
                    </Button>
                    <IconButton label={`Delete question: ${q.prompt}`} onClick={() => setDeleting(q)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                  </RowActions>
                </Tr>
              );
            })}
          </Table>
        )}
      </Panel>

      {form && (
        <QuestionDialog
          setId={setId}
          question={form.question}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            void loadDetail();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this question?"
          confirmLabel="Delete question"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await apiClient.deleteQuestion(deleting.id);
            void loadDetail();
          }}
        >
          “{deleting.prompt}” will be removed, along with its results in past experiments. This can&apos;t be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}
