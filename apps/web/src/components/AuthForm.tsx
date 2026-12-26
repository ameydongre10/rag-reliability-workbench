"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, ErrorNotice, Field } from "@/components/ui";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorText } from "@/lib/format";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const isLogin = mode === "login";
  const router = useRouter();
  const { setSession } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = isLogin
        ? await apiClient.login({ email, password })
        : await apiClient.register({ email, password, full_name: fullName });
      setSession(res.access_token, res.user);
      router.push("/workbench");
    } catch (err) {
      setError(errorText(err, "Couldn't reach the server. It may still be waking up, so try again in a minute."));
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-sm pt-4 sm:pt-12">
      <h1 className="text-2xl font-semibold tracking-tight">{isLogin ? "Sign in" : "Create account"}</h1>
      <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-5">
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {!isLogin && (
          <Field label="Full name (optional)">
            <input
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="control"
            />
          </Field>
        )}
        <Field label="Email">
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="control"
          />
        </Field>
        <Field label="Password" hint={isLogin ? undefined : "At least 8 characters."}>
          <input
            type="password"
            required
            minLength={isLogin ? undefined : 8}
            autoComplete={isLogin ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="control"
          />
        </Field>
        <Button type="submit" variant="primary" busy={busy} className="w-full">
          {isLogin ? (busy ? "Signing in…" : "Sign in") : busy ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-soft">
        {isLogin ? "New here? " : "Already have an account? "}
        <Link
          href={isLogin ? "/register" : "/login"}
          className="font-medium text-ink underline decoration-field underline-offset-4 hover:decoration-pen"
        >
          {isLogin ? "Create account" : "Sign in"}
        </Link>
      </p>
    </div>
  );
}
