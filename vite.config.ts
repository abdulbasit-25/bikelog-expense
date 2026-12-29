import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  build: {
    assetsInlineLimit: 40000,
  } /* fonts inside the CSS so they work offline */,
});
