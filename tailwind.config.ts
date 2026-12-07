import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "Inter",
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
      },
      colors: {
        // Deep violet-navy ink used for headings and strong text
        // (QERZA-style palette: near-black plum, not blue).
        navy: {
          50: "#f3efff",
          100: "#e6defc",
          600: "#7c3aed",
          700: "#3b2a63",
          800: "#241547",
          900: "#17112b",
          950: "#100a20",
        },
        // Primary accent family — violet (was green in the first
        // version of the panel; the class name is kept so existing
        // components pick up the new palette automatically).
        brand: {
          500: "#8b5cf6",
          600: "#7c3aed",
          700: "#6d28d9",
        },
        lav: {
          50: "#f7f3ff",
          100: "#efeafd",
          200: "#e2d7fb",
        },
      },
      boxShadow: {
        card: "0 12px 32px -12px rgba(76, 29, 149, 0.16), 0 2px 8px rgba(76, 29, 149, 0.05)",
        soft: "0 6px 20px -8px rgba(76, 29, 149, 0.14)",
        glow: "0 10px 24px -8px rgba(124, 58, 237, 0.55)",
      },
    },
  },
  plugins: [],
} satisfies Config;
