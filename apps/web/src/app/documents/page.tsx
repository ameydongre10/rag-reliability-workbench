"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileUp,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { ApiError, apiClient, API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ChunkStrategy, DocumentDetail, DocumentSummary } from "@/types/api";

export default function DocumentsPage() {
  const { user, loading: authLoading } = useAuth();
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Upload form state
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [strategy, setStrategy] = useState<ChunkStrategy>("recursive");
  const [chunkSize, setChunkSize] = useState(500);
  const [chunkOverlap, setChunkOverlap] = useState(80);
  const [uploading, setUploading] = useState(false);

  // Detail & edit state
  const [selectedDoc, setSelectedDoc] = useState<DocumentDetail | null>(null);
  const [editingDoc, setEditingDoc] = useState<DocumentSummary | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStrategy, setEditStrategy] = useState<ChunkStrategy>("recursive");
  const [editSize, setEditSize] = useState(500);
  const [editOverlap, setEditOverlap] = useState(80);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiClient.listDocuments();
      setDocs(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load documents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadDocs();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadDocs]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Select a PDF, TXT, or MD file to upload.");
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      if (title.trim()) form.append("title", title.trim());
      form.append("chunk_strategy", strategy);
      form.append("chunk_size", String(chunkSize));
      form.append("chunk_overlap", String(chunkOverlap));
      await apiClient.uploadDocument(form);
      setFile(null);
      setTitle("");
      await loadDocs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleInspect = async (docId: string) => {
    setError(null);
    try {
      const detail = await apiClient.getDocument(docId);
      setSelectedDoc(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load chunks.");
    }
  };

  const startEdit = (doc: DocumentSummary) => {
    setEditingDoc(doc);
    setEditTitle(doc.title);
    setEditStrategy(doc.chunk_strategy);
    setEditSize(doc.chunk_size);
    setEditOverlap(doc.chunk_overlap);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setSavingEdit(true);
    setError(null);
    try {
      await apiClient.updateDocument(editingDoc.id, {
        title: editTitle,
        chunk_strategy: editStrategy,
        chunk_size: editSize,
        chunk_overlap: editOverlap,
      });
      setEditingDoc(null);
      await loadDocs();
      if (selectedDoc?.id === editingDoc.id) {
        const refreshed = await apiClient.getDocument(editingDoc.id);
        setSelectedDoc(refreshed);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update document.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (docId: string) => {
    setError(null);
    try {
      await apiClient.deleteDocument(docId);
      if (selectedDoc?.id === docId) setSelectedDoc(null);
      await loadDocs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed.");
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6">
        <p className="text-sm mb-3">Sign in to manage and embed your documents.</p>
        <Link href="/login" className="underline text-xs font-semibold">
          Go to Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule-light dark:border-rule-dark pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Documents &amp; Chunking Studio</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Direct browser-to-backend upload (<span className="font-mono">{API_BASE_URL}</span>).
            Supports PDF, TXT, MD with fixed, recursive, or semantic chunking.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDocs()}
          className="inline-flex h-9 items-center gap-1.5 border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface px-3 text-xs font-medium hover:bg-canvas-muted dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs text-red-900 dark:text-red-200 flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleUpload}
        className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 grid grid-cols-1 md:grid-cols-6 gap-4 items-end"
      >
        <div className="md:col-span-2">
          <label htmlFor="doc-file" className="block text-xs font-medium mb-1.5">
            File (.pdf, .txt, .md)
          </label>
          <input
            id="doc-file"
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs file:mr-3 file:py-2 file:px-3 file:border file:border-rule-light dark:file:border-rule-dark file:bg-canvas-light dark:file:bg-canvas-dark file:text-xs file:font-medium"
          />
        </div>

        <div>
          <label htmlFor="doc-title" className="block text-xs font-medium mb-1.5">
            Title (optional)
          </label>
          <input
            id="doc-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Paper / Corpus Title"
            className="w-full h-10 px-3 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
          />
        </div>

        <div>
          <label htmlFor="doc-strategy" className="block text-xs font-medium mb-1.5">
            Chunker
          </label>
          <select
            id="doc-strategy"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as ChunkStrategy)}
            className="w-full h-10 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
          >
            <option value="fixed">fixed</option>
            <option value="recursive">recursive</option>
            <option value="semantic">semantic (API)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="doc-size" className="block text-xs font-medium mb-1.5">
              Size
            </label>
            <input
              id="doc-size"
              type="number"
              min={100}
              max={4000}
              value={chunkSize}
              onChange={(e) => setChunkSize(Number(e.target.value))}
              className="w-full h-10 px-2 text-xs font-mono tabular-nums border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
          <div>
            <label htmlFor="doc-overlap" className="block text-xs font-medium mb-1.5">
              Overlap
            </label>
            <input
              id="doc-overlap"
              type="number"
              min={0}
              max={1000}
              value={chunkOverlap}
              onChange={(e) => setChunkOverlap(Number(e.target.value))}
              className="w-full h-10 px-2 text-xs font-mono tabular-nums border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
            />
          </div>
        </div>

        <div>
          <button
            type="submit"
            disabled={uploading}
            className="w-full h-10 inline-flex items-center justify-center gap-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{uploading ? "Ingesting…" : "Upload & Embed"}</span>
          </button>
        </div>
      </form>

      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted font-mono text-[11px] uppercase tracking-wider">
              <th className="py-2.5 px-3">Title / File</th>
              <th className="py-2.5 px-3">Chunker</th>
              <th className="py-2.5 px-3">Size / Overlap</th>
              <th className="py-2.5 px-3">Chunks</th>
              <th className="py-2.5 px-3">Embeddings</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="py-6 px-3 font-mono text-slate-500">
                  Loading documents…
                </td>
              </tr>
            ) : docs.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 px-3 text-center text-slate-500">
                  No documents yet. Upload a PDF, TXT, or MD file above to start.
                </td>
              </tr>
            ) : (
              docs.map((doc) => (
                <tr
                  key={doc.id}
                  className="border-b border-rule-light dark:border-rule-dark hover:bg-canvas-light dark:hover:bg-slate-800/50"
                >
                  <td className="py-2.5 px-3">
                    <div className="font-medium">{doc.title}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {doc.filename} ({(doc.file_size_bytes / 1024).toFixed(1)} KB)
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono">{doc.chunk_strategy}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {doc.chunk_size} / {doc.chunk_overlap}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{doc.chunk_count}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    {doc.embedding_provider}/{doc.embedding_model} ({doc.embedding_dim}d)
                  </td>
                  <td className="py-2.5 px-3">
                    {doc.status === "ready" ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-mono">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {doc.status}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleInspect(doc.id)}
                        className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2 hover:bg-canvas-muted dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Chunks
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(doc)}
                        className="inline-flex h-8 items-center gap-1 border border-rule-light dark:border-rule-dark px-2 hover:bg-canvas-muted dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(doc.id)}
                        className="inline-flex h-8 items-center gap-1 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 px-2 hover:bg-red-50 dark:hover:bg-red-950/50"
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

      {editingDoc && (
        <form
          onSubmit={handleSaveEdit}
          className="border border-slate-900 dark:border-slate-200 bg-white dark:bg-canvas-darkSurface p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-rule-light dark:border-rule-dark pb-2">
            <h2 className="text-sm font-semibold">Edit / Re-chunk: {editingDoc.title}</h2>
            <button
              type="button"
              onClick={() => setEditingDoc(null)}
              className="text-xs underline"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Title</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Chunker</label>
              <select
                value={editStrategy}
                onChange={(e) => setEditStrategy(e.target.value as ChunkStrategy)}
                className="w-full h-9 px-2.5 text-xs border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              >
                <option value="fixed">fixed</option>
                <option value="recursive">recursive</option>
                <option value="semantic">semantic</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Chunk size</label>
              <input
                type="number"
                min={100}
                max={4000}
                value={editSize}
                onChange={(e) => setEditSize(Number(e.target.value))}
                className="w-full h-9 px-2.5 text-xs font-mono border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Chunk overlap</label>
              <input
                type="number"
                min={0}
                max={1000}
                value={editOverlap}
                onChange={(e) => setEditOverlap(Number(e.target.value))}
                className="w-full h-9 px-2.5 text-xs font-mono border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingEdit}
            className="h-9 px-4 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold"
          >
            {savingEdit ? "Re-chunking & Embedding…" : "Save & Re-embed"}
          </button>
        </form>
      )}

      {selectedDoc && (
        <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-rule-light dark:border-rule-dark pb-2">
            <h2 className="text-sm font-semibold">
              Chunks for {selectedDoc.title}{" "}
              <span className="font-mono text-xs text-slate-500">
                ({selectedDoc.chunks.length} shown)
              </span>
            </h2>
            <button
              type="button"
              onClick={() => setSelectedDoc(null)}
              className="text-xs underline"
            >
              Close
            </button>
          </div>
          <div className="divide-y divide-rule-light dark:divide-rule-dark max-h-96 overflow-y-auto">
            {selectedDoc.chunks.map((c) => (
              <div key={c.id} className="py-3 text-xs space-y-1">
                <div className="font-mono text-[11px] text-slate-500 flex flex-wrap gap-3">
                  <span>#{c.chunk_index}</span>
                  <span>id:{c.id}</span>
                  <span className="tabular-nums">{c.token_count} tok</span>
                  <span className="tabular-nums">
                    chars {c.char_start}–{c.char_end}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{c.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
