import type { Config } from "tailwindcss";

const config: Config = {
  future: {
    // Avoid sticky hover styles/transitions during touch scrolling on Android.
    hoverOnlyWhenSupported: true,
  },
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--color-bg) / <alpha-value>)",
        panel: {
          DEFAULT: "rgb(var(--color-surface) / <alpha-value>)",
          raised: "rgb(var(--color-surface-raised) / <alpha-value>)",
          overlay: "rgb(var(--color-surface-overlay) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--color-text) / <alpha-value>)",
          muted: "rgb(var(--color-text-muted) / <alpha-value>)",
          subtle: "rgb(var(--color-text-subtle) / <alpha-value>)",
        },
        accent: "rgb(var(--platform-accent-rgb, 94 184 255) / <alpha-value>)",
        // Neutral cool-gray scale kept coherent with every page while screens are migrated.
        gray: {
          50: "#f6f7fb",
          100: "#eceff6",
          200: "#d7dce8",
          300: "#b8c0d2",
          400: "#949db3",
          500: "#747e94",
          600: "#555f74",
          700: "#394153",
          800: "#212632",
          900: "#131720",
          950: "#0a0d13",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-onest)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
        display: [
          "var(--font-onest)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        panel: "0 1px 0 0 rgb(255 255 255 / 0.035) inset, 0 18px 40px -24px rgb(0 0 0 / 0.8)",
        lift: "0 24px 50px -20px rgb(0 0 0 / 0.85)",
        focus: "0 0 0 3px rgb(var(--platform-accent-rgb, 94 184 255) / 0.28)",
      },
      keyframes: {
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        shimmer: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
        "sheet-up": {
          "0%": { opacity: "0", transform: "translateY(24px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "slide-up": "slide-up 0.24s cubic-bezier(0.22, 1, 0.36, 1) both",
        "fade-in": "fade-in 0.2s ease-out both",
        shimmer: "shimmer 1.6s infinite",
        "sheet-up": "sheet-up 0.26s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [],
};

export default config;
