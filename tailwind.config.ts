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
        // Design tokens from the VibeShort Admin Pro redesign plan
        // (Light: bg #F7F5FF, text #17152A, borders #EAE5F5,
        // primary #853BEB; Dark: bg #10101A, sidebar #171725,
        // cards #202034, primary #A66BFF, text #F5F2FF,
        // borders #343047).
        navy: {
          50: "#f3efff",
          100: "#e6defc",
          600: "#7c3aed",
          700: "#3b2a63",
          800: "#241547",
          900: "#17152a",
          950: "#10101a",
        },
        // Dark-mode surfaces (PDF tokens).
        night: {
          900: "#10101a",
          800: "#171725",
          700: "#202034",
          600: "#343047",
        },
        // Primary accent family — PDF primary: #853BEB (light),
        // #A66BFF (dark).
        brand: {
          500: "#a66bff",
          600: "#853beb",
          700: "#6d28d9",
        },
        lav: {
          50: "#f7f3ff",
          100: "#f7f5ff",
          200: "#eae5f5",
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
