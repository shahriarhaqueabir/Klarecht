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
  textWeight?: number;
  vectorWeight?: number;
  expandedTerms?: string[];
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

export const SEMANTIC_DISABLED_NOTE = "install nomic-embed GGUF to enable";

const TEXT_WEIGHT = 0.6;
const VECTOR_WEIGHT = 0.4;

export function semanticAvailability(embeddingModelPresent: boolean): {
  enabled: boolean;
  note: string | null;
} {
  return embeddingModelPresent
    ? { enabled: true, note: null }
    : { enabled: false, note: SEMANTIC_DISABLED_NOTE };
}

export function countNorms(): string {
  return `
    SELECT COUNT(*) AS c FROM norms_fts fts
    JOIN norms n ON n.id = fts.rowid
    JOIN laws l ON l.key = n.law_key
    WHERE norms_fts MATCH ?
  `;
}

export function countNormsMatching(
  db: Database.Database,
  query: string,
  category: string | null,
  lawKey: string | null,
): number {
  const trimmed = query.trim();
  if (!trimmed) return 0;

  const filters: string[] = [];
  const filterParams: string[] = [];
  if (category) {
    filters.push("l.category = ?");
    filterParams.push(category);
  }
  if (lawKey) {
    filters.push("n.law_key = ?");
    filterParams.push(lawKey);
  }
  const extra = filters.map((clause) => `AND ${clause}`).join(" ");

  try {
    const row = db
      .prepare(`${countNorms()} ${extra}`)
      .get(trimmed, ...filterParams) as { c: number };
    return row.c;
  } catch {
    const likeSql = `
      SELECT COUNT(*) AS c FROM norms n
      JOIN laws l ON l.key = n.law_key
      WHERE (n.content LIKE ? OR n.title LIKE ? OR n.norm_id LIKE ?) ${extra}
    `;
    const row = db
      .prepare(likeSql)
      .get(
        `%${trimmed}%`,
        `%${trimmed}%`,
        `%${trimmed}%`,
        ...filterParams,
      ) as { c: number };
    return row.c;
  }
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

  const ftsClauses = ["norms_fts MATCH ?"];
  const ftsParams: string[] = [trimmed];
  const likeClauses = ["(n.content LIKE ? OR n.title LIKE ? OR n.norm_id LIKE ?)"];
  const likeParams: string[] = [
    `%${trimmed}%`,
    `%${trimmed}%`,
    `%${trimmed}%`,
  ];
  if (category) {
    ftsClauses.push("l.category = ?");
    likeClauses.push("l.category = ?");
    ftsParams.push(category);
    likeParams.push(category);
  }
  if (lawKey) {
    ftsClauses.push("n.law_key = ?");
    likeClauses.push("n.law_key = ?");
    ftsParams.push(lawKey);
    likeParams.push(lawKey);
  }

  // For queries >= 3 chars, use FTS5 trigram
  if (trimmed.length >= 3) {
    try {
      const stmt = db.prepare(`
        SELECT n.id, n.law_key, n.norm_id, n.title, n.content,
               rank AS rank
        FROM norms_fts fts
        JOIN norms n ON n.id = fts.rowid
        JOIN laws l ON l.key = n.law_key
        WHERE ${ftsClauses.join(" AND ")}
        ORDER BY rank
        LIMIT ? OFFSET ?
      `);
      results = stmt.all(
        ...ftsParams,
        limit + offset,
        offset,
      ) as NormSearchResult[];
    } catch {
      // FTS query syntax error — fall through to LIKE
    }
  }

  // Fallback: LIKE search (handles short queries and FTS failures)
  if (results.length === 0) {
    const likeStmt = db.prepare(`
      SELECT n.id, n.law_key, n.norm_id, n.title, n.content, 0 AS rank
      FROM norms n
      JOIN laws l ON l.key = n.law_key
      WHERE ${likeClauses.join(" AND ")}
      LIMIT ? OFFSET ?
    `);
    results = likeStmt.all(
      ...likeParams,
      limit + offset,
      offset,
    ) as NormSearchResult[];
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
  candidateIds?: number[],
): NormSearchResult[] {
  if (!queryEmbedding || queryEmbedding.length === 0) return [];

  const candidates = candidateIds?.length
    ? [...new Set(candidateIds)].slice(0, Math.max(1, limit))
    : null;
  const placeholders = candidates ? candidates.map(() => "?").join(", ") : "";
  const sql = `
    SELECT ne.norm_id, n.id, n.law_key, n.norm_id, n.title, n.content, ne.embedding
    FROM norm_embeddings ne
    JOIN norms n ON n.id = ne.norm_id
    ${candidates ? `WHERE ne.norm_id IN (${placeholders})` : ""}
    LIMIT ?
  `;
  const params = candidates
    ? [...candidates, Math.max(1, limit * 2)]
    : [Math.max(1, limit * 2)];
  const rows = db.prepare(sql).all(...params) as (NormSearchResult & {
    embedding: Buffer;
  })[];

  const scored: (NormSearchResult & { similarity: number })[] = [];
  for (const row of rows) {
    const vec = Array.from(
      new Float32Array(
        row.embedding.buffer,
        row.embedding.byteOffset,
        row.embedding.byteLength / 4,
      ),
    );
    const sim = cosineSimilarity(queryEmbedding, vec);
    if (sim >= minSimilarity) {
      const { embedding: _embedding, ...result } = row;
      scored.push({ ...result, rank: 0, score: sim, similarity: sim });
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
  const candidateLimit = Math.max(1, limit + offset);
  const expandedTerms = extractLawKeys(query);

  // Get FTS results. Filters are already applied in SQL before the limit.
  const ftsResults = searchNorms(db, {
    query,
    limit: candidateLimit,
    offset: 0,
    sort,
    category,
    lawKey,
    cluster,
  });

  // Vector scoring is bounded to the same candidate set; no full-table scan.
  let vectorResults: NormSearchResult[] = [];
  if (queryEmbedding && queryEmbedding.length > 0) {
    vectorResults = searchNormsByVector(
      db,
      queryEmbedding,
      candidateLimit,
      0.3,
      ftsResults.map((r) => r.id),
    );
  }

  // Merge and deduplicate, with labelled fusion weights.
  const seen = new Set<number>();
  const merged: NormSearchResult[] = [];
  const metadata = {
    textWeight: TEXT_WEIGHT,
    vectorWeight: VECTOR_WEIGHT,
    expandedTerms,
  };

  for (const r of ftsResults) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    merged.push({ ...r, ...metadata, score: TEXT_WEIGHT });
  }

  for (const r of vectorResults) {
    if (seen.has(r.id)) {
      const existing = merged.find((m) => m.id === r.id);
      if (existing) existing.score = (existing.score || 0) + VECTOR_WEIGHT;
      continue;
    }
    seen.add(r.id);
    merged.push({ ...r, ...metadata, score: VECTOR_WEIGHT });
  }

  merged.sort((a, b) => (b.score || 0) - (a.score || 0));
  return merged.slice(offset, offset + limit);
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