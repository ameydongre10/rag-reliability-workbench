"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, UserPlus } from "lucide-react";
import { ApiError, apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.register({ email, password, full_name: fullName });
      setSession(res.access_token, res.user);
      router.push("/workbench");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-10 border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface">
      <div className="border-b border-rule-light dark:border-rule-dark px-6 py-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-tight text-balance">Create Account</h1>
        <UserPlus className="h-4 w-4 text-slate-500" aria-hidden="true" />
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        {error && (
          <div
            role="alert"
            className="border border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-950/50 px-3 py-2.5 text-xs text-red-900 dark:text-red-200 flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="reg-name" className="block text-xs font-medium mb-1.5">
            Full name
          </label>
          <input
            id="reg-name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full h-10 px-3 text-sm border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark focus:outline-none focus:border-slate-900 dark:focus:border-slate-200"
            placeholder="Ada Lovelace"
          />
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-xs font-medium mb-1.5">
            Email address
          </label>
          <input
            id="reg-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full h-10 px-3 text-sm border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark focus:outline-none focus:border-slate-900 dark:focus:border-slate-200"
            placeholder="researcher@lab.org"
          />
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-xs font-medium mb-1.5">
            Password (minimum 8 characters)
          </label>
          <input
            id="reg-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full h-10 px-3 text-sm border border-rule-light dark:border-rule-dark bg-canvas-light dark:bg-canvas-dark focus:outline-none focus:border-slate-900 dark:focus:border-slate-200"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-10 inline-flex items-center justify-center gap-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 active:scale-[0.98] transition-colors"
        >
          <span>{submitting ? "Creating account…" : "Create account"}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <p className="text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-rule-light dark:border-rule-dark">
          Already registered?{" "}
          <Link href="/login" className="underline font-medium text-slate-900 dark:text-slate-100">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
