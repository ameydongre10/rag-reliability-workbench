"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { apiClient, API_BASE_URL } from "@/lib/api";
import type { HealthResponse } from "@/types/api";

type HealthState = "checking" | "ready" | "waking";

export function BackendStatusBanner() {
  const [state, setState] = useState<HealthState>("checking");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [lastError, setLastError] = useState<string | null>(null);

  const probe = useCallback(async () => {
    try {
      const data = await apiClient.health(6000);
      setHealth(data);
      setState("ready");
      setLastError(null);
      setElapsedSec(0);
    } catch (err) {
      setState("waking");
      setLastError(err instanceof Error ? err.message : "Backend unreachable");
    }
  }, []);

  useEffect(() => {
    void probe();
  }, [probe]);

  useEffect(() => {
    if (state !== "waking") return;
    const tick = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    const poll = setInterval(() => {
      void probe();
    }, 4000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [state, probe]);

  if (state === "ready" && health) {
    return (
      <div className="border-b border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="font-medium">Backend Ready</span>
          <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            pgvector {health.database.pgvector_version || "n/a"} · LLM {health.providers.llm.provider}/{health.providers.llm.model} · Emb {health.providers.embedding.model} ({health.providers.embedding.dim}d)
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-xs">
          {API_BASE_URL}
        </span>
      </div>
    );
  }

  if (state === "checking") {
    return (
      <div className="border-b border-rule-light dark:border-rule-dark bg-canvas-muted dark:bg-canvas-darkMuted px-4 py-1.5 text-xs flex items-center gap-2 text-slate-700 dark:text-slate-300">
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
        <span>Checking FastAPI backend health…</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/60 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-3 text-amber-950 dark:text-amber-100"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
        <div>
          <span className="font-semibold">Waking up Render backend…</span>{" "}
          <span className="font-mono tabular-nums">({elapsedSec}s)</span>{" "}
          <span className="text-amber-800 dark:text-amber-200">
            Free-tier Render services sleep after inactivity (cold start takes 30–60s).{" "}
            {lastError ? `Detail: ${lastError}` : ""}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void probe()}
        className="inline-flex items-center gap-1.5 border border-amber-600 dark:border-amber-500 px-2.5 py-1 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50 active:scale-[0.98] transition-colors"
      >
        <RefreshCw className="h-3 w-3" aria-hidden="true" />
        Retry /health
      </button>
    </div>
  );
}
