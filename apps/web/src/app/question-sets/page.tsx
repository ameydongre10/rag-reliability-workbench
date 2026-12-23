"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import { ApiError, apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { QuestionSetSummary } from "@/types/api";

export default function QuestionSetsPage() {
  const { user, loading: authLoading } = useAuth();
  const [sets, setSets] = useState<QuestionSetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const [editing, setEditing] = useState<QuestionSetSummary | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");

  const loadSets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSets(await apiClient.listQuestionSets());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load question sets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadSets();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadSets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await apiClient.createQuestionSet({ name, description });
      setName("");
      setDescription("");
      await loadSets();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create question set.");
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    try {
      await apiClient.updateQuestionSet(editing.id, { name: editName, description: editDesc });
      setEditing(null);
      await loadSets();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update question set.");
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiClient.deleteQuestionSet(id);
      await loadSets();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed.");
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6">
        <p className="text-sm mb-3">Sign in to manage question sets and gold passage labels.</p>
        <Link href="/login" className="underline text-xs font-semibold">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-rule-light dark:border-rule-dark pb-4">
        <h1 className="text-lg font-semibold tracking-tight">
          Question Sets &amp; Gold Passage Labeling
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Create evaluation question sets, attach gold chunk IDs / passages for Recall@k, MRR, and
          nDCG, and record human RQ3 faithfulness/citation labels.
        </p>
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
        className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
      >
        <div className="md:col-span-2">
          <label htmlFor="qs-name" className="block text-xs font-medium mb-1">
            Question Set Name
          </label>
          <input
            id="qs-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Paper Benchmark v1 (RQ1-RQ5)"
            className="w-full h-10 px-3 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="qs-desc" className="block text-xs font-medium mb-1">
            Description
          </label>
          <input
            id="qs-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Scope, corpus, and annotation notes"
            className="w-full h-10 px-3 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="h-10 inline-flex items-center justify-center gap-1.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {creating ? "Creating…" : "Create Set"}
        </button>
      </form>

      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
              <th className="py-2.5 px-3">Name</th>
              <th className="py-2.5 px-3">Description</th>
              <th className="py-2.5 px-3">Questions</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="py-6 px-3 font-mono text-slate-500">
                  Loading question sets…
                </td>
              </tr>
            ) : sets.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 px-3 text-center text-slate-500">
                  No question sets yet. Create one above.
                </td>
              </tr>
            ) : (
              sets.map((qs) => (
                <tr key={qs.id} className="border-b border-rule-light dark:border-rule-dark">
                  <td className="py-2.5 px-3 font-medium">{qs.name}</td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                    {qs.description || "—"}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{qs.question_count}</td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={`/question-sets/${qs.id}`}
                        className="inline-flex h-8 items-center gap-1 border border-slate-900 dark:border-slate-200 px-2.5 font-medium hover:bg-canvas-muted dark:hover:bg-slate-800"
                      >
                        Open &amp; Label
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(qs);
                          setEditName(qs.name);
                          setEditDesc(qs.description);
                        }}
                        className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(qs.id)}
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

      {editing && (
        <form
          onSubmit={handleSaveEdit}
          className="border border-slate-900 dark:border-slate-200 bg-white dark:bg-canvas-darkSurface p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Edit Question Set</h2>
            <button type="button" onClick={() => setEditing(null)} className="text-xs underline">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="h-9 px-3 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
            <input
              type="text"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="h-9 px-3 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
          <button
            type="submit"
            className="h-9 px-4 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold"
          >
            Save Changes
          </button>
        </form>
      )}
    </div>
  );
}
