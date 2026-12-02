import type { Config } from "tailwindcss";
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Vazirmatn", "Tahoma", "system-ui", "sans-serif"],
      },
      colors: {
        brand: {
          50: "#eef7f2", 100: "#d7ecdf", 200: "#b0d9c4", 300: "#84c2a6",
          400: "#57a884", 500: "#37896a", 600: "#276e54", 700: "#225947",
          800: "#1f493a", 900: "#1c3c31", 950: "#0e211b"
        },
        amberx: { 400: "#f5b53f", 500: "#e9a020", 600: "#c97f10" }
      },
      boxShadow: {
        card: "0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08)",
        pop: "0 8px 30px rgba(16,24,40,.16)",
      },
      borderRadius: { xl2: "1rem" },
    },
  },
  plugins: [],
};
export default config;
