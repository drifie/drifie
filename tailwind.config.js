/** @type {import('tailwindcss').Config} */
// Apple Music-inspired light design tokens (reference:
// github.com/aidinahmadian/AppleMusicUI — iOS Music app look:
// white surfaces, #f5f5f7 sidebar fills, #fa2d48 brand red,
// #1d1d1f primary text, #6e6e73 secondary text, system font).
// Token names from the original Spotify palette are kept so existing
// classes (bg-spotify-surface, text-brand, text-ink-secondary, ...)
// restyle everywhere without touching component logic.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        spotify: {
          bg: "#ffffff",
          "bg-elevated": "#f5f5f7",
          "bg-highlight": "#f2f2f7",
          "bg-press": "#e8e8ed",
          surface: "#f5f5f7",
          "surface-hover": "#ececf1",
          "surface-2": "#e9e9ee",
          "surface-3": "#dedee4",
          deco: "#e5e5ea",
        },
        brand: {
          DEFAULT: "#fa2d48",
          hover: "#e8263f",
          press: "#c81e33",
          accent: "#fc5c7c",
        },
        ink: {
          DEFAULT: "#1d1d1f",
          primary: "#1d1d1f",
          secondary: "#6e6e73",
          muted: "#86868b",
          tertiary: "#aeaeb2",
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
