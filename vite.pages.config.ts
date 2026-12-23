import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const directory = (name: string) =>
  fileURLToPath(new URL(name, import.meta.url));

export default defineConfig(() => {
  const api = process.env.VITE_SITEPULSE_API;
  if (!api || new URL(api).protocol !== "https:") {
    throw new Error(
      "Set VITE_SITEPULSE_API to the HTTPS URL of the workspace endpoint.",
    );
  }
  return {
    root: directory("./web"),
    base: "/sitepulse-ai/",
    publicDir: directory("./public"),
    resolve: { alias: { "@": directory("./") } },
    plugins: [react()],
    build: { outDir: directory("./out"), emptyOutDir: true },
  };
});
