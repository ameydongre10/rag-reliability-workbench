import React from "react";
import { Field, NumberInput } from "@/components/ui";
import type { HealthResponse, RerankerMode } from "@/types/api";

/** Reranker choice shared by the workbench and experiments. Options without an API key can't be picked. */
export function RerankerField({
  value,
  onChange,
  health,
}: {
  value: RerankerMode;
  onChange: (v: RerankerMode) => void;
  health: HealthResponse | null;
}) {
  const p = health?.providers;
  const options: Array<{ value: RerankerMode; label: string; ready: boolean }> = [
    { value: "cohere", label: "Cohere", ready: p?.reranker.cohere_configured ?? true },
    { value: "jina", label: "Jina", ready: p?.reranker.jina_configured ?? true },
    { value: "llm", label: "LLM (Gemini)", ready: p?.llm.configured ?? true },
    { value: "none", label: "No reranker", ready: true },
  ];
  return (
    <Field label="Reranker">
      <select className="control" value={value} onChange={(e) => onChange(e.target.value as RerankerMode)}>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={!o.ready}>
            {o.label}
            {o.ready ? "" : " (no API key)"}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function TopFields({
  topN,
  topK,
  onTopN,
  onTopK,
}: {
  topN: number;
  topK: number;
  onTopN: (n: number) => void;
  onTopK: (n: number) => void;
}) {
  return (
    <>
      <Field label="Passages to retrieve">
        <NumberInput min={1} max={50} value={topN} onChange={onTopN} />
      </Field>
      <Field label="Passages to keep">
        <NumberInput min={1} max={Math.min(20, topN)} value={topK} onChange={onTopK} />
      </Field>
    </>
  );
}

export function defaultReranker(health: HealthResponse): RerankerMode | null {
  const d = health.providers.reranker.default_provider;
  return d === "cohere" || d === "jina" || d === "llm" || d === "none" ? d : null;
}
