import fs from "fs";
import { NextRequest, NextResponse } from "next/server";
import { createDb, closeDb } from "@/lib/db";
import { loadConfig } from "@/lib/model-manager";
import { embedWithLlm } from "@/lib/llm";
import {
  searchLaws,
  searchNorms,
  hybridSearch,
  extractLawKeys,
  getCategories,
  countNormsMatching,
  semanticAvailability,
  type SortMode,
  type LawSearchResult,
  type NormSearchResult,
} from "@/lib/search";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const category = searchParams.get("category");
  const lawKey = searchParams.get("lawKey");
  const sort = (searchParams.get("sort") || "relevance") as SortMode;
  const cluster = searchParams.get("cluster") === "true";
  const semantic = searchParams.get("semantic") === "true";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
  const offset = (page - 1) * limit;

  const config = loadConfig();
  const embedAvailable = Boolean(
    config.embedModelPath && fs.existsSync(config.embedModelPath),
  );
  const availability = semanticAvailability(embedAvailable);
  const semanticState = (active: boolean, note: string | null) => ({
    requested: semantic,
    active,
    available: availability.enabled,
    note,
  });

  // Categories endpoint
  if (searchParams.get("categories") === "true") {
    const db = createDb();
    try {
      const categories = getCategories(db);
      return NextResponse.json({ categories, semantic: semanticState(false, null) });
    } finally {
      closeDb(db);
    }
  }

  if (!q.trim() && !category && !lawKey) {
    return NextResponse.json({
      query: q,
      lawKeys: [],
      laws: [],
      norms: [],
      categories: [],
      page,
      limit,
      total: 0,
      semantic: semanticState(false, semantic && !availability.enabled ? availability.note : null),
    });
  }

  const db = createDb();
  try {
    const lawKeys = extractLawKeys(q);

    // Category-only browsing: no text query, just return laws in that category
    let laws: LawSearchResult[];
    let norms: NormSearchResult[];
    let semanticActive = false;
    let semanticNote: string | null = null;
    if (!q.trim() && category) {
      const rows = db
        .prepare("SELECT key, title, title_en, category FROM laws WHERE category = ? ORDER BY key ASC LIMIT ? OFFSET ?")
        .all(category, limit, offset) as LawSearchResult[];
      for (const law of rows) {
        const count = db
          .prepare("SELECT COUNT(*) as c FROM norms WHERE law_key = ?")
          .get(law.key) as { c: number };
        law.norm_count = count.c;
      }
      laws = rows;
      norms = [];
    } else {
      laws = searchLaws(db, q || "", limit, sort);
      const normOptions = {
        query: q,
        limit,
        offset,
        sort,
        category: category || null,
        lawKey: lawKey || null,
        cluster,
      };

      if (semantic && !availability.enabled) {
        semanticNote = availability.note;
      }

      if (semantic && availability.enabled) {
        try {
          const embedding = await embedWithLlm(q.trim());
          if (embedding.length === 0) throw new Error("empty query embedding");
          norms = hybridSearch(db, q, embedding, normOptions);
          semanticActive = true;
        } catch {
          semanticNote = "semantic embedding unavailable";
          norms = searchNorms(db, normOptions);
        }
      } else {
        norms = searchNorms(db, normOptions);
      }
    }

    const filteredLaws = category && q.trim()
      ? laws.filter((l) => l.category === category)
      : laws;

    // Count with the same predicate as the result query.
    let total = 0;
    if (q.trim()) {
      total = countNormsMatching(db, q, category || null, lawKey || null);
    } else if (category) {
      const totalStmt = db.prepare(
        "SELECT COUNT(*) as c FROM laws WHERE category = ?",
      );
      total = (totalStmt.get(category) as { c: number }).c;
    }

    const categories = getCategories(db);

    return NextResponse.json({
      query: q,
      lawKeys,
      laws: filteredLaws,
      norms,
      categories,
      page,
      limit,
      total,
      hasMore: offset + norms.length < total,
      semantic: semanticState(semanticActive, semanticNote),
    });
  } finally {
    closeDb(db);
  }
}
