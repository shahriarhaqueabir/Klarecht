import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  envDir: "./",
  test: {
    environment: "jsdom",
    globals: true,
    // DB-backed tests share one SQLite file; parallel workers race on the WAL pragma.
    fileParallelism: false,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", ".next"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/__tests__/**",
        "src/**/*.d.ts",
      ],
      thresholds: {
        lines: 45,
        functions: 41,
        branches: 40,
        statements: 44,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
