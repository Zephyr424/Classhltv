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
        card: "0 0 0 1px rgba(255,255,255,0.04), 0 20px 50px -24px rgba(0,0,0,0.65)",
      },
    },
  },
  plugins: [],
};

export default config;
