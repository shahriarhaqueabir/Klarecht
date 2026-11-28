import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createDb, closeDb } from "@/lib/db";
import { translate } from "@/lib/ai-provider";

const TranslateBodySchema = z.object({
  text: z.string().min(1).max(50000),
  targetLang: z.string().min(1).max(10),
  sourceLang: z.string().default("de"),
  useCache: z.boolean().default(true),
});

// Language code → full name mapping
const LANG_NAMES: Record<string, string> = {
  en: "English",
  de: "German",
  tr: "Turkish",
  ar: "Arabic",
  fr: "French",
  es: "Spanish",
  pl: "Polish",
  uk: "Ukrainian",
  ru: "Russian",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
};

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const { checkRateLimit, getRateLimitHeaders } = await import("@/lib/rate-limiter");
  const rl = checkRateLimit(ip, "translate");
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      { status: 429, headers: getRateLimitHeaders(rl.remaining, rl.resetAt) },
    );
  }

  try {
    const body = await req.json();
    const parsed = TranslateBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { text, targetLang, sourceLang, useCache } = parsed.data;

    // Same language — return as-is
    if (sourceLang === targetLang) {
      return NextResponse.json({
        translation: text,
        cached: false,
        source: "passthrough",
      });
    }

    const db = createDb();
    try {
      // 1. Check cache
      if (useCache) {
        const cacheKey = `${sourceLang}:${text.substring(0, 200)}`;
        const cached = db
          .prepare(
            "SELECT translation FROM translations_cache WHERE source_text = ? AND target_lang = ?",
          )
          .get(cacheKey, targetLang) as { translation: string } | undefined;

        if (cached?.translation) {
          return NextResponse.json({
            translation: cached.translation,
            cached: true,
            source: "cache",
          });
        }
      }

      // 2. Translate via Ollama (if available)
      const langName = LANG_NAMES[targetLang] || targetLang;
      try {
        const translation = await translate(text, langName);
        if (translation) {
          // Cache the result
          try {
            const cacheKey = `${sourceLang}:${text.substring(0, 200)}`;
            db.prepare(
              "INSERT OR REPLACE INTO translations_cache (source_text, target_lang, translation) VALUES (?, ?, ?)",
            ).run(cacheKey, targetLang, translation);
          } catch {
            // Cache write failure is non-critical
          }

          return NextResponse.json({
            translation,
            cached: false,
            source: "ollama",
          });
        }
      } catch {
        // Ollama not available — fall through
      }

      // 3. Fallback: return original text
      return NextResponse.json({
        translation: text,
        cached: false,
        source: "fallback",
        available: false,
        message: "Translation unavailable — Ollama not running",
      });
    } finally {
      closeDb(db);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}