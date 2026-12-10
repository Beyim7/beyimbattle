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
          DEFAULT: "#2fd36b",
          bright: "#3ef07e",
          dim: "#188844",
          dark: "#04110a",
        },
        arena: {
          bg: "#050806",
          surface: "#0b120d",
          elevated: "#101a13",
          border: "#16301f",
          borderStrong: "#1f472d",
          text: "#f4f7f4",
          muted: "#8ea093",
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
