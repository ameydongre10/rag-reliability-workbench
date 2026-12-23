"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  FileText,
  FlaskConical,
  HelpCircle,
  History,
  LogOut,
  Menu,
  SearchCheck,
  X,
} from "lucide-react";
import { BackendStatusBanner } from "@/components/BackendStatusBanner";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/lib/auth";

const NAV_ITEMS = [
  { href: "/workbench", label: "Workbench", icon: SearchCheck },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/question-sets", label: "Question Sets", icon: HelpCircle },
  { href: "/experiments", label: "Experiments", icon: FlaskConical },
  { href: "/studies", label: "Studies", icon: BookOpen },
  { href: "/history", label: "History", icon: History },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    router.push("/login");
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100">
      <BackendStatusBanner />
      <header className="border-b border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface">
        <div className="max-w-[1440px] mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/workbench"
              className="font-mono text-sm font-semibold tracking-tight whitespace-nowrap text-slate-950 dark:text-white"
            >
              RAG RELIABILITY WORKBENCH
            </Link>
            {user && (
              <nav aria-label="Primary" className="hidden lg:flex items-center gap-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`inline-flex h-10 items-center gap-1.5 px-3 text-xs font-medium border transition-colors ${
                        active
                          ? "border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950"
                          : "border-transparent text-slate-700 dark:text-slate-300 hover:border-rule-light dark:hover:border-rule-dark hover:bg-canvas-muted dark:hover:bg-slate-800"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline font-mono text-xs text-slate-600 dark:text-slate-300 border border-rule-light dark:border-rule-dark px-2.5 py-2">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex h-10 items-center gap-1.5 border border-rule-light dark:border-rule-dark px-3 text-xs font-medium hover:bg-canvas-muted dark:hover:bg-slate-800 active:scale-[0.98]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
                <button
                  type="button"
                  aria-expanded={mobileMenuOpen}
                  aria-label="Toggle navigation menu"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  className="lg:hidden inline-flex h-10 w-10 items-center justify-center border border-rule-light dark:border-rule-dark"
                >
                  {mobileMenuOpen ? (
                    <X className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Menu className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center border border-rule-light dark:border-rule-dark px-3 text-xs font-medium hover:bg-canvas-muted dark:hover:bg-slate-800"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-10 items-center border border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 px-3 text-xs font-medium"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>

        {user && mobileMenuOpen && (
          <nav
            aria-label="Mobile"
            className="lg:hidden border-t border-rule-light dark:border-rule-dark px-4 py-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 bg-canvas-light dark:bg-canvas-dark"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`inline-flex h-10 items-center gap-1.5 px-3 text-xs font-medium border ${
                    active
                      ? "border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950"
                      : "border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </header>
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
