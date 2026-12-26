"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  Button,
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
import type { QuestionSetSummary } from "@/types/api";

function SetDialog({
  set,
  onClose,
  onDone,
}: {
  set: QuestionSetSummary | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(set?.name ?? "");
  const [description, setDescription] = useState(set?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (set) await apiClient.updateQuestionSet(set.id, { name, description });
      else await apiClient.createQuestionSet({ name, description });
      onDone();
    } catch (err) {
      setError(errorText(err, "The question set wasn't saved. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title={set ? "Edit question set" : "Create question set"} busy={busy} onClose={onClose}>
      <DialogForm
        submitLabel={set ? "Save" : "Create set"}
        busyLabel={set ? "Saving…" : "Creating…"}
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
            placeholder="Paper benchmark v1"
            className="control"
          />
        </Field>
        <Field label="Description (optional)">
          <textarea
            rows={3}
            maxLength={4000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Which documents it covers and how it was labelled"
            className="control"
          />
        </Field>
      </DialogForm>
    </Dialog>
  );
}

export default function QuestionSetsPage() {
  const { user, loading: authLoading } = useAuth();
  const [sets, setSets] = useState<QuestionSetSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ set: QuestionSetSummary | null } | null>(null);
  const [deleting, setDeleting] = useState<QuestionSetSummary | null>(null);

  const loadSets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSets(await apiClient.listQuestionSets());
    } catch (err) {
      setError(errorText(err, "Couldn't load your question sets. Check your connection and reload the page."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) void loadSets();
  }, [authLoading, user, loadSets]);

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <SignInPrompt>Sign in to build question sets and label their evidence.</SignInPrompt>;

  const createButton = (
    <Button variant="primary" onClick={() => setForm({ set: null })}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      Create question set
    </Button>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Question sets" actions={createButton}>
        Questions with known answers and evidence. Experiments use them to score retrieval and answers.
      </PageHeader>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      <Panel>
        {sets === null ? (
          loading && <Loading>Loading question sets…</Loading>
        ) : sets.length === 0 ? (
          <EmptyState title="No question sets yet" action={createButton}>
            You need at least one set of questions before you can run an experiment.
          </EmptyState>
        ) : (
          <Table head={["Question set", "Questions", "Actions"]}>
            {sets.map((qs) => (
              <Tr key={qs.id}>
                <Td>
                  <p className="font-medium">{qs.name}</p>
                  {qs.description && <p className="max-w-[70ch] text-meta text-soft">{qs.description}</p>}
                </Td>
                <Td label="Questions" className="tabular-nums">
                  {qs.question_count}
                </Td>
                <RowActions>
                  <Link href={`/question-sets/${qs.id}`} className={buttonClass("secondary", "sm")}>
                    View questions
                  </Link>
                  <IconButton label={`Edit ${qs.name}`} onClick={() => setForm({ set: qs })}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton label={`Delete ${qs.name}`} onClick={() => setDeleting(qs)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                </RowActions>
              </Tr>
            ))}
          </Table>
        )}
      </Panel>

      {form && (
        <SetDialog
          set={form.set}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            void loadSets();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this question set?"
          confirmLabel="Delete question set"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await apiClient.deleteQuestionSet(deleting.id);
            void loadSets();
          }}
        >
          <strong className="font-medium">{deleting.name}</strong> and its{" "}
          {plural(deleting.question_count, "question")} will be removed, along with{" "}
          <strong className="font-medium">every experiment that used this set and its results</strong>. This can&apos;t
          be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}
