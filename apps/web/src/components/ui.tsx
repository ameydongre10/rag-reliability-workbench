"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, CircleDashed, Loader2, PauseCircle, X } from "lucide-react";
import { errorText } from "@/lib/format";

type Variant = "primary" | "secondary" | "quiet" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "border border-pen bg-pen text-on-pen hover:opacity-90",
  secondary: "border border-field bg-surface text-ink hover:bg-sunk",
  quiet: "text-ink underline decoration-field underline-offset-4 hover:decoration-pen",
  danger: "border border-bad bg-bad text-surface hover:opacity-90",
};

export function buttonClass(variant: Variant = "secondary", size: "md" | "sm" = "md"): string {
  const pad = variant === "quiet" ? "px-1.5" : size === "sm" ? "px-3" : "px-4";
  const height = size === "sm" ? "h-9" : "h-10";
  return `inline-flex ${height} ${pad} shrink-0 items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-[background-color,opacity] disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]}`;
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "md" | "sm";
  busy?: boolean;
}

export function Button({ variant, size, busy, disabled, className = "", children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      className={`${buttonClass(variant, size)} ${className}`}
      {...rest}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className = "",
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center text-soft transition-colors hover:bg-sunk hover:text-ink ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function PageHeader({
  title,
  children,
  actions,
}: {
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children && <div className="mt-1 max-w-[70ch] text-pretty text-sm text-soft">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <section className={`border border-rule bg-surface ${className}`}>{children}</section>;
}

export function ErrorNotice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 border border-bad bg-bad-bg px-4 py-3 text-sm text-bad"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

export function Loading({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2.5 px-4 py-10 text-sm text-soft">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      {children}
    </p>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="px-4 py-12 sm:px-6">
      <p className="font-medium">{title}</p>
      {children && <p className="mt-1 max-w-[60ch] text-sm text-soft">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SignInPrompt({ children }: { children: React.ReactNode }) {
  return (
    <Panel>
      <EmptyState
        title="You're signed out"
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/login" className={buttonClass("primary")}>
              Sign in
            </Link>
            <Link href="/register" className={buttonClass()}>
              Create account
            </Link>
          </div>
        }
      >
        {children}
      </EmptyState>
    </Panel>
  );
}

const STATUS: Record<string, { label: string; tone: string; icon: typeof CheckCircle2; spin?: boolean }> = {
  ready: { label: "Ready", tone: "text-ok", icon: CheckCircle2 },
  completed: { label: "Completed", tone: "text-ok", icon: CheckCircle2 },
  included: { label: "Included", tone: "text-ok", icon: CheckCircle2 },
  failed: { label: "Failed", tone: "text-bad", icon: AlertCircle },
  excluded: { label: "Excluded", tone: "text-bad", icon: X },
  paused: { label: "Paused", tone: "text-warn", icon: PauseCircle },
  running: { label: "Running", tone: "text-ink", icon: Loader2, spin: true },
  processing: { label: "Processing", tone: "text-ink", icon: Loader2, spin: true },
  uploaded: { label: "Uploaded", tone: "text-soft", icon: CircleDashed },
  queued: { label: "Queued", tone: "text-soft", icon: CircleDashed },
  pending: { label: "Pending", tone: "text-soft", icon: CircleDashed },
};

export function Status({ value, label }: { value: string; label?: string }) {
  const s = STATUS[value] ?? { label: value, tone: "text-soft", icon: CircleDashed };
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium ${s.tone}`}>
      <Icon className={`h-4 w-4 ${s.spin ? "animate-spin" : ""}`} aria-hidden="true" />
      {label ?? s.label}
    </span>
  );
}

/** Wraps one control with its label. The child receives the generated id. */
export function Field({
  label,
  hint,
  className = "",
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {React.cloneElement(children, { id, "aria-describedby": hint ? `${id}-hint` : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-meta text-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Number box that can be cleared while typing without snapping to 0. */
export function NumberInput({
  value,
  onChange,
  className = "",
  ...rest
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: number;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  return (
    <input
      type="number"
      required
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value !== "") onChange(Number(e.target.value));
      }}
      className={`control tabular-nums ${className}`}
      {...rest}
    />
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-pen"
      />
      <span>
        {label}
        {hint && <span className="block text-meta text-soft">{hint}</span>}
      </span>
    </label>
  );
}

const DIALOG_WIDTH = { sm: "max-w-md", md: "max-w-2xl", lg: "max-w-5xl" };

/** Modal built on <dialog>: focus trapping and Escape come from the browser. */
export function Dialog({
  title,
  description,
  size = "md",
  busy = false,
  onClose,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  size?: keyof typeof DIALOG_WIDTH;
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opener = document.activeElement;
    if (!el.open) el.showModal();
    el.querySelector<HTMLElement>("[data-autofocus], form input, form textarea, form select")?.focus();
    return () => {
      el.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`modal ${DIALOG_WIDTH[size]}`}
      onCancel={(e) => {
        // File inputs also fire "cancel", which bubbles up to here.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClose={() => {
        // Browsers may force-close on a repeated Escape without a cancelable event.
        if (!ref.current?.open) onClose();
      }}
    >
      <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight">
            {title}
          </h2>
          {description && <div className="mt-0.5 text-sm text-soft">{description}</div>}
        </div>
        <IconButton label="Close" onClick={onClose} disabled={busy} className="-mr-2 -mt-1">
          <X className="h-5 w-5" aria-hidden="true" />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}

/** Scrolling body with a fixed action row. Shows save errors next to the button that caused them. */
export function DialogForm({
  submitLabel,
  busyLabel,
  busy,
  error,
  onSubmit,
  onCancel,
  children,
}: {
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      <div className="space-y-3 border-t border-rule px-5 py-4 sm:px-6">
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <div className="flex justify-end gap-2">
          <Button onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            {busy ? busyLabel : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(errorText(err, "Couldn't delete it. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Dialog title={title} size="sm" busy={busy} onClose={onClose}>
      <div className="space-y-4 px-5 py-5 text-sm sm:px-6">
        <div>{children}</div>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={busy} data-autofocus>
            Cancel
          </Button>
          <Button variant="danger" busy={busy} onClick={() => void run()}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Table that turns into labelled blocks on phones. Roles are explicit because display:block drops them. */
export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    // relative: keeps absolutely positioned sr-only text inside the scroll area
    <div className="relative overflow-x-auto">
      <table role="table" className="stack-table w-full border-collapse text-left text-sm">
        <thead role="rowgroup">
          <tr role="row" className="border-b border-rule">
            {head.map((h, i) => (
              <th
                key={i}
                role="columnheader"
                scope="col"
                className="px-4 py-2.5 text-meta font-medium text-soft last:text-right"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-rule">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function Tr({ children }: { children: React.ReactNode }) {
  return (
    <tr role="row" className="align-top">
      {children}
    </tr>
  );
}

export function Td({
  label,
  className = "",
  children,
}: {
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <td role="cell" data-label={label} className={`px-4 py-3.5 ${className}`}>
      <div className="min-w-0">{children}</div>
    </td>
  );
}

export function RowActions({ children }: { children: React.ReactNode }) {
  return (
    <td role="cell" className="px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-1 md:justify-end">{children}</div>
    </td>
  );
}
