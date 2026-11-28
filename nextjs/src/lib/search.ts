import Database from "better-sqlite3";

export interface NormSearchResult {
  id: number;
  law_key: string;
  norm_id: string;
  title: string | null;
  content: string;
  rank: number;
  score?: number; // Combined FTS + vector score
  cluster?: string;
}

export interface LawSearchResult {
  key: string;
  title: string;
  title_en: string | null;
  category: string | null;
  norm_count?: number;
}

export type SortMode = "relevance" | "alpha" | "law_key" | "category";

export interface SearchOptions {
  query: string;
  limit?: number;
  offset?: number;
  sort?: SortMode;
  category?: string | null;
  lawKey?: string | null;
  cluster?: boolean;
}

/**
 * Search norms using FTS5 trigram tokenizer with sorting and clustering.
 */
export function searchNorms(
  db: Database.Database,
  options: SearchOptions,
): NormSearchResult[] {
  const { query, limit = 20, offset = 0, sort = "relevance", category, lawKey, cluster } =
    options;
  const trimmed = query.trim();
  if (!trimmed) return [];

  let results: NormSearchResult[] = [];

  // For queries >= 3 chars, use FTS5 trigram
  if (trimmed.length >= 3) {
    try {
      const stmt = db.prepare(`
        SELECT n.id, n.law_key, n.norm_id, n.title, n.content,
               rank AS rank
        FROM norms_fts fts
        JOIN norms n ON n.id = fts.rowid
        WHERE norms_fts MATCH ?
        ORDER BY rank
        LIMIT ? OFFSET ?
      `);
      results = stmt.all(trimmed, limit + offset, offset) as NormSearchResult[];
    } catch {
      // FTS query syntax error — fall through to LIKE
    }
  }

  // Fallback: LIKE search (handles short queries and FTS failures)
  if (results.length === 0) {
    const likeStmt = db.prepare(`
      SELECT id, law_key, norm_id, title, content, 0 AS rank
      FROM norms
      WHERE content LIKE ? OR title LIKE ? OR norm_id LIKE ?
      LIMIT ? OFFSET ?
    `);
    results = likeStmt.all(
      `%${trimmed}%`,
      `%${trimmed}%`,
      `%${trimmed}%`,
      limit + offset,
      offset,
    ) as NormSearchResult[];
  }

  // Filter by category (join with laws)
  if (category) {
    const lawKeysInCategory = new Set(
      (
        db
          .prepare("SELECT key FROM laws WHERE category = ?")
          .all(category) as { key: string }[]
      ).map((r) => r.key),
    );
    results = results.filter((r) => lawKeysInCategory.has(r.law_key));
  }

  // Filter by specific law key
  if (lawKey) {
    results = results.filter((r) => r.law_key === lawKey);
  }

  // Sort
  switch (sort) {
    case "alpha":
      results.sort((a, b) =>
        (a.title || a.norm_id).localeCompare(b.title || b.norm_id, "de"),
      );
      break;
    case "law_key":
      results.sort((a, b) => a.law_key.localeCompare(b.law_key));
      break;
    case "category":
      results.sort((a, b) => a.law_key.localeCompare(b.law_key));
      break;
    // "relevance" is default (already sorted by FTS rank)
  }

  // Cluster: group by law_key
  if (cluster) {
    const clustered: NormSearchResult[] = [];
    const seen = new Set<string>();
    for (const r of results) {
      if (!seen.has(r.law_key)) {
        seen.add(r.law_key);
        clustered.push({ ...r, cluster: r.law_key });
      }
    }
    // Add remaining results under their cluster
    for (const r of results) {
      if (r.cluster !== r.law_key) {
        clustered.push(r);
      }
    }
    return clustered.slice(0, limit);
  }

  return results.slice(0, limit);
}

export function searchLaws(
  db: Database.Database,
  query: string,
  limit: number = 20,
  sort: SortMode = "relevance",
): LawSearchResult[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // Exact key match first
  const exactStmt = db.prepare(`
    SELECT key, title, title_en, category FROM laws WHERE key = ? COLLATE NOCASE
  `);
  const exact = exactStmt.all(trimmed) as LawSearchResult[];
  if (exact.length > 0) {
    // Add norm count
    for (const law of exact) {
      const count = db
        .prepare("SELECT COUNT(*) as c FROM norms WHERE law_key = ?")
        .get(law.key) as { c: number };
      law.norm_count = count.c;
    }
    return exact;
  }

  // LIKE on title and key
  const stmt = db.prepare(`
    SELECT key, title, title_en, category FROM laws
    WHERE title LIKE ? OR key LIKE ? OR title_en LIKE ?
    LIMIT ?
  `);
  const results = stmt.all(
    `%${trimmed}%`,
    `%${trimmed}%`,
    `%${trimmed}%`,
    limit * 2,
  ) as LawSearchResult[];

  // Add norm counts
  for (const law of results) {
    const count = db
      .prepare("SELECT COUNT(*) as c FROM norms WHERE law_key = ?")
      .get(law.key) as { c: number };
    law.norm_count = count.c;
  }

  // Sort
  switch (sort) {
    case "alpha":
      results.sort((a, b) => a.title.localeCompare(b.title, "de"));
      break;
    case "law_key":
      results.sort((a, b) => a.key.localeCompare(b.key));
      break;
    case "category":
      results.sort((a, b) =>
        (a.category || "").localeCompare(b.category || "", "de"),
      );
      break;
  }

  return results.slice(0, limit);
}

/**
 * Cosine similarity between two vectors.
 */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Vector search: find norms most similar to a query embedding.
 * Returns results sorted by cosine similarity.
 */
export function searchNormsByVector(
  db: Database.Database,
  queryEmbedding: number[],
  limit: number = 20,
  minSimilarity: number = 0.3,
): NormSearchResult[] {
  if (!queryEmbedding || queryEmbedding.length === 0) return [];

  const rows = db
    .prepare(
      "SELECT ne.norm_id, n.id, n.law_key, n.norm_id, n.title, n.content FROM norm_embeddings ne JOIN norms n ON n.id = ne.norm_id",
    )
    .all() as (NormSearchResult & { embedding: Buffer })[];

  // We need to read embeddings separately
  const embedRows = db
    .prepare("SELECT norm_id, embedding FROM norm_embeddings")
    .all() as { norm_id: number; embedding: Buffer }[];

  const embedMap = new Map<number, number[]>();
  for (const row of embedRows) {
    const vec = new Float32Array(
      row.embedding.buffer,
      row.embedding.byteOffset,
      row.embedding.byteLength / 4,
    );
    embedMap.set(row.norm_id, Array.from(vec));
  }

  const scored: (NormSearchResult & { similarity: number })[] = [];
  for (const row of rows) {
    const vec = embedMap.get(row.id);
    if (!vec) continue;
    const sim = cosineSimilarity(queryEmbedding, vec);
    if (sim >= minSimilarity) {
      scored.push({ ...row, rank: 0, score: sim, similarity: sim });
    }
  }

  scored.sort((a, b) => b.similarity - a.similarity);
  return scored.slice(0, limit).map(({ similarity, ...rest }) => rest);
}

/**
 * Hybrid search: combine FTS5 results with vector similarity.
 * Merges both result sets, deduplicates, and re-ranks by combined score.
 */
export function hybridSearch(
  db: Database.Database,
  query: string,
  queryEmbedding: number[] | null,
  options: SearchOptions,
): NormSearchResult[] {
  const { limit = 20, offset = 0, sort = "relevance", category, lawKey, cluster } =
    options;

  // Get FTS results
  const ftsResults = searchNorms(db, { query, limit: limit * 2, offset: 0, sort, category, lawKey, cluster });

  // Get vector results if embedding is available
  let vectorResults: NormSearchResult[] = [];
  if (queryEmbedding && queryEmbedding.length > 0) {
    vectorResults = searchNormsByVector(db, queryEmbedding, limit * 2);
  }

  // Merge and deduplicate
  const seen = new Set<number>();
  const merged: NormSearchResult[] = [];

  // FTS results get a base score
  for (const r of ftsResults) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    merged.push({ ...r, score: 0.6 }); // FTS weight: 0.6
  }

  // Vector results get added/boosted
  for (const r of vectorResults) {
    if (seen.has(r.id)) {
      // Boost existing result
      const existing = merged.find((m) => m.id === r.id);
      if (existing) {
        existing.score = (existing.score || 0) + 0.4; // Vector weight: 0.4
      }
    } else {
      seen.add(r.id);
      merged.push({ ...r, score: 0.4 });
    }
  }

  // Sort by combined score
  merged.sort((a, b) => (b.score || 0) - (a.score || 0));

  // Apply filters
  let filtered = merged;
  if (category) {
    const lawKeysInCategory = new Set(
      (db.prepare("SELECT key FROM laws WHERE category = ?").all(category) as { key: string }[]).map((r) => r.key),
    );
    filtered = filtered.filter((r) => lawKeysInCategory.has(r.law_key));
  }
  if (lawKey) {
    filtered = filtered.filter((r) => r.law_key === lawKey);
  }

  return filtered.slice(offset, offset + limit);
}

export function getCategories(db: Database.Database): string[] {
  const rows = db
    .prepare("SELECT DISTINCT category FROM laws WHERE category IS NOT NULL ORDER BY category")
    .all() as { category: string }[];
  return rows.map((r) => r.category);
}

export function extractLawKeys(query: string): string[] {
  const known = new Set([
    "BGB",
    "StGB",
    "StVO",
    "StVZO",
    "KSchG",
    "GG",
    "ZPO",
    "StPO",
    "HGB",
    "AO",
    "SGB",
    "VwVfG",
    "BauGB",
    "BImSchG",
    "BDSG",
    "UWG",
    "MuSchG",
    "BUrlG",
    "InsO",
    "GWB",
    "PatG",
    "UrhG",
    "MarkenG",
    "GmbHG",
    "AktG",
    "HGB",
    "EStG",
    "KStG",
    "UStG",
    "GewStG",
  ]);
  const pattern = /\b([A-Z][A-Za-z0-9]{1,7}(?:[-/][A-Z][A-Za-z0-9]*)?)\b/g;
  const found: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(query)) !== null) {
    const candidate = match[1];
    if (known.has(candidate) && !seen.has(candidate)) {
      found.push(candidate);
      seen.add(candidate);
    }
  }
  return found;
}