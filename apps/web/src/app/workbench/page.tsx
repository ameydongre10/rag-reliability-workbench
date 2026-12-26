"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnswerView } from "@/components/AnswerView";
import { ExampleResult } from "@/components/ExampleResult";
import { RerankerField, TopFields, defaultReranker } from "@/components/RetrievalFields";
import {
  Button,
  EmptyState,
  ErrorNotice,
  Field,
  Loading,
  PageHeader,
  Panel,
  buttonClass,
} from "@/components/ui";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RETRIEVAL_LABELS, errorText } from "@/lib/format";
import type {
  DocumentSummary,
  HealthResponse,
  RagQueryResponse,
  RerankerMode,
  RetrievalMode,
} from "@/types/api";

function Welcome() {
  return (
    <div className="space-y-12">
      <div className="max-w-3xl pt-4 sm:pt-8">
        <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-[2.75rem] sm:leading-[1.1]">
          Check whether your RAG answers are backed by the right evidence
        </h1>
        <p className="mt-4 max-w-[62ch] text-pretty text-base leading-7 text-soft">
          Upload documents, ask a question, and see which passages were found, how reranking moved them, and
          which ones the answer cites. Then compare setups on your own question sets.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/register" className={buttonClass("primary")}>
            Create account
          </Link>
          <Link href="/login" className={buttonClass()}>
            Sign in
          </Link>
        </div>
      </div>
      <ExampleResult />
    </div>
  );
}

export default function WorkbenchPage() {
  const { user, loading: authLoading } = useAuth();
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode>("hybrid");
  const [rerankerMode, setRerankerMode] = useState<RerankerMode>("llm");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [topN, setTopN] = useState(12);
  const [topK, setTopK] = useState(4);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RagQueryResponse | null>(null);

  const loadDocs = useCallback(async () => {
    setDocsError(null);
    try {
      setDocs((await apiClient.listDocuments()).filter((d) => d.status === "ready"));
    } catch (err) {
      setDocsError(errorText(err, "Couldn't load your documents. Check your connection and try again."));
    }
  }, []);

  useEffect(() => {
    void apiClient
      .health(6000)
      .then((h) => {
        setHealth(h);
        const def = defaultReranker(h);
        if (def) setRerankerMode(def);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authLoading && user) void loadDocs();
  }, [authLoading, user, loadDocs]);

  const runQuery = async () => {
    setError(null);
    setResult(null);
    setRunning(true);
    try {
      setResult(
        await apiClient.queryRag({
          question,
          document_ids: selectedDocIds,
          retrieval_mode: retrievalMode,
          top_n: topN,
          top_k: topK,
          reranker_mode: rerankerMode,
        })
      );
    } catch (err) {
      setError(errorText(err, "The question didn't go through. Check your connection and try again."));
    } finally {
      setRunning(false);
    }
  };

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <Welcome />;

  const noDocs = docs !== null && docs.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Workbench">
        Ask a question and see which passages were found, how reranking moved them, and which the answer cites.
      </PageHeader>

      {docsError && (
        <ErrorNotice>
          {docsError}{" "}
          <button type="button" onClick={() => void loadDocs()} className="font-medium underline underline-offset-4">
            Try again
          </button>
        </ErrorNotice>
      )}

      <Panel>
        {noDocs ? (
          <EmptyState
            title="Add a document to start"
            action={
              <Link href="/documents" className={buttonClass("primary")}>
                Go to documents
              </Link>
            }
          >
            Answers come only from documents you upload. PDF, text and Markdown files work.
          </EmptyState>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runQuery();
            }}
          >
            <div className="space-y-5 px-4 py-5 sm:px-6">
              <Field label="Question">
                <textarea
                  required
                  minLength={2}
                  maxLength={4000}
                  rows={2}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (!running) e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder="Ask something your documents should answer"
                  className="control !text-base"
                />
              </Field>

              <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
                <Field label="Retrieval">
                  <select
                    value={retrievalMode}
                    onChange={(e) => setRetrievalMode(e.target.value as RetrievalMode)}
                    className="control"
                  >
                    {Object.entries(RETRIEVAL_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                <RerankerField value={rerankerMode} onChange={setRerankerMode} health={health} />
                <TopFields topN={topN} topK={topK} onTopN={setTopN} onTopK={setTopK} />
              </div>

              {docs && docs.length > 0 && (
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium">
                    Documents to search{" "}
                    <span className="font-normal text-soft">
                      {selectedDocIds.length === 0 ? `(all ${docs.length})` : `(${selectedDocIds.length} of ${docs.length})`}
                    </span>
                  </legend>
                  <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto p-0.5">
                    {docs.map((doc) => {
                      const checked = selectedDocIds.includes(doc.id);
                      return (
                        <label
                          key={doc.id}
                          className={`flex max-w-full cursor-pointer items-center gap-2 border px-3 py-1.5 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-pen ${
                            checked ? "border-pen bg-sunk" : "border-rule hover:border-field"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedDocIds((prev) =>
                                checked ? prev.filter((x) => x !== doc.id) : [...prev, doc.id]
                              )
                            }
                            className="h-4 w-4 shrink-0 accent-pen outline-none"
                          />
                          <span className="truncate">{doc.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-rule px-4 py-4 sm:px-6">
              {selectedDocIds.length > 0 && (
                <Button variant="quiet" onClick={() => setSelectedDocIds([])}>
                  Search all documents
                </Button>
              )}
              <Button type="submit" variant="primary" busy={running} className="max-sm:w-full">
                {running ? "Running…" : "Run query"}
              </Button>
            </div>
          </form>
        )}
      </Panel>

      <div aria-live="polite">
        {running && (
          <Panel>
            <Loading>Finding passages and writing the answer…</Loading>
          </Panel>
        )}
      </div>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      {result && (
        <section aria-labelledby="result-heading" className="space-y-3">
          <h2 id="result-heading" className="max-w-[80ch] break-words text-lg font-semibold tracking-tight">
            {result.question}
          </h2>
          <AnswerView result={result} />
        </section>
      )}
    </div>
  );
}
