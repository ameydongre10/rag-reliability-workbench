import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: {
          light: "#F7F7F5",
          surface: "#FFFFFF",
          muted: "#EFEFEA",
          dark: "#0F172A",
          darkSurface: "#1E293B",
          darkMuted: "#162032",
        },
        rule: {
          light: "#D6D6D0",
          dark: "#334155",
        },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
