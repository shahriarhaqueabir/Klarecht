import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createDb, closeDb } from "@/lib/db";
import { translateWithLocalModel } from "@/lib/llm";
import { translationCacheKey } from "@/lib/translation-cache";
import { TRANSLATION_MODEL_ID } from "@/lib/model-constants";

const BatchTranslateSchema = z.object({
  texts: z.array(z.string().min(1).max(5000)).min(1).max(50),
  targetLang: z.string().min(1).max(10),
  sourceLang: z.string().default("de"),
});

const LANG_NAMES: Record<string, string> = {
  en: "English", de: "German", tr: "Turkish", ar: "Arabic",
  fr: "French", es: "Spanish", pl: "Polish", uk: "Ukrainian",
  ru: "Russian", it: "Italian", pt: "Portuguese", nl: "Dutch",
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = BatchTranslateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { texts, targetLang, sourceLang } = parsed.data;

    if (sourceLang === targetLang) {
      return NextResponse.json({
        translations: texts,
        cached: texts.map(() => false),
        source: "passthrough",
      });
    }

    const db = createDb();
    const translations: string[] = [];
    const cached: boolean[] = [];
    let source = "node-llama-cpp";
    let available = true;

    try {
      const langName = LANG_NAMES[targetLang] || targetLang;

      for (const text of texts) {
        const cacheKey = translationCacheKey({
          text,
          sourceLang,
          targetLang,
          modelId: TRANSLATION_MODEL_ID,
        });
        const cachedRow = db
          .prepare(
            "SELECT translation FROM translations_cache WHERE source_text = ? AND target_lang = ?",
          )
          .get(cacheKey, targetLang) as { translation: string } | undefined;

        if (cachedRow?.translation) {
          translations.push(cachedRow.translation);
          cached.push(true);
          continue;
        }

        try {
          const translation = await translateWithLocalModel(text, langName);
          if (!translation) throw new Error("empty translation");
          translations.push(translation);
          cached.push(false);
          try {
            db.prepare(
              "INSERT OR REPLACE INTO translations_cache (source_text, target_lang, translation) VALUES (?, ?, ?)",
            ).run(cacheKey, targetLang, translation);
          } catch {
            // Cache write failure is non-critical.
          }
        } catch {
          // Never return a partial translation; keep the original text.
          translations.push(text);
          cached.push(false);
          source = "unavailable";
          available = false;
        }
      }

      return NextResponse.json({ translations, cached, source, available });
    } finally {
      closeDb(db);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
