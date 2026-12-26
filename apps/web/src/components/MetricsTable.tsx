import React from "react";
import { Table, Td, Tr } from "@/components/ui";
import { formatMs } from "@/lib/format";

type Metrics = Record<string, number | boolean | null>;

export interface MetricsRow {
  id: string;
  label: string;
  sub?: string;
  metrics: Metrics;
}

const COLUMNS: Array<{ key: string; label: string; lowerIsBetter?: boolean }> = [
  { key: "recall_at_k", label: "Recall@k" },
  { key: "mrr", label: "MRR" },
  { key: "ndcg_at_k", label: "nDCG@k" },
  { key: "avg_faithfulness_estimate", label: "Faithfulness (LLM estimate)" },
  { key: "avg_correctness_estimate", label: "Correctness (LLM estimate)" },
  { key: "human_faithfulness_agreement", label: "Agreement with human labels" },
  { key: "judge_position_consistency", label: "Judge agrees after order swap" },
  { key: "judge_markdown_agreement", label: "Judge agrees without Markdown" },
  { key: "avg_latency_ms", label: "Average time", lowerIsBetter: true },
];

const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

/** Compares experiment arms. Columns with no data for any arm are left out. */
export function MetricsTable({ rows }: { rows: MetricsRow[] }) {
  const columns = COLUMNS.filter((c) => rows.some((r) => num(r.metrics[c.key]) !== null)).map((c) => {
    const values = rows.map((r) => num(r.metrics[c.key])).filter((v): v is number => v !== null);
    const best = c.lowerIsBetter ? Math.min(...values) : Math.max(...values);
    // "Best" means nothing with one value, or when every arm ties.
    const hasWinner = values.length > 1 && values.some((v) => v !== best);
    return { ...c, best: hasWinner ? best : null };
  });

  if (columns.length === 0) {
    return <p className="px-4 py-8 text-sm text-soft sm:px-6">No metrics yet. They appear when the run finishes.</p>;
  }

  const hasTokens = rows.some((r) => num(r.metrics.total_input_tokens) !== null);
  const head = ["Configuration", ...columns.map((c) => c.label), ...(hasTokens ? ["Tokens in / out"] : [])];

  return (
    <>
      <Table head={head}>
        {rows.map((r) => (
          <Tr key={r.id}>
            <Td className="md:min-w-[11rem]">
              <span className="font-medium">{r.label}</span>
              {r.sub && <span className="block text-meta text-soft">{r.sub}</span>}
            </Td>
            {columns.map((c, i) => {
              const v = num(r.metrics[c.key]);
              const isBest = v !== null && v === c.best;
              return (
                <Td
                  key={c.key}
                  label={c.label}
                  className={`tabular-nums ${!hasTokens && i === columns.length - 1 ? "md:text-right" : ""}`}
                >
                  <span className={isBest ? "font-bold underline decoration-2 underline-offset-4" : ""}>
                    {v === null ? "–" : c.key === "avg_latency_ms" ? formatMs(v) : v.toFixed(3)}
                  </span>
                  {isBest && <span className="sr-only"> (best)</span>}
                </Td>
              );
            })}
            {hasTokens && (
              <Td label="Tokens in / out" className="whitespace-nowrap tabular-nums md:text-right">
                {(num(r.metrics.total_input_tokens) ?? 0).toLocaleString()} /{" "}
                {(num(r.metrics.total_output_tokens) ?? 0).toLocaleString()}
              </Td>
            )}
          </Tr>
        ))}
      </Table>
      {columns.some((c) => c.best !== null) && (
        <p className="border-t border-rule px-4 py-3 text-meta text-soft">
          Underlined values are the best in their column. LLM estimates come from a judge model, not from people.
        </p>
      )}
    </>
  );
}
