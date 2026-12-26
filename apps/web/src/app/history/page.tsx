"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { AnswerView } from "@/components/AnswerView";
import {
  Button,
  Dialog,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Panel,
  RowActions,
  SignInPrompt,
  Status,
  Table,
  Td,
  Tr,
  buttonClass,
} from "@/components/ui";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RETRIEVAL_LABELS, errorText, formatDate, formatMs, plural, rerankerLabel } from "@/lib/format";
import type { RagHistoryItem, RagQueryResponse } from "@/types/api";

export default function HistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<RagHistoryItem[] | null>(null);
  const [selected, setSelected] = useState<RagQueryResponse | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await apiClient.listRagHistory());
    } catch (err) {
      setError(errorText(err, "Couldn't load your history. Check your connection and refresh."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) void loadHistory();
  }, [authLoading, user, loadHistory]);

  const open = async (id: string) => {
    setError(null);
    setOpeningId(id);
    try {
      setSelected(await apiClient.getRagHistoryItem(id));
    } catch (err) {
      setError(errorText(err, "Couldn't open that query. Try again."));
    } finally {
      setOpeningId(null);
    }
  };

  if (authLoading) return <Loading>Loading your workspace…</Loading>;
  if (!user) return <SignInPrompt>Sign in to see the questions you have asked.</SignInPrompt>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="History"
        actions={
          <Button onClick={() => void loadHistory()} busy={loading && items !== null}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      >
        Every question you have run in the workbench, with its settings and result.
      </PageHeader>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      <Panel>
        {items === null ? (
          loading && <Loading>Loading history…</Loading>
        ) : items.length === 0 ? (
          <EmptyState
            title="No queries yet"
            action={
              <Link href="/workbench" className={buttonClass("primary")}>
                Go to workbench
              </Link>
            }
          >
            Questions you run in the workbench are saved here.
          </EmptyState>
        ) : (
          <Table head={["Question", "Setup", "Result", "Time", "Actions"]}>
            {items.map((item) => (
              <Tr key={item.id}>
                <Td>
                  <p className="line-clamp-2 max-w-[60ch] font-medium">{item.question}</p>
                  <p className="text-meta text-soft">{formatDate(item.created_at)}</p>
                </Td>
                <Td label="Setup">
                  {RETRIEVAL_LABELS[item.retrieval_mode] ?? item.retrieval_mode}
                  <span className="block text-meta text-soft">
                    {item.reranker_mode === "none" ? "No reranker" : `${rerankerLabel(item.reranker_mode)} reranker`},
                    kept {item.top_k} of {item.top_n}
                  </span>
                </Td>
                <Td label="Result">
                  {item.abstained ? (
                    <Status value="paused" label="Abstained" />
                  ) : (
                    <Status value="completed" label={plural(item.cited_chunk_ids.length, "citation")} />
                  )}
                </Td>
                <Td label="Time" className="whitespace-nowrap tabular-nums">
                  {formatMs(item.latency_ms.total ?? 0)}
                </Td>
                <RowActions>
                  <Button size="sm" busy={openingId === item.id} onClick={() => void open(item.id)}>
                    View result
                  </Button>
                </RowActions>
              </Tr>
            ))}
          </Table>
        )}
      </Panel>

      {selected && (
        <Dialog
          title={selected.question}
          size="lg"
          description={selected.created_at ? formatDate(selected.created_at) : undefined}
          onClose={() => setSelected(null)}
        >
          <div className="min-h-0 overflow-y-auto [&>section]:border-0">
            <AnswerView result={selected} />
          </div>
        </Dialog>
      )}
    </div>
  );
}
