import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "rgb(var(--arena-brand-rgb) / <alpha-value>)",
          bright: "rgb(var(--arena-brand-bright-rgb) / <alpha-value>)",
          dim: "rgb(var(--arena-brand-dim-rgb) / <alpha-value>)",
          dark: "var(--arena-brand-dark)",
        },
        arena: {
          bg: "rgb(var(--arena-bg-rgb) / <alpha-value>)",
          surface: "rgb(var(--arena-surface-rgb) / <alpha-value>)",
          elevated: "rgb(var(--arena-elevated-rgb) / <alpha-value>)",
          border: "rgb(var(--arena-border-rgb) / <alpha-value>)",
          borderStrong: "rgb(var(--arena-border-strong-rgb) / <alpha-value>)",
          text: "rgb(var(--arena-text-rgb) / <alpha-value>)",
          muted: "rgb(var(--arena-muted-rgb) / <alpha-value>)",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
