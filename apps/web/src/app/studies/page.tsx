"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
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
  Status,
  Table,
  Td,
  Tr,
} from "@/components/ui";
import { apiClient, downloadAuthorizedCsv } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { STAGE_LABELS, errorText } from "@/lib/format";
import type { ResearchStudy, ScreeningStage, StudyExtractionData } from "@/types/api";

const STAGES = Object.keys(STAGE_LABELS) as ScreeningStage[];

const EXTRACTION_FIELDS: Array<{ key: keyof StudyExtractionData; label: string; long?: boolean }> = [
  { key: "study_design", label: "Study design" },
  { key: "corpus_dataset", label: "Corpus or dataset" },
  { key: "chunking_methods", label: "Chunking methods" },
  { key: "retrieval_methods", label: "Retrieval methods" },
  { key: "reranking_methods", label: "Reranking methods" },
  { key: "evaluation_metrics", label: "Evaluation metrics" },
  { key: "main_findings", label: "Main findings", long: true },
  { key: "limitations", label: "Limitations", long: true },
  { key: "quality_notes", label: "Quality and reproducibility notes", long: true },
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

/** Only http(s) links and bare DOIs become links; anything else stays plain text. */
function studyHref(raw: string | null): string | null {
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return /^10\.\d{4,}\//.test(raw) ? `https://doi.org/${raw}` : null;
}

function StudyDialog({
  study,
  onClose,
  onDone,
}: {
  study: ResearchStudy | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(study?.title ?? "");
  const [authors, setAuthors] = useState(study?.authors ?? "");
  const [year, setYear] = useState(study?.year ? String(study.year) : "");
  const [venue, setVenue] = useState(study?.venue ?? "");
  const [doiUrl, setDoiUrl] = useState(study?.doi_or_url ?? "");
  const [stage, setStage] = useState<ScreeningStage>(study?.screening_stage ?? "identified");
  const [exclusionReason, setExclusionReason] = useState(study?.exclusion_reason ?? "");
  const [screeningNotes, setScreeningNotes] = useState(study?.screening_notes ?? "");
  const [extraction, setExtraction] = useState<StudyExtractionData>({
    ...EMPTY_EXTRACTION,
    ...(study?.extraction_json ?? {}),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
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
      if (study) await apiClient.updateStudy(study.id, payload);
      else await apiClient.createStudy(payload);
      onDone();
    } catch (err) {
      setError(errorText(err, "The study wasn't saved. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title={study ? "Edit study" : "Add study"} busy={busy} onClose={onClose}>
      <DialogForm
        submitLabel={study ? "Save" : "Add study"}
        busyLabel="Saving…"
        busy={busy}
        error={error}
        onSubmit={() => void submit()}
        onCancel={onClose}
      >
        <Field label="Paper title">
          <input
            type="text"
            required
            maxLength={400}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="control"
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <Field label="Authors">
            <input
              type="text"
              maxLength={2000}
              value={authors}
              onChange={(e) => setAuthors(e.target.value)}
              className="control"
            />
          </Field>
          <Field label="Year">
            <input
              type="number"
              min={1950}
              max={2100}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="control tabular-nums"
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Venue">
            <input
              type="text"
              maxLength={240}
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="ACL, arXiv"
              className="control"
            />
          </Field>
          <Field label="DOI or URL">
            <input
              type="text"
              maxLength={400}
              value={doiUrl}
              onChange={(e) => setDoiUrl(e.target.value)}
              className="control"
            />
          </Field>
        </div>

        <fieldset className="border-t border-rule pt-5">
          <legend className="float-left mb-4 w-full text-base font-semibold">Screening</legend>
          <div className="clear-both space-y-4">
            <Field label="Stage">
              <select value={stage} onChange={(e) => setStage(e.target.value as ScreeningStage)} className="control">
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            {(stage === "excluded" || exclusionReason) && (
              <Field label="Reason for exclusion">
                <input
                  type="text"
                  maxLength={240}
                  value={exclusionReason}
                  onChange={(e) => setExclusionReason(e.target.value)}
                  className="control"
                />
              </Field>
            )}
            <Field label="Notes">
              <textarea
                rows={2}
                maxLength={4000}
                value={screeningNotes}
                onChange={(e) => setScreeningNotes(e.target.value)}
                className="control"
              />
            </Field>
          </div>
        </fieldset>

        <fieldset className="border-t border-rule pt-5">
          <legend className="float-left mb-4 w-full text-base font-semibold">Extracted data</legend>
          <div className="clear-both grid grid-cols-1 gap-4 sm:grid-cols-2">
            {EXTRACTION_FIELDS.map(({ key, label, long }) => {
              const props = {
                value: extraction[key],
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                  setExtraction((prev) => ({ ...prev, [key]: e.target.value })),
                className: "control",
              };
              return (
                <Field key={key} label={label} className={long ? "sm:col-span-2" : ""}>
                  {long ? <textarea rows={2} {...props} /> : <input type="text" {...props} />}
                </Field>
              );
            })}
          </div>
        </fieldset>
      </DialogForm>
    </Dialog>
  );
}

export default function StudiesPage() {
  const { user, loading: authLoading } = useAuth();
  const [studies, setStudies] = useState<ResearchStudy[] | null>(null);
  const [stageFilter, setStageFilter] = useState<ScreeningStage | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ study: ResearchStudy | null } | null>(null);
  const [deleting, setDeleting] = useState<ResearchStudy | null>(null);

  const loadStudies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStudies(await apiClient.listStudies());
    } catch (err) {
      setError(errorText(err, "Couldn't load your studies. Check your connection and reload the page."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) void loadStudies();
  }, [authLoading, user, loadStudies]);

  const exportCsv = async () => {
    setError(null);
    try {
      await downloadAuthorizedCsv("/api/v1/studies/export.csv", "research-studies.csv");
    } catch (err) {
      setError(errorText(err, "The export didn't work. Try again."));
    }
  };

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <SignInPrompt>Sign in to screen papers and record what they found.</SignInPrompt>;

  const all = studies ?? [];
  const visible = stageFilter === "all" ? all : all.filter((s) => s.screening_stage === stageFilter);

  const addButton = (
    <Button variant="primary" onClick={() => setForm({ study: null })}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      Add study
    </Button>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Studies"
        actions={
          <>
            {all.length > 0 && (
              <Button onClick={() => void exportCsv()}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>
            )}
            {addButton}
          </>
        }
      >
        Papers in your literature review, from first screening to the data you extract.
      </PageHeader>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      <Panel>
        {studies === null ? (
          loading && <Loading>Loading studies…</Loading>
        ) : all.length === 0 ? (
          <EmptyState title="No studies yet" action={addButton}>
            Add a paper to start screening it.
          </EmptyState>
        ) : (
          <>
            <div role="group" aria-label="Filter by stage" className="flex flex-wrap gap-x-1 border-b border-rule px-2">
              {(["all", ...STAGES] as const).map((key) => {
                const active = stageFilter === key;
                const count = key === "all" ? all.length : all.filter((s) => s.screening_stage === key).length;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStageFilter(key)}
                    className={`-mb-px h-11 border-b-2 px-2.5 text-sm transition-colors ${
                      active ? "border-pen font-medium" : "border-transparent text-soft hover:text-ink"
                    }`}
                  >
                    {key === "all" ? "All" : STAGE_LABELS[key]} <span className="tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>
            {visible.length === 0 ? (
              <EmptyState title="No studies at this stage" />
            ) : (
              <Table head={["Study", "Stage", "Methods", "Findings", "Actions"]}>
                {visible.map((s) => {
                  const href = studyHref(s.doi_or_url);
                  const x = s.extraction_json;
                  const methods = [
                    ["Chunking", x?.chunking_methods],
                    ["Retrieval", x?.retrieval_methods],
                    ["Reranking", x?.reranking_methods],
                  ].filter(([, v]) => v);
                  const findings = x?.main_findings || s.screening_notes;
                  return (
                    <Tr key={s.id}>
                      <Td className="md:max-w-sm">
                        <p className="font-medium">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="underline decoration-field underline-offset-4 hover:decoration-pen"
                            >
                              {s.title}
                            </a>
                          ) : (
                            s.title
                          )}
                        </p>
                        <p className="text-meta text-soft">
                          {[s.authors || "Authors not recorded", s.year, s.venue].filter(Boolean).join(", ")}
                        </p>
                      </Td>
                      <Td label="Stage">
                        {s.screening_stage === "included" || s.screening_stage === "excluded" ? (
                          <Status value={s.screening_stage} />
                        ) : (
                          STAGE_LABELS[s.screening_stage]
                        )}
                        {s.screening_stage === "excluded" && s.exclusion_reason && (
                          <p className="max-w-[28ch] text-meta text-soft">{s.exclusion_reason}</p>
                        )}
                      </Td>
                      <Td label="Methods">
                        {methods.length === 0 ? (
                          <span className="text-soft">Not extracted</span>
                        ) : (
                          methods.map(([k, v]) => (
                            <span key={k} className="block">
                              <span className="text-soft">{k}:</span> {v}
                            </span>
                          ))
                        )}
                      </Td>
                      <Td label="Findings" className="md:max-w-xs">
                        {findings ? (
                          <span className="line-clamp-3">{findings}</span>
                        ) : (
                          <span className="text-soft">Not extracted</span>
                        )}
                      </Td>
                      <RowActions>
                        <Button size="sm" onClick={() => setForm({ study: s })}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Edit
                        </Button>
                        <IconButton label={`Delete ${s.title}`} onClick={() => setDeleting(s)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </IconButton>
                      </RowActions>
                    </Tr>
                  );
                })}
              </Table>
            )}
          </>
        )}
      </Panel>

      {form && (
        <StudyDialog
          study={form.study}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            void loadStudies();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this study?"
          confirmLabel="Delete study"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await apiClient.deleteStudy(deleting.id);
            void loadStudies();
          }}
        >
          <strong className="font-medium">{deleting.title}</strong>, its screening notes and its extracted data will be
          removed. This can&apos;t be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}
