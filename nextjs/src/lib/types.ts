export interface Law {
  key: string;
  title: string;
  alt_title: string;
  category: string;
  authority: string;
  status: string;
  jurisdiction: string;
  last_changed: string;
  source: string;
  total_norms: number;
}

export interface Norm {
  law_key: string;
  law_title: string;
  category: string;
  norm_id: string;
  norm_title: string;
  content: string;
}

export interface LawSearchResult {
  key: string;
  title: string;
  category: string;
  relevance?: number;
  normHits?: number;
  relevantNorms?: Array<{
    normId: string;
    title: string;
    content: string;
  }>;
}

// ── Chat Modes ──

export type ChatMode = "local" | "basic";

export const MODE_LABELS: Record<
  ChatMode,
  { label: string; description: string }
> = {
  local: {
    label: "Local Models",
    description:
      "Translation runs locally with a placed Hy-MT3 GGUF model. Search stays available without any model. No server setup or account is required.",
  },
  basic: {
    label: "Basic Search",
    description:
      "Searches laws and shows relevant paragraphs. Translation requires placing the local Hy-MT3 GGUF model.",
  },
};

// ── Language Support ──

export type AppLanguage =
  "de" | "en" | "tr" | "ar" | "fr" | "es" | "pl" | "uk" | "ru";

export const LANGUAGE_LABELS: Record<AppLanguage, string> = {
  de: "Deutsch",
  en: "English",
  tr: "Türkçe",
  ar: "العربية",
  fr: "Français",
  es: "Español",
  pl: "Polski",
  uk: "Українська",
  ru: "Русский",
};

export const LANGUAGE_NAMES: Record<AppLanguage, string> = {
  de: "German",
  en: "English",
  tr: "Turkish",
  ar: "Arabic",
  fr: "French",
  es: "Spanish",
  pl: "Polish",
  uk: "Ukrainian",
  ru: "Russian",
};

// ── Ollama Parameters ──

export interface OllamaParams {
  temperature: number;
  top_p: number;
  top_k: number;
  max_tokens: number;
  system_prompt: string;
}

export const DEFAULT_OLLAMA_PARAMS: OllamaParams = {
  temperature: 0.3,
  top_p: 0.9,
  top_k: 40,
  max_tokens: 8192,
  system_prompt: "", // Will be populated from SYSTEM_PROMPT in chat.ts if empty
};

export interface ChatSettings {
  mode: ChatMode;
  language: AppLanguage;
  /** Path to the manually placed Hy-MT3 GGUF used for on-demand translation. */
  translateModelPath?: string | null;
  /**
   * Legacy fields kept only for dormant chat/guidance state migration.
   * The MVP never uses them for search or translation.
   */
  ollamaUrl: string;
  ollamaParams: OllamaParams;
}

export const DEFAULT_CHAT_SETTINGS: ChatSettings = {
  mode: "basic",
  language: "en",
  translateModelPath: null,
  ollamaUrl: "",
  ollamaParams: DEFAULT_OLLAMA_PARAMS,
};

export interface CitedLaw {
  law_key: string;
  norm_id: string;
  law_title: string;
  /** Truncated norm content for AI context (client-side only). */
  content?: string;
}

// ── Norm Explanations ──

export interface NormExplanation {
  norm_id: string;
  law_key: string;
  law_title: string;
  lang: AppLanguage;
  translation: string;
  summary: string;
  implications: string;
  next_steps: string;
  disclaimer: string;
  is_official?: boolean;
}
