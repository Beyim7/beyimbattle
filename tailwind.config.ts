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
          DEFAULT: "#0071e3",
          bright: "#147ce5",
          dim: "#005bb5",
          dark: "#ffffff",
          green: "#248a3d",
          greenBright: "#30a64a",
        },
        arena: {
          bg: "#f5f5f7",
          surface: "#ffffff",
          elevated: "#f0f0f2",
          border: "#d2d2d7",
          borderStrong: "#aeaeb2",
          text: "#1d1d1f",
          muted: "#68686d",
          subtle: "#86868b",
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
