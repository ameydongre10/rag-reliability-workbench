"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const THEME_KEY = "rrw_theme";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    const isDark =
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem(THEME_KEY, next ? "dark" : "light");
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to slate dark mode"}
      className="inline-flex h-9 items-center gap-1.5 border border-rule-light dark:border-rule-dark bg-white dark:bg-canvas-darkSurface px-3 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-canvas-muted dark:hover:bg-slate-800 active:scale-[0.98] transition-colors"
    >
      {dark ? <Sun className="h-3.5 w-3.5" aria-hidden="true" /> : <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
      <span>{dark ? "Light" : "Slate Dark"}</span>
    </button>
  );
}
