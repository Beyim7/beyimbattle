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
          DEFAULT: "#30d158",
          bright: "#45df6b",
          dim: "#248a42",
          dark: "#07140a",
        },
        arena: {
          bg: "#090a0b",
          surface: "#141517",
          elevated: "#1c1d20",
          border: "#2b2c2f",
          borderStrong: "#3b3c40",
          text: "#f5f5f7",
          muted: "#a1a1a6",
          subtle: "#73747a",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      borderRadius: {
        DEFAULT: "var(--radius-control)",
        md: "var(--radius-panel)",
        lg: "var(--radius-large)",
        panel: "var(--radius-panel)",
        control: "var(--radius-control)",
      },
      boxShadow: {
        panel: "var(--shadow-panel)",
        raised: "var(--shadow-raised)",
      },
      spacing: {
        page: "var(--page-gutter)",
      },
    },
  },
  plugins: [],
};

export default config;
