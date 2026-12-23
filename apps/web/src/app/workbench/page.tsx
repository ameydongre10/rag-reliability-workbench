"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth";

export default function WorkbenchPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6 text-sm font-mono">
        Loading session…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-8 max-w-2xl">
        <h1 className="text-xl font-semibold tracking-tight mb-2 text-balance">
          RAG Reliability Workbench
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 text-pretty mb-6">
          Sign in or register an isolated workspace account to upload documents, run BM25/dense/hybrid
          retrieval with Cohere/Jina/LLM reranking, and execute RQ1–RQ5 reliability experiments.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex h-10 items-center bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 px-4 text-xs font-semibold"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="inline-flex h-10 items-center border border-rule-light dark:border-rule-dark px-4 text-xs font-medium hover:bg-canvas-muted dark:hover:bg-slate-800"
          >
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface p-6">
        <div className="flex items-center justify-between gap-4 border-b border-rule-light dark:border-rule-dark pb-4 mb-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Query &amp; Rerank Workbench</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Authenticated workspace for <span className="font-mono">{user.email}</span>
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 text-xs font-mono">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Per-User Isolated
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Phase 1 foundation is active. Phase 2 connects document upload, chunking, retrieval, reranking, and cited answer panels directly here.
        </p>
      </div>
    </div>
  );
}
