"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Check, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { ApiError, apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type {
  DocumentChunk,
  HumanCitationLabel,
  HumanFaithfulnessLabel,
  QuestionItem,
  QuestionSetDetail,
} from "@/types/api";

export default function QuestionSetDetailPage() {
  const params = useParams<{ id: string }>();
  const setId = params.id;
  const { user, loading: authLoading } = useAuth();

  const [detail, setDetail] = useState<QuestionSetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [refAnswer, setRefAnswer] = useState("");
  const [unanswerable, setUnanswerable] = useState(false);
  const [goldChunkIds, setGoldChunkIds] = useState<string[]>([]);
  const [goldSnippet, setGoldSnippet] = useState("");
  const [humanFaith, setHumanFaith] = useState<HumanFaithfulnessLabel | "">("");
  const [humanCite, setHumanCite] = useState<HumanCitationLabel | "">("");
  const [humanNotes, setHumanNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Chunk search for gold labeling
  const [chunkQuery, setChunkQuery] = useState("");
  const [chunkHits, setChunkHits] = useState<DocumentChunk[]>([]);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDetail(await apiClient.getQuestionSet(setId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load question set.");
    } finally {
      setLoading(false);
    }
  }, [setId]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadDetail();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadDetail]);

  const resetForm = () => {
    setEditingId(null);
    setPrompt("");
    setRefAnswer("");
    setUnanswerable(false);
    setGoldChunkIds([]);
    setGoldSnippet("");
    setHumanFaith("");
    setHumanCite("");
    setHumanNotes("");
  };

  const loadForEdit = (q: QuestionItem) => {
    setEditingId(q.id);
    setPrompt(q.prompt);
    setRefAnswer(q.reference_answer || "");
    setUnanswerable(q.unanswerable);
    setGoldChunkIds(q.gold_chunk_ids || []);
    setGoldSnippet(q.gold_passages?.[0]?.text_snippet || "");
    setHumanFaith(q.human_faithfulness_label || "");
    setHumanCite(q.human_citation_label || "");
    setHumanNotes(q.human_notes || "");
  };

  const handleChunkSearch = async () => {
    if (!chunkQuery.trim()) return;
    try {
      setChunkHits(await apiClient.searchChunks(chunkQuery.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Chunk search failed.");
    }
  };

  const toggleGoldChunk = (cid: string) => {
    setGoldChunkIds((prev) =>
      prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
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
      if (editingId) {
        await apiClient.updateQuestion(editingId, payload);
      } else {
        await apiClient.createQuestion(setId, payload);
      }
      resetForm();
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save question.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (qid: string) => {
    setError(null);
    try {
      await apiClient.deleteQuestion(qid);
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete question.");
    }
  };

  if (loading) {
    return <div className="p-6 text-xs font-mono">Loading question set…</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule-light dark:border-rule-dark pb-4">
        <div>
          <Link
            href="/question-sets"
            className="inline-flex items-center gap-1 text-xs underline text-slate-600 dark:text-slate-400 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All Question Sets
          </Link>
          <h1 className="text-lg font-semibold tracking-tight">{detail?.name || "Question Set"}</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">{detail?.description}</p>
        </div>
        <Link
          href="/experiments"
          className="inline-flex h-9 items-center bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 px-3 text-xs font-semibold"
        >
          Run Experiment on Set →
        </Link>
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
        onSubmit={handleSave}
        className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-rule-light dark:border-rule-dark pb-2">
          <h2 className="text-sm font-semibold">
            {editingId ? "Edit Question & Gold Labels" : "Add Question & Gold Labels"}
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs underline">
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="q-prompt" className="block text-xs font-medium mb-1">
              Question Prompt
            </label>
            <textarea
              id="q-prompt"
              required
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full p-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
          <div>
            <label htmlFor="q-ref" className="block text-xs font-medium mb-1">
              Reference Answer (for RQ4/RQ5 correctness &amp; judge checks)
            </label>
            <textarea
              id="q-ref"
              rows={2}
              value={refAnswer}
              onChange={(e) => setRefAnswer(e.target.value)}
              className="w-full p-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="q-snippet" className="block text-xs font-medium mb-1">
              Gold Passage Text Snippet (optional)
            </label>
            <input
              id="q-snippet"
              type="text"
              value={goldSnippet}
              onChange={(e) => setGoldSnippet(e.target.value)}
              placeholder="Substring expected in relevant chunk"
              className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>

          <div>
            <label htmlFor="q-hfaith" className="block text-xs font-medium mb-1">
              Human Faithfulness Label (RQ3)
            </label>
            <select
              id="q-hfaith"
              value={humanFaith}
              onChange={(e) => setHumanFaith(e.target.value as HumanFaithfulnessLabel | "")}
              className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              <option value="">Unlabeled</option>
              <option value="faithful">faithful</option>
              <option value="partial">partial</option>
              <option value="unfaithful">unfaithful</option>
            </select>
          </div>

          <div>
            <label htmlFor="q-hcite" className="block text-xs font-medium mb-1">
              Human Citation Label (RQ3)
            </label>
            <select
              id="q-hcite"
              value={humanCite}
              onChange={(e) => setHumanCite(e.target.value as HumanCitationLabel | "")}
              className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              <option value="">Unlabeled</option>
              <option value="valid">valid</option>
              <option value="invalid">invalid</option>
              <option value="missing">missing</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-xs h-9 cursor-pointer">
            <input
              type="checkbox"
              checked={unanswerable}
              onChange={(e) => setUnanswerable(e.target.checked)}
            />
            <span>Unanswerable (expects abstention)</span>
          </label>
        </div>

        <div className="border-t border-rule-light dark:border-rule-dark pt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium">
              Gold Chunk Picker ({goldChunkIds.length} selected):
            </span>
            <input
              type="text"
              value={chunkQuery}
              onChange={(e) => setChunkQuery(e.target.value)}
              placeholder="Search uploaded chunks by keyword…"
              className="h-8 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark w-64"
            />
            <button
              type="button"
              onClick={() => void handleChunkSearch()}
              className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2.5 text-xs"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Find Chunks
            </button>
          </div>

          {chunkHits.length > 0 && (
            <div className="max-h-48 overflow-y-auto border border-rule-light dark:border-rule-dark divide-y divide-rule-light dark:divide-rule-dark">
              {chunkHits.map((c) => {
                const selected = goldChunkIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleGoldChunk(c.id)}
                    className={`w-full text-left p-2 text-xs flex items-start gap-2 ${
                      selected ? "bg-emerald-50 dark:bg-emerald-950/40" : ""
                    }`}
                  >
                    <span className="font-mono shrink-0 mt-0.5">
                      {selected ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : "+"}
                    </span>
                    <div>
                      <span className="font-mono text-[11px] text-slate-500">
                        chunk:{c.id.slice(0, 8)} (#{c.chunk_index})
                      </span>
                      <p className="line-clamp-2">{c.content}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 inline-flex items-center gap-1.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {saving ? "Saving…" : editingId ? "Update Question" : "Add Question"}
        </button>
      </form>

      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
              <th className="py-2.5 px-3">Question &amp; Reference</th>
              <th className="py-2.5 px-3">Gold Labels</th>
              <th className="py-2.5 px-3">Human RQ3 Labels</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!detail?.questions.length ? (
              <tr>
                <td colSpan={4} className="py-8 px-3 text-center text-slate-500">
                  No questions in this set yet.
                </td>
              </tr>
            ) : (
              detail.questions.map((q) => (
                <tr key={q.id} className="border-b border-rule-light dark:border-rule-dark align-top">
                  <td className="py-2.5 px-3 max-w-md">
                    <div className="font-medium">{q.prompt}</div>
                    {q.reference_answer && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                        Ref: {q.reference_answer}
                      </div>
                    )}
                    {q.unanswerable && (
                      <span className="inline-block mt-1 font-mono text-[10px] border border-amber-500 px-1.5 py-0.5 text-amber-800 dark:text-amber-300">
                        UNANSWERABLE
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    <div>{q.gold_chunk_ids.length} gold chunk(s)</div>
                    <div>{q.gold_passages.length} passage snippet(s)</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    <div>faith: {q.human_faithfulness_label || "—"}</div>
                    <div>cite: {q.human_citation_label || "—"}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => loadForEdit(q)}
                        className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(q.id)}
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
    </div>
  );
}
