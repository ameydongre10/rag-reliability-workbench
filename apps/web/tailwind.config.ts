import type { Config } from "tailwindcss";

// Colours are CSS variables defined in globals.css, so light and dark share one set of names.
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--canvas)",
        surface: "var(--surface)",
        sunk: "var(--sunk)",
        rule: "var(--rule)",
        field: "var(--field)",
        ink: "var(--ink)",
        soft: "var(--soft)",
        pen: "var(--pen)",
        "on-pen": "var(--on-pen)",
        mark: "var(--mark)",
        "mark-ink": "var(--mark-ink)",
        ok: "var(--ok)",
        warn: "var(--warn)",
        "warn-bg": "var(--warn-bg)",
        bad: "var(--bad)",
        "bad-bg": "var(--bad-bg)",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
      },
      fontSize: {
        meta: ["0.8125rem", { lineHeight: "1.25rem" }],
      },
    },
  },
  plugins: [],
};

export default config;
