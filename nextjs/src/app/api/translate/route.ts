import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createDb, closeDb } from "@/lib/db";
import { translateWithLocalModel } from "@/lib/llm";
import { translationCacheKey } from "@/lib/translation-cache";
import { TRANSLATION_MODEL_ID } from "@/lib/model-constants";

const TranslateBodySchema = z.object({
  text: z.string().min(1).max(50000),
  targetLang: z.string().min(1).max(10),
  sourceLang: z.string().min(1).max(10).default("de"),
  useCache: z.boolean().default(true),
});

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
    const parsed = TranslateBodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { text, targetLang, sourceLang, useCache } = parsed.data;

    if (sourceLang === targetLang) {
      return NextResponse.json({
        translation: text,
        cached: false,
        source: "passthrough",
      });
    }

    const cacheKey = translationCacheKey({
      text,
      sourceLang,
      targetLang,
      modelId: TRANSLATION_MODEL_ID,
    });

    const db = createDb();
    try {
      if (useCache) {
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

      const langName = LANG_NAMES[targetLang] || targetLang;
      try {
        const translation = await translateWithLocalModel(text, langName);
        if (!translation) throw new Error("empty translation");
        try {
          db.prepare(
            "INSERT OR REPLACE INTO translations_cache (source_text, target_lang, translation) VALUES (?, ?, ?)",
          ).run(cacheKey, targetLang, translation);
        } catch {
          // Cache write failure is non-critical.
        }
        return NextResponse.json({ translation, cached: false, source: "node-llama-cpp" });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Translation failed";
        // Never return a partial translation. Show the German original.
        return NextResponse.json({
          translation: text,
          cached: false,
          source: "unavailable",
          available: false,
          error: message,
        });
      }
    } finally {
      closeDb(db);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
