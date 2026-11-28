import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createDb, closeDb } from "@/lib/db";
import { hybridSearch, extractLawKeys, getCategories } from "@/lib/search";

const HybridSearchSchema = z.object({
  query: z.string().min(1).max(1000),
  embedding: z.array(z.number()).optional(),
  category: z.string().nullable().optional(),
  lawKey: z.string().nullable().optional(),
  sort: z.enum(["relevance", "alpha", "law_key", "category"]).default("relevance"),
  limit: z.number().min(1).max(50).default(20),
  offset: z.number().min(0).default(0),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = HybridSearchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { query, embedding, category, lawKey, sort, limit, offset } = parsed.data;

    const db = createDb();
    try {
      const lawKeys = extractLawKeys(query);
      const norms = hybridSearch(db, query, embedding || null, {
        query,
        limit,
        offset,
        sort,
        category: category || null,
        lawKey: lawKey || null,
        cluster: false,
      });

      const categories = getCategories(db);

      return NextResponse.json({
        query,
        lawKeys,
        norms,
        categories,
        hasVector: !!embedding && embedding.length > 0,
      });
    } finally {
      closeDb(db);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}