"use client";

import React, { useId, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, ShieldAlert } from "lucide-react";
import { Panel } from "@/components/ui";
import { formatMs, plural, rerankerLabel } from "@/lib/format";
import type { CandidateTrace, RagQueryResponse } from "@/types/api";

const CITATION = /\[chunk:([0-9a-fA-F-]+)\]/g;

const MARK =
  "inline-flex items-center justify-center bg-mark text-meta font-semibold tabular-nums text-mark-ink";

/** Replaces raw [chunk:uuid] markers with numbered links to the passage they cite. */
function AnswerText({
  text,
  numberOf,
  onCite,
}: {
  text: string;
  numberOf: (chunkId: string) => number;
  onCite: (chunkId: string) => void;
}) {
  // split() on a capturing group alternates plain text and chunk ids.
  const parts = text.split(CITATION);
  return (
    <p className="max-w-[72ch] whitespace-pre-wrap text-base leading-7">
      {parts.map((part, i) => {
        if (i % 2 === 0) return <React.Fragment key={i}>{part}</React.Fragment>;
        const n = numberOf(part);
        if (n === 0) {
          return (
            <span key={i} className="text-meta text-soft">
              [passage not retrieved]
            </span>
          );
        }
        return (
          <button
            key={i}
            type="button"
            onClick={() => onCite(part)}
            aria-label={`Go to cited passage ${n}`}
            className={`${MARK} mx-0.5 h-5 min-w-5 px-1 align-[0.1em] hover:underline`}
          >
            {n}
          </button>
        );
      })}
    </p>
  );
}

function RankMove({ c }: { c: CandidateTrace }) {
  if (c.rank_delta === null) return null;
  if (c.rank_delta === 0) return <span className="text-soft">Same rank</span>;
  const up = c.rank_delta > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${up ? "text-ok" : "text-bad"}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {up ? "Up" : "Down"} {Math.abs(c.rank_delta)}
    </span>
  );
}

const CLAMP_AT = 420;

function Passage({ c, cite, domId, reranked }: { c: CandidateTrace; cite: number; domId: string; reranked: boolean }) {
  const [open, setOpen] = useState(false);
  const long = c.content.length > CLAMP_AT;
  return (
    <li
      id={domId}
      tabIndex={-1}
      className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-3 px-4 py-4 outline-offset-[-2px] focus:outline focus:outline-2 focus:outline-pen sm:px-6 md:grid-cols-[2rem_minmax(0,1fr)_11rem] md:gap-x-6"
    >
      <div>
        {cite > 0 && (
          <span className={`${MARK} h-6 min-w-6 px-1.5`}>
            <span className="sr-only">Citation </span>
            {cite}
          </span>
        )}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium">
          {c.document_title}{" "}
          <span className="font-normal text-soft" title={`Chunk ID ${c.chunk_id}`}>
            passage {c.chunk_index + 1}
          </span>
        </p>
        <p
          className={`mt-1 max-w-[72ch] whitespace-pre-wrap break-words text-sm leading-6 ${
            c.kept ? "" : "text-soft"
          } ${long && !open ? "line-clamp-4" : ""}`}
        >
          {c.content}
        </p>
        {long && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="mt-1 text-meta font-medium underline underline-offset-4"
          >
            {open ? "Show less" : "Show full passage"}
          </button>
        )}
      </div>
      <dl className="col-start-2 grid grid-cols-[auto_auto_1fr] items-baseline gap-x-3 gap-y-0.5 text-meta tabular-nums md:col-start-3 md:grid-cols-[auto_1fr_auto]">
        <dt className="text-soft">Retrieval</dt>
        <dd className="font-medium">#{c.pre_rank}</dd>
        <dd className="text-soft">{c.pre_score.toFixed(4)}</dd>
        {reranked && c.post_rank !== null && (
          <>
            <dt className="text-soft">Reranker</dt>
            <dd className="font-medium">#{c.post_rank}</dd>
            <dd className="text-soft">{c.post_score?.toFixed(4) ?? "–"}</dd>
            <dt className="sr-only">Change</dt>
            <dd className="col-span-3">
              <RankMove c={c} />
            </dd>
          </>
        )}
      </dl>
    </li>
  );
}

export function AnswerView({ result }: { result: RagQueryResponse }) {
  const uid = useId();
  const cited = result.cited_chunk_ids.map((c) => c.toLowerCase());
  const numberOf = (id: string) => cited.indexOf(id.toLowerCase()) + 1;
  const domId = (id: string) => `${uid}-${id.toLowerCase()}`;

  const goTo = (id: string) => {
    const el = document.getElementById(domId(id));
    if (!el) return;
    el.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
    el.focus({ preventScroll: true });
  };

  const finalRank = (c: CandidateTrace) => c.post_rank ?? c.pre_rank;
  const ordered = [...result.candidates_trace].sort((a, b) => finalRank(a) - finalRank(b));
  const kept = ordered.filter((c) => c.kept);
  const dropped = ordered.filter((c) => !c.kept);
  const reranked = result.reranker_mode !== "none";
  const { latency_ms: ms, token_usage: tok } = result;

  const list = (items: CandidateTrace[]) => (
    <ol className="divide-y divide-rule">
      {items.map((c) => (
        <Passage
          key={c.chunk_id}
          c={c}
          cite={numberOf(c.chunk_id)}
          domId={domId(c.chunk_id)}
          reranked={reranked}
        />
      ))}
    </ol>
  );

  return (
    <Panel>
      <div className="px-4 py-5 sm:px-6">
        {result.abstained ? (
          <p className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-warn">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            Abstained: not enough evidence to answer
          </p>
        ) : (
          <p className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-ok">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Answered with {plural(cited.length, "cited passage")}
          </p>
        )}
        <AnswerText text={result.answer} numberOf={numberOf} onCite={goTo} />
        {result.abstention_reason && result.abstention_reason !== result.answer && (
          <p className="mt-3 max-w-[72ch] text-sm text-soft">Reason: {result.abstention_reason}</p>
        )}
      </div>

      <dl className="grid grid-cols-1 gap-x-8 gap-y-3 border-t border-rule px-4 py-4 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div>
          <dt className="text-meta text-soft">Answer model</dt>
          <dd className="break-words">{result.llm_model}</dd>
        </div>
        <div>
          <dt className="text-meta text-soft">Reranker</dt>
          <dd className="break-words">
            {reranked ? `${rerankerLabel(result.reranker_mode)}, ${result.rerank_model ?? "model unknown"}` : "None"}
          </dd>
        </div>
        <div>
          <dt className="text-meta text-soft">Time</dt>
          <dd className="tabular-nums">
            {formatMs(ms.total ?? 0)}
            <span className="block text-meta text-soft">
              Retrieval {formatMs(ms.retrieval ?? 0)}, rerank {formatMs(ms.rerank ?? 0)}, answer{" "}
              {formatMs(ms.generation ?? 0)}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-meta text-soft">Tokens</dt>
          <dd className="tabular-nums">
            {(tok.input_tokens ?? 0).toLocaleString()} in, {(tok.output_tokens ?? 0).toLocaleString()} out
          </dd>
        </div>
      </dl>

      {kept.length > 0 && (
        <div className="border-t border-rule">
          <h3 className="px-4 pt-5 text-base font-semibold sm:px-6">
            {plural(kept.length, "passage")} sent to the answer model
          </h3>
          {list(kept)}
        </div>
      )}
      {dropped.length > 0 && (
        <div className="border-t-2 border-ink">
          <h3 className="px-4 pt-5 text-base font-semibold sm:px-6">
            {plural(dropped.length, "passage")} retrieved but cut
          </h3>
          {list(dropped)}
        </div>
      )}
    </Panel>
  );
}
