"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { apiClient } from "@/lib/api";
import type { HealthResponse } from "@/types/api";

export interface BackendHealth {
  state: "checking" | "ready" | "waking";
  health: HealthResponse | null;
  elapsedSec: number;
  probe: () => Promise<void>;
}

export function useBackendHealth(): BackendHealth {
  const [state, setState] = useState<BackendHealth["state"]>("checking");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const probe = useCallback(async () => {
    try {
      setHealth(await apiClient.health(6000));
      setState("ready");
      setElapsedSec(0);
    } catch {
      setState("waking");
    }
  }, []);

  useEffect(() => {
    void probe();
  }, [probe]);

  useEffect(() => {
    if (state !== "waking") return;
    const tick = setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    const poll = setInterval(() => void probe(), 4000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [state, probe]);

  return { state, health, elapsedSec, probe };
}

/** Only appears when the server is not answering; a healthy backend is reported in the footer. */
export function BackendBanner({ state, elapsedSec, probe }: BackendHealth) {
  if (state !== "waking") return null;
  const slow = elapsedSec > 90;
  return (
    <div className="border-b border-warn bg-warn-bg text-warn">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-6">
        <div className="flex items-start gap-2.5">
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          <p>
            <span role="status" className="font-medium">
              {slow ? "The server still isn't responding." : "Waking up the server."}
            </span>{" "}
            {slow
              ? "It may be down. This page keeps retrying."
              : "It sleeps when idle and usually takes 30 to 60 seconds to start."}{" "}
            <span className="tabular-nums">{elapsedSec}s so far.</span>
          </p>
        </div>
        <Button size="sm" onClick={() => void probe()}>
          Try now
        </Button>
      </div>
    </div>
  );
}

export function BackendFooter({ state, health }: BackendHealth) {
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex min-h-12 max-w-[1280px] flex-wrap gap-x-6 gap-y-1 px-4 py-3.5 text-meta text-soft sm:px-6">
        {state === "ready" && health ? (
          <>
            <span>
              {health.database.connected ? "Server and database connected" : "Server connected, database offline"}
            </span>
            <span>Answers by {health.providers.llm.model}</span>
            <span>
              Embeddings by {health.providers.embedding.model} ({health.providers.embedding.dim} dimensions)
            </span>
            {health.database.pgvector_version && <span>pgvector {health.database.pgvector_version}</span>}
          </>
        ) : (
          <span>{state === "checking" ? "Connecting to the server…" : "Server not connected"}</span>
        )}
      </div>
    </footer>
  );
}
