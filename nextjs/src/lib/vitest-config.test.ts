import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Vitest configuration", () => {
  it("serializes test files because they share one SQLite database", () => {
    const configPath = path.resolve(process.cwd(), "vitest.config.ts");
    const config = readFileSync(configPath, "utf8");

    // Parallel workers race on PRAGMA journal_mode = WAL in src/lib/db.ts,
    // producing intermittent "disk I/O error" failures in DB-backed tests.
    expect(config).toMatch(/fileParallelism:\s*false/);
  });
});
