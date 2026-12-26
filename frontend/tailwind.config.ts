import type { Config } from "tailwindcss";
import typography from "@tailwindcss/typography";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#f99c00", 50: "#fff8eb", 100: "#ffeccb", 200: "#ffd68f", 300: "#ffbb52", 400: "#ffab26", 500: "#f99c00", 600: "#dd7a00", 700: "#b75a04", 800: "#94460b", 900: "#7a3a0c" },
        /* Surfaces and foreground are theme tokens (channels set on .surface-dark in globals.css). Fallbacks keep /admin identical. */
        white: "rgb(var(--fg, 255 255 255) / <alpha-value>)",
        paper: "#ffffff",
        ink: { DEFAULT: "#0b0b0c", 900: "rgb(var(--s9, 11 11 12) / <alpha-value>)", 800: "rgb(var(--s8, 20 20 22) / <alpha-value>)", 700: "rgb(var(--s7, 29 29 32) / <alpha-value>)", 600: "rgb(var(--s6, 42 42 46) / <alpha-value>)", 500: "#4a4a50", 400: "#86868b", 300: "#c7c7cc", 200: "#e5e5e7", 100: "#f5f5f7" },
      },
      fontFamily: { sans: ["var(--font-inter)", "system-ui", "sans-serif"], display: ["var(--font-display)", "var(--font-inter)", "sans-serif"] },
      maxWidth: { site: "80rem" },
      keyframes: { marquee: { from: { transform: "translateX(0)" }, to: { transform: "translateX(-50%)" } } },
      animation: { marquee: "marquee 35s linear infinite" },
    },
  },
  plugins: [typography],
};
export default config;
