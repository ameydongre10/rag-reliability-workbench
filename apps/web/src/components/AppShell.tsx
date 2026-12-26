"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import { BackendBanner, BackendFooter, useBackendHealth } from "@/components/BackendStatus";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, IconButton, buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";

const NAV_ITEMS = [
  { href: "/workbench", label: "Workbench" },
  { href: "/documents", label: "Documents" },
  { href: "/question-sets", label: "Question sets" },
  { href: "/experiments", label: "Experiments" },
  { href: "/studies", label: "Studies" },
  { href: "/history", label: "History" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const backend = useBackendHealth();

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    router.push("/login");
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-20 focus:bg-pen focus:px-3 focus:py-2 focus:text-sm focus:text-on-pen"
      >
        Skip to content
      </a>
      <header className="border-b border-rule bg-surface">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex h-full min-w-0 items-center gap-6">
            <Link href="/workbench" className="truncate text-[15px] font-semibold tracking-tight">
              RAG Reliability Workbench
            </Link>
            {user && (
              <nav aria-label="Primary" className="hidden h-full lg:flex">
                {NAV_ITEMS.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex h-full items-center border-y-2 border-t-transparent px-3 text-sm transition-colors ${
                        active
                          ? "border-b-pen font-medium text-ink"
                          : "border-b-transparent text-soft hover:text-ink"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            {user ? (
              <>
                <span className="hidden max-w-[14rem] truncate text-meta text-soft xl:inline" title={user.email}>
                  {user.email}
                </span>
                <Button size="sm" onClick={handleLogout} className="hidden lg:inline-flex">
                  Sign out
                </Button>
                <IconButton
                  label={menuOpen ? "Close menu" : "Open menu"}
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className="lg:hidden"
                >
                  {menuOpen ? (
                    <X className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Menu className="h-5 w-5" aria-hidden="true" />
                  )}
                </IconButton>
              </>
            ) : (
              !loading &&
              pathname !== "/login" && (
                <Link href="/login" className={buttonClass("secondary", "sm")}>
                  Sign in
                </Link>
              )
            )}
          </div>
        </div>

        {user && menuOpen && (
          <div className="border-t border-rule px-4 pb-4 pt-2 sm:px-6 lg:hidden">
            <nav aria-label="Primary">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`flex h-11 items-center border-l-2 pl-3 ${
                      active ? "border-pen font-medium" : "border-transparent text-soft"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="mt-2 flex items-center justify-between gap-4 border-t border-rule pt-3">
              <span className="truncate text-meta text-soft">{user.email}</span>
              <Button size="sm" onClick={handleLogout}>
                Sign out
              </Button>
            </div>
          </div>
        )}
      </header>
      <BackendBanner {...backend} />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 outline-none sm:px-6">
        {children}
      </main>
      <BackendFooter {...backend} />
    </div>
  );
}
