/** @type {import('tailwindcss').Config} */
// Apple Music-inspired light design tokens (reference:
// github.com/aidinahmadian/AppleMusicUI — iOS Music app look:
// white surfaces, #f5f5f7 sidebar fills, #fa2d48 brand red,
// #1d1d1f primary text, #6e6e73 secondary text, system font).
// Token names from the original Spotify palette are kept so existing
// classes (bg-spotify-surface, text-brand, text-ink-secondary, ...)
// restyle everywhere without touching component logic.
export default {
  // Class-based dark mode: `dark` class on <html> (toggled in TopBar,
  // persisted in localStorage, defaults to the system preference).
  // Colors below are CSS-variable driven so one token swap themes the
  // whole app; variable values live in src/index.css (:root vs .dark).
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        spotify: {
          bg: "rgb(var(--spotify-bg) / <alpha-value>)",
          "bg-elevated": "rgb(var(--spotify-bg-elevated) / <alpha-value>)",
          "bg-highlight": "rgb(var(--spotify-bg-highlight) / <alpha-value>)",
          "bg-press": "rgb(var(--spotify-bg-press) / <alpha-value>)",
          surface: "rgb(var(--spotify-surface) / <alpha-value>)",
          "surface-hover": "rgb(var(--spotify-surface-hover) / <alpha-value>)",
          "surface-2": "rgb(var(--spotify-surface-2) / <alpha-value>)",
          "surface-3": "rgb(var(--spotify-surface-3) / <alpha-value>)",
          deco: "rgb(var(--spotify-deco) / <alpha-value>)",
        },
        brand: {
          DEFAULT: "rgb(var(--brand) / <alpha-value>)",
          hover: "rgb(var(--brand-hover) / <alpha-value>)",
          press: "rgb(var(--brand-press) / <alpha-value>)",
          accent: "rgb(var(--brand-accent) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--ink) / <alpha-value>)",
          primary: "rgb(var(--ink-primary) / <alpha-value>)",
          secondary: "rgb(var(--ink-secondary) / <alpha-value>)",
          muted: "rgb(var(--ink-muted) / <alpha-value>)",
          tertiary: "rgb(var(--ink-tertiary) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"SF Pro Display"', '"Segoe UI"', "system-ui", "sans-serif"],
        title: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', '"SF Pro Text"', '"Segoe UI"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      fontSize: {
        xxs: ["0.6875rem", { lineHeight: "1rem" }],
        xs: ["0.75rem", { lineHeight: "1rem" }],
        sm: ["0.8125rem", { lineHeight: "1rem" }],
        base: ["0.875rem", { lineHeight: "1rem" }],
        lg: ["1rem", { lineHeight: "1.25rem" }],
        xl: ["1.125rem", { lineHeight: "1.5rem" }],
        "2xl": ["1.5rem", { lineHeight: "2rem" }],
        "3xl": ["2rem", { lineHeight: "2.5rem" }],
        "4xl": ["3rem", { lineHeight: "1.1", fontWeight: "700" }],
      },
      spacing: {
        "sp-2": "2px",
        "sp-4": "4px",
        "sp-6": "6px",
        "sp-8": "8px",
        "sp-12": "12px",
        "sp-16": "16px",
        "sp-20": "20px",
        "sp-24": "24px",
        "sp-32": "32px",
        "sp-40": "40px",
        "sp-48": "48px",
        "sp-64": "64px",
      },
      borderRadius: {
        spotify: "6px",
        "spotify-lg": "10px",
        "spotify-xl": "14px",
        pill: "9999px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(0,0,0,0.08)",
        popover: "0 8px 30px rgba(0,0,0,0.12)",
      },
    },
  },
  plugins: [],
};
