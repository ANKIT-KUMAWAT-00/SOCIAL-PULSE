import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ["'Syncopate'", "sans-serif"],
        sans: ["'Space Grotesk'", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
      colors: {
        base: "#07090D",
        surface: {
          DEFAULT: "#0E1218",
          raised: "#151B24",
          border: "rgba(190, 215, 255, 0.14)",
          highlight: "rgba(255, 255, 255, 0.06)",
        },
        raised: "#151B24",
        hairline: "rgba(190, 215, 255, 0.14)",
        content: {
          DEFAULT: "#E8EEF6",
          muted: "#8C9BB0",
        },
        // Accents (colour-blind safe palette)
        ion: {
          DEFAULT: "#4FA3E0",
          light: "#79BCED",
          dark: "#2A81C2",
        },
        amber: {
          DEFAULT: "#E8A33D",
          light: "#F0BA66",
          dark: "#C7821B",
        },
        teal: {
          DEFAULT: "#4DB6A0",
          light: "#75C8B6",
          dark: "#339480",
        },
        rose: {
          DEFAULT: "#D96C75",
          light: "#E58E95",
          dark: "#BA4953",
        },
        violet: {
          DEFAULT: "#9B8AE0",
          light: "#B6A9EA",
          dark: "#7964C9",
        },
        lime: {
          DEFAULT: "#C2CF6B",
          light: "#D2DC8D",
          dark: "#9EAC44",
        },
        noise: {
          DEFAULT: "#5B6678",
          light: "#788497",
          dark: "#414B5A",
        },
        // Aliases for backward compatibility
        electric: {
          DEFAULT: "#4FA3E0",
          light: "#79BCED",
          dark: "#2A81C2",
        },
        cyber: {
          DEFAULT: "#D96C75",
          light: "#E58E95",
          dark: "#BA4953",
        },
        void: {
          DEFAULT: "#07090D",
          950: "#07090D",
          900: "#0A0D13",
          850: "#0E1218",
          800: "#151B24",
        },
      },
      boxShadow: {
        glass: "0 8px 32px 0 rgba(0, 0, 0, 0.37), inset 0 1px 0 0 rgba(255, 255, 255, 0.08)",
        "glass-raised": "0 14px 40px -8px rgba(0, 0, 0, 0.55), inset 0 1px 0 0 rgba(255, 255, 255, 0.12)",
        "soft-depth": "0 20px 48px -12px rgba(2, 6, 12, 0.8)",
      },
      backgroundImage: {
        "specular-gradient": "radial-gradient(circle at var(--mouse-x, 50%) var(--mouse-y, 50%), rgba(255,255,255,0.06), transparent 60%)",
        "glass-gradient": "linear-gradient(180deg, rgba(21, 27, 36, 0.75) 0%, rgba(14, 18, 24, 0.85) 100%)",
      },
    },
  },
  plugins: [],
};

export default config;
