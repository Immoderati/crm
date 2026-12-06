import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/unit/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    projects: [
      {
        // Logica pura (controllo IA con Mistral finto, link delle fonti, ...).
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        // Permessi e flusso editoriale su un Postgres usa e getta.
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts"],
          globalSetup: ["tests/db/global-setup.ts"],
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
