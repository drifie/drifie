/** @type {import('tailwindcss').Config} */
// PCRemote design tokens: warm paper canvas (#F6F5F1), white raised surfaces,
// secondary fill (#ECEBE6), ink text (#111214 / #5C6270 / #6A707C / glyph #B4B9C4),
// hairline rgba(40,36,30,0.10), single cobalt accent (#0066FF), system SF font.
// Legacy token names (spotify-*, brand, ink-*) are kept and remapped in
// src/index.css so existing classes restyle everywhere without logic changes.
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--canvas) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        fill: "rgb(var(--fill) / <alpha-value>)",
        hairline: "rgb(var(--hairline-rgb) / var(--hairline-a))",
        accent: "rgb(var(--accent) / <alpha-value>)",
        "accent-text": "rgb(var(--accent-text) / <alpha-value>)",
        "accent-strong": "rgb(var(--accent-strong) / <alpha-value>)",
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
          glyph: "rgb(var(--glyph) / <alpha-value>)",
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
