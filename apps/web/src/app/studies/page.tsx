"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Download, Pencil, Plus, Trash2, XCircle } from "lucide-react";
import { ApiError, apiClient, downloadAuthorizedCsv } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ResearchStudy, ScreeningStage, StudyExtractionData } from "@/types/api";

const STAGES: Array<{ key: ScreeningStage | "all"; label: string }> = [
  { key: "all", label: "All" },
  { key: "identified", label: "Identified" },
  { key: "title_abstract", label: "Title / Abstract" },
  { key: "full_text", label: "Full Text" },
  { key: "included", label: "Included" },
  { key: "excluded", label: "Excluded" },
];

const EMPTY_EXTRACTION: StudyExtractionData = {
  study_design: "",
  corpus_dataset: "",
  chunking_methods: "",
  retrieval_methods: "",
  reranking_methods: "",
  evaluation_metrics: "",
  main_findings: "",
  limitations: "",
  quality_notes: "",
};

export default function StudiesPage() {
  const { user, loading: authLoading } = useAuth();
  const [studies, setStudies] = useState<ResearchStudy[]>([]);
  const [stageFilter, setStageFilter] = useState<ScreeningStage | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [authors, setAuthors] = useState("");
  const [year, setYear] = useState<string>("2025");
  const [venue, setVenue] = useState("");
  const [doiUrl, setDoiUrl] = useState("");
  const [stage, setStage] = useState<ScreeningStage>("identified");
  const [exclusionReason, setExclusionReason] = useState("");
  const [screeningNotes, setScreeningNotes] = useState("");
  const [extraction, setExtraction] = useState<StudyExtractionData>(EMPTY_EXTRACTION);
  const [saving, setSaving] = useState(false);

  const loadStudies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStudies(await apiClient.listStudies());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load studies.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadStudies();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadStudies]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setAuthors("");
    setYear("2025");
    setVenue("");
    setDoiUrl("");
    setStage("identified");
    setExclusionReason("");
    setScreeningNotes("");
    setExtraction(EMPTY_EXTRACTION);
  };

  const startEdit = (s: ResearchStudy) => {
    setEditingId(s.id);
    setTitle(s.title);
    setAuthors(s.authors);
    setYear(s.year ? String(s.year) : "");
    setVenue(s.venue || "");
    setDoiUrl(s.doi_or_url || "");
    setStage(s.screening_stage);
    setExclusionReason(s.exclusion_reason || "");
    setScreeningNotes(s.screening_notes || "");
    setExtraction({ ...EMPTY_EXTRACTION, ...(s.extraction_json || {}) });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      title,
      authors,
      year: year.trim() ? Number(year) : null,
      venue: venue.trim() || null,
      doi_or_url: doiUrl.trim() || null,
      screening_stage: stage,
      exclusion_reason: exclusionReason.trim() || null,
      screening_notes: screeningNotes.trim() || null,
      extraction_json: extraction,
    };
    try {
      if (editingId) {
        await apiClient.updateStudy(editingId, payload);
      } else {
        await apiClient.createStudy(payload);
      }
      resetForm();
      await loadStudies();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save study.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiClient.deleteStudy(id);
      if (editingId === id) resetForm();
      await loadStudies();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete study.");
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6">
        <p className="text-sm mb-3">Sign in to manage research study screening and extraction.</p>
        <Link href="/login" className="underline text-xs font-semibold">
          Sign in
        </Link>
      </div>
    );
  }

  const visibleStudies =
    stageFilter === "all"
      ? studies
      : studies.filter((s) => s.screening_stage === stageFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule-light dark:border-rule-dark pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Research Study Manager (Screening &amp; Extraction)
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Track systematic review screening stages and structured RAG methodology extraction.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            void downloadAuthorizedCsv("/api/v1/studies/export.csv", "research-studies.csv")
          }
          className="inline-flex h-9 items-center gap-1.5 border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface px-3 text-xs font-medium"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export Studies CSV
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

      <div className="flex flex-wrap gap-1">
        {STAGES.map((st) => {
          const count =
            st.key === "all"
              ? studies.length
              : studies.filter((s) => s.screening_stage === st.key).length;
          const active = stageFilter === st.key;
          return (
            <button
              key={st.key}
              type="button"
              onClick={() => setStageFilter(st.key)}
              className={`h-9 px-3 text-xs font-mono border ${
                active
                  ? "border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950"
                  : "border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface"
              }`}
            >
              {st.label} ({count})
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleSubmit}
        className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-rule-light dark:border-rule-dark pb-2">
          <h2 className="text-sm font-semibold">
            {editingId ? "Edit Screening & Data Extraction" : "Add Study Record"}
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs underline">
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <div className="md:col-span-2">
            <label htmlFor="st-title" className="block text-xs font-medium mb-1">
              Paper Title
            </label>
            <input
              id="st-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
          <div>
            <label htmlFor="st-authors" className="block text-xs font-medium mb-1">
              Authors
            </label>
            <input
              id="st-authors"
              type="text"
              value={authors}
              onChange={(e) => setAuthors(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
          <div>
            <label htmlFor="st-year" className="block text-xs font-medium mb-1">
              Year
            </label>
            <input
              id="st-year"
              type="number"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full h-9 px-2.5 text-xs font-mono border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
          <div>
            <label htmlFor="st-venue" className="block text-xs font-medium mb-1">
              Venue / DOI
            </label>
            <input
              id="st-venue"
              type="text"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="ACL / arXiv"
              className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
          <div>
            <label htmlFor="st-stage" className="block text-xs font-medium mb-1">
              Screening Stage
            </label>
            <select
              id="st-stage"
              value={stage}
              onChange={(e) => setStage(e.target.value as ScreeningStage)}
              className="w-full h-9 px-2 text-xs font-mono border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            >
              <option value="identified">identified</option>
              <option value="title_abstract">title_abstract</option>
              <option value="full_text">full_text</option>
              <option value="included">included</option>
              <option value="excluded">excluded</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            placeholder="DOI or URL"
            value={doiUrl}
            onChange={(e) => setDoiUrl(e.target.value)}
            className="h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
          />
          <input
            type="text"
            placeholder="Exclusion reason (if excluded)"
            value={exclusionReason}
            onChange={(e) => setExclusionReason(e.target.value)}
            className="h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
          />
          <input
            type="text"
            placeholder="Screening notes"
            value={screeningNotes}
            onChange={(e) => setScreeningNotes(e.target.value)}
            className="h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-rule-light dark:border-rule-dark">
          {(
            [
              ["study_design", "Study Design"],
              ["corpus_dataset", "Corpus / Dataset"],
              ["chunking_methods", "Chunking Methods"],
              ["retrieval_methods", "Retrieval Methods"],
              ["reranking_methods", "Reranking Methods"],
              ["evaluation_metrics", "Evaluation Metrics"],
              ["main_findings", "Main Findings"],
              ["limitations", "Limitations"],
              ["quality_notes", "Quality / Reproducibility Notes"],
            ] as Array<[keyof StudyExtractionData, string]>
          ).map(([key, label]) => (
            <div key={key}>
              <label className="block text-[11px] font-mono text-slate-500 mb-1">{label}</label>
              <input
                type="text"
                value={extraction[key]}
                onChange={(e) => setExtraction((prev) => ({ ...prev, [key]: e.target.value }))}
                className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              />
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 inline-flex items-center gap-1.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {saving ? "Saving…" : editingId ? "Update Study" : "Add Study"}
        </button>
      </form>

      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase">
              <th className="py-2.5 px-3">Study</th>
              <th className="py-2.5 px-3">Stage</th>
              <th className="py-2.5 px-3">Methods Extracted</th>
              <th className="py-2.5 px-3">Findings</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="py-6 px-3 font-mono text-slate-500">
                  Loading studies…
                </td>
              </tr>
            ) : visibleStudies.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 px-3 text-center text-slate-500">
                  No studies in this stage.
                </td>
              </tr>
            ) : (
              visibleStudies.map((s) => (
                <tr key={s.id} className="border-b border-rule-light dark:border-rule-dark align-top">
                  <td className="py-2.5 px-3 max-w-sm">
                    <div className="font-medium">{s.title}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {s.authors || "Unknown"} {s.year ? `(${s.year})` : ""}{" "}
                      {s.venue ? `· ${s.venue}` : ""}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                    {s.screening_stage === "included" ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        included
                      </span>
                    ) : s.screening_stage === "excluded" ? (
                      <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        excluded
                      </span>
                    ) : (
                      <span>{s.screening_stage}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] font-mono">
                    <div>Chunk: {s.extraction_json?.chunking_methods || "—"}</div>
                    <div>Ret: {s.extraction_json?.retrieval_methods || "—"}</div>
                    <div>Rerank: {s.extraction_json?.reranking_methods || "—"}</div>
                  </td>
                  <td className="py-2.5 px-3 max-w-sm">
                    {s.extraction_json?.main_findings || s.screening_notes || "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(s)}
                        className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(s.id)}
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
