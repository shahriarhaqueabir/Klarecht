import { NextRequest, NextResponse } from "next/server";
import { createDb, closeDb } from "@/lib/db";
import {
  searchLaws,
  searchNorms,
  hybridSearch,
  extractLawKeys,
  getCategories,
  type SortMode,
  type LawSearchResult,
} from "@/lib/search";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const category = searchParams.get("category");
  const lawKey = searchParams.get("lawKey");
  const sort = (searchParams.get("sort") || "relevance") as SortMode;
  const cluster = searchParams.get("cluster") === "true";
  const hybrid = searchParams.get("hybrid") === "true";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
  const offset = (page - 1) * limit;

  // Categories endpoint
  if (searchParams.get("categories") === "true") {
    const db = createDb();
    try {
      const categories = getCategories(db);
      return NextResponse.json({ categories });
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
    });
  }

  const db = createDb();
  try {
    const lawKeys = extractLawKeys(q);

    // Category-only browsing: no text query, just return laws in that category
    let laws: LawSearchResult[];
    let norms: ReturnType<typeof searchNorms>;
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
      norms = searchNorms(db, {
        query: q || "",
        limit,
        offset,
        sort,
        category: category || null,
        lawKey: lawKey || null,
        cluster,
      });
    }

    const filteredLaws = category && q.trim()
      ? laws.filter((l) => l.category === category)
      : laws;

    // Get total count for pagination
    let total = 0;
    if (q.trim()) {
      const totalStmt = db.prepare(
        "SELECT COUNT(*) as c FROM norms WHERE content LIKE ? OR title LIKE ?",
      );
      total = (totalStmt.get(`%${q}%`, `%${q}%`) as { c: number }).c;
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
    });
  } finally {
    closeDb(db);
  }
}