import { describe, expect, it } from "vitest";
import {
  countNorms,
  hybridSearch,
  searchNorms,
  searchNormsByVector,
  semanticAvailability,
  SEMANTIC_DISABLED_NOTE,
} from "./search";
import { closeDb, createDb } from "./db";

describe("search MVP contracts", () => {
  it("reports semantic search as unavailable without the embedding GGUF", () => {
    expect(semanticAvailability(false)).toEqual({
      enabled: false,
      note: "install nomic-embed GGUF to enable",
    });
  });

  it("reports semantic search availability with the embedding GGUF", () => {
    expect(semanticAvailability(true)).toEqual({ enabled: true, note: null });
  });

  it("uses the exact disabled note", () => {
    expect(SEMANTIC_DISABLED_NOTE).toBe("install nomic-embed GGUF to enable");
  });

  it("exposes one count query that mirrors the result predicate", () => {
    expect(countNorms()).toContain("norms_fts MATCH");
  });

  it("filters by category before applying the result limit", () => {
    const db = createDb(":memory:");
    try {
      db.exec(`
        INSERT INTO laws (key, title, category) VALUES
          ('BGB', 'Bürgerliches Gesetzbuch', 'civil'),
          ('StGB', 'Strafgesetzbuch', 'criminal');
        INSERT INTO norms (law_key, norm_id, title, content) VALUES
          ('BGB', '§ 535', 'Mietvertrag', 'Miete und Mietvertrag'),
          ('BGB', '§ 558', 'Mieterhöhung', 'Die Miete kann erhöht werden'),
          ('StGB', '§ 242', 'Diebstahl', 'Miete fremder Sachen');
      `);
      const results = searchNorms(db, {
        query: "Miete",
        limit: 1,
        category: "criminal",
      });
      expect(results.map((r) => r.law_key)).toEqual(["StGB"]);
    } finally {
      closeDb(db);
    }
  });

  it("limits vector scoring to the supplied candidate ids", () => {
    const db = createDb(":memory:");
    try {
      db.exec(`
        INSERT INTO laws (key, title, category) VALUES ('BGB', 'Bürgerliches Gesetzbuch', 'civil');
        INSERT INTO norms (law_key, norm_id, title, content) VALUES
          ('BGB', '§ 1', 'Erster', 'erster Test'),
          ('BGB', '§ 2', 'Zweiter', 'zweiter Test');
      `);
      const ids = db.prepare("SELECT id FROM norms ORDER BY id").all() as {
        id: number;
      }[];
      const embed = (values: number[]) =>
        Buffer.from(new Float32Array(values).buffer);
      db.prepare(
        "INSERT INTO norm_embeddings (norm_id, embedding, model) VALUES (?, ?, ?)",
      ).run(ids[0].id, embed([1, 0, 0]), "nomic-embed-text");
      db.prepare(
        "INSERT INTO norm_embeddings (norm_id, embedding, model) VALUES (?, ?, ?)",
      ).run(ids[1].id, embed([0, 1, 0]), "nomic-embed-text");

      const results = searchNormsByVector(db, [1, 0, 0], 10, 0, [ids[1].id]);
      expect(results.map((r) => r.id)).toEqual([ids[1].id]);
    } finally {
      closeDb(db);
    }
  });

  it("labels the fusion weights in hybrid search metadata", () => {
    const db = createDb(":memory:");
    try {
      db.exec(`
        INSERT INTO laws (key, title, category) VALUES ('BGB', 'Bürgerliches Gesetzbuch', 'civil');
        INSERT INTO norms (law_key, norm_id, title, content) VALUES
          ('BGB', '§ 535', 'Mietvertrag', 'Miete und Mietvertrag');
      `);
      const results = hybridSearch(db, "Miete", null, {
        query: "Miete",
        limit: 10,
      });
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].textWeight).toBe(0.6);
      expect(results[0].vectorWeight).toBe(0.4);
    } finally {
      closeDb(db);
    }
  });
});
