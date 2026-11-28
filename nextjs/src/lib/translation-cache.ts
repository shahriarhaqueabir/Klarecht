import { createHash } from "crypto";
import { TRANSLATION_MODEL_ID } from "./model-constants";

export interface TranslationCacheInput {
  text: string;
  sourceLang: string;
  targetLang: string;
  modelId?: string;
}

/**
 * translations_cache has no source-language or model column, so the composite
 * key is stored in source_text. No schema change is required.
 */
export function translationCacheKey(input: TranslationCacheInput): string {
  const modelId = input.modelId ?? TRANSLATION_MODEL_ID;
  return createHash("sha256")
    .update(`${input.text}${input.sourceLang}${input.targetLang}${modelId}`)
    .digest("hex");
}
