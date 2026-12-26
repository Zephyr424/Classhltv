import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0f172a",
        paper: "#f6f7fb",
        gold: "#d4a017",
        crown: "#b8860b",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,23,42,.05), 0 8px 24px rgba(15,23,42,.04)",
      },
    },
  },
  plugins: [],
};

export default config;
