import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createDb, closeDb } from "@/lib/db";
import { translate } from "@/lib/ai-provider";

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
    let ollamaAvailable = true;

    try {
      const langName = LANG_NAMES[targetLang] || targetLang;

      for (const text of texts) {
        // Check cache first
        const cacheKey = `${sourceLang}:${text.substring(0, 200)}`;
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

        // Translate via Ollama
        if (ollamaAvailable) {
          try {
            const translation = await translate(text, langName);
            if (translation) {
              translations.push(translation);
              cached.push(false);
              // Cache it
              try {
                db.prepare(
                  "INSERT OR REPLACE INTO translations_cache (source_text, target_lang, translation) VALUES (?, ?, ?)",
                ).run(cacheKey, targetLang, translation);
              } catch {}
              continue;
            }
          } catch {
            ollamaAvailable = false;
          }
        }

        // Fallback
        translations.push(text);
        cached.push(false);
      }

      return NextResponse.json({
        translations,
        cached,
        source: ollamaAvailable ? "ollama" : "mixed",
        available: ollamaAvailable,
      });
    } finally {
      closeDb(db);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}