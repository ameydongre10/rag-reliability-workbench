"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Trash2, Upload } from "lucide-react";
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
  NumberInput,
  PageHeader,
  Panel,
  RowActions,
  SignInPrompt,
  Status,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorText, formatBytes, plural } from "@/lib/format";
import type { ChunkStrategy, DocumentDetail, DocumentSummary } from "@/types/api";

const STRATEGIES: Record<ChunkStrategy, { label: string; hint: string }> = {
  recursive: { label: "Recursive", hint: "Splits at headings and paragraphs first. A good default." },
  fixed: { label: "Fixed size", hint: "Equal-sized chunks. Can cut a sentence in half." },
  semantic: { label: "Semantic", hint: "Splits where the topic changes. Slower, because it uses extra embedding calls." },
};

interface Chunking {
  strategy: ChunkStrategy;
  size: number;
  overlap: number;
}

function ChunkingFields({ value, onChange }: { value: Chunking; onChange: (v: Chunking) => void }) {
  return (
    <>
      <Field label="Chunking method" hint={STRATEGIES[value.strategy].hint}>
        <select
          value={value.strategy}
          onChange={(e) => onChange({ ...value, strategy: e.target.value as ChunkStrategy })}
          className="control"
        >
          {(Object.keys(STRATEGIES) as ChunkStrategy[]).map((s) => (
            <option key={s} value={s}>
              {STRATEGIES[s].label}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Chunk size">
          <NumberInput min={100} max={4000} value={value.size} onChange={(size) => onChange({ ...value, size })} />
        </Field>
        <Field label="Overlap" hint="Must be smaller than the chunk size.">
          <NumberInput
            min={0}
            max={Math.min(1000, Math.max(0, value.size - 1))}
            value={value.overlap}
            onChange={(overlap) => onChange({ ...value, overlap })}
          />
        </Field>
      </div>
    </>
  );
}

function UploadDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [chunking, setChunking] = useState<Chunking>({ strategy: "recursive", size: 500, overlap: 80 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      if (title.trim()) form.append("title", title.trim());
      form.append("chunk_strategy", chunking.strategy);
      form.append("chunk_size", String(chunking.size));
      form.append("chunk_overlap", String(chunking.overlap));
      await apiClient.uploadDocument(form);
      onDone();
    } catch (err) {
      setError(errorText(err, "The upload didn't finish. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Upload document" busy={busy} onClose={onClose}>
      <DialogForm
        submitLabel="Upload"
        busyLabel="Uploading…"
        busy={busy}
        error={error}
        onSubmit={() => void submit()}
        onCancel={onClose}
      >
        <Field label="File" hint="PDF, TXT or MD, up to 15 MB.">
          <input
            type="file"
            required
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full border border-field bg-surface text-sm file:mr-3 file:h-10 file:border-0 file:border-r file:border-solid file:border-field file:bg-sunk file:px-4 file:text-sm file:font-medium file:text-ink"
          />
        </Field>
        <Field label="Title (optional)" hint="Uses the file name if left empty.">
          <input
            type="text"
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="control"
          />
        </Field>
        <ChunkingFields value={chunking} onChange={setChunking} />
      </DialogForm>
    </Dialog>
  );
}

function EditDialog({ doc, onClose, onDone }: { doc: DocumentSummary; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(doc.title);
  const [chunking, setChunking] = useState<Chunking>({
    strategy: doc.chunk_strategy,
    size: doc.chunk_size,
    overlap: doc.chunk_overlap,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rechunk =
    chunking.strategy !== doc.chunk_strategy ||
    chunking.size !== doc.chunk_size ||
    chunking.overlap !== doc.chunk_overlap;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      // The API re-embeds the document whenever it receives chunk settings, so send them only if they changed.
      await apiClient.updateDocument(doc.id, {
        title,
        ...(rechunk && {
          chunk_strategy: chunking.strategy,
          chunk_size: chunking.size,
          chunk_overlap: chunking.overlap,
        }),
      });
      onDone();
    } catch (err) {
      setError(errorText(err, "Your changes weren't saved. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Edit document" description={doc.filename} busy={busy} onClose={onClose}>
      <DialogForm
        submitLabel={rechunk ? "Save and rebuild chunks" : "Save"}
        busyLabel={rechunk ? "Rebuilding chunks…" : "Saving…"}
        busy={busy}
        error={error}
        onSubmit={() => void submit()}
        onCancel={onClose}
      >
        <Field label="Title">
          <input
            type="text"
            required
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="control"
          />
        </Field>
        <ChunkingFields value={chunking} onChange={setChunking} />
        {rechunk && (
          <p className="border-l-2 border-warn pl-3 text-sm">
            Changing how this document is chunked replaces its {plural(doc.chunk_count, "chunk")}. Gold labels that
            point to the old chunks will stop matching.
          </p>
        )}
      </DialogForm>
    </Dialog>
  );
}

function ChunksDialog({ doc, onClose }: { doc: DocumentDetail; onClose: () => void }) {
  return (
    <Dialog
      title={doc.title}
      size="lg"
      description={`${plural(doc.chunks.length, "chunk")} shown. Embedded with ${doc.embedding_model} (${doc.embedding_dim} dimensions).`}
      onClose={onClose}
    >
      <ol className="min-h-0 divide-y divide-rule overflow-y-auto">
        {doc.chunks.map((c) => (
          <li key={c.id} className="px-5 py-4 text-sm sm:px-6">
            <p className="flex flex-wrap items-baseline gap-x-4 text-meta tabular-nums text-soft">
              <span className="text-sm font-medium text-ink">Chunk {c.chunk_index + 1}</span>
              <span>{plural(c.token_count, "token")}</span>
              <span>
                Characters {c.char_start.toLocaleString()} to {c.char_end.toLocaleString()}
              </span>
              <span className="select-all break-all font-mono text-xs">{c.id}</span>
            </p>
            <p className="mt-1.5 max-w-[80ch] whitespace-pre-wrap break-words leading-6">{c.content}</p>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}

export default function DocumentsPage() {
  const { user, loading: authLoading } = useAuth();
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<DocumentSummary | null>(null);
  const [deleting, setDeleting] = useState<DocumentSummary | null>(null);
  const [viewing, setViewing] = useState<DocumentDetail | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDocs(await apiClient.listDocuments());
    } catch (err) {
      setError(errorText(err, "Couldn't load your documents. Check your connection and reload the page."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) void loadDocs();
  }, [authLoading, user, loadDocs]);

  const viewChunks = async (id: string) => {
    setError(null);
    setOpeningId(id);
    try {
      setViewing(await apiClient.getDocument(id));
    } catch (err) {
      setError(errorText(err, "Couldn't load the chunks. Try again."));
    } finally {
      setOpeningId(null);
    }
  };

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <SignInPrompt>Sign in to upload and manage your documents.</SignInPrompt>;

  const uploadButton = (
    <Button variant="primary" onClick={() => setUploading(true)}>
      <Upload className="h-4 w-4" aria-hidden="true" />
      Upload document
    </Button>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Documents" actions={uploadButton}>
        The files your answers are drawn from. Each one is split into chunks that can be searched and cited.
      </PageHeader>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      <Panel>
        {docs === null ? (
          loading && <Loading>Loading documents…</Loading>
        ) : docs.length === 0 ? (
          <EmptyState title="No documents yet" action={uploadButton}>
            Upload a PDF, text or Markdown file to start asking questions.
          </EmptyState>
        ) : (
          <Table head={["Document", "Chunking", "Chunks", "Status", "Actions"]}>
            {docs.map((doc) => (
              <Tr key={doc.id}>
                <Td>
                  <p className="font-medium">{doc.title}</p>
                  <p className="break-all text-meta text-soft">
                    {doc.filename}, {formatBytes(doc.file_size_bytes)}
                  </p>
                </Td>
                <Td label="Chunking">
                  {STRATEGIES[doc.chunk_strategy]?.label ?? doc.chunk_strategy}
                  <span className="block text-meta tabular-nums text-soft">
                    Size {doc.chunk_size}, overlap {doc.chunk_overlap}
                  </span>
                </Td>
                <Td label="Chunks" className="tabular-nums">
                  {doc.chunk_count.toLocaleString()}
                </Td>
                <Td label="Status">
                  <Status value={doc.status} />
                  {doc.error_message && (
                    <p className="mt-0.5 max-w-[32ch] break-words text-meta text-soft">{doc.error_message}</p>
                  )}
                </Td>
                <RowActions>
                  <Button
                    size="sm"
                    disabled={doc.chunk_count === 0}
                    busy={openingId === doc.id}
                    onClick={() => void viewChunks(doc.id)}
                  >
                    View chunks
                  </Button>
                  <IconButton label={`Edit ${doc.title}`} onClick={() => setEditing(doc)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton label={`Delete ${doc.title}`} onClick={() => setDeleting(doc)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                </RowActions>
              </Tr>
            ))}
          </Table>
        )}
      </Panel>

      {uploading && (
        <UploadDialog
          onClose={() => setUploading(false)}
          onDone={() => {
            setUploading(false);
            void loadDocs();
          }}
        />
      )}
      {editing && (
        <EditDialog
          doc={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void loadDocs();
          }}
        />
      )}
      {viewing && <ChunksDialog doc={viewing} onClose={() => setViewing(null)} />}
      {deleting && (
        <ConfirmDialog
          title="Delete this document?"
          confirmLabel="Delete document"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await apiClient.deleteDocument(deleting.id);
            void loadDocs();
          }}
        >
          <strong className="font-medium">{deleting.title}</strong> and its {plural(deleting.chunk_count, "chunk")} will
          be removed. Gold labels that point to them will stop matching. This can&apos;t be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}
