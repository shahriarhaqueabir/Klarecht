"use client";

import { useState } from "react";

interface Props {
  text: string;
  sourceLang?: string;
  label?: string;
}

const TARGET_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "tr", label: "Turkish" },
  { code: "ar", label: "Arabic" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "pl", label: "Polish" },
  { code: "uk", label: "Ukrainian" },
  { code: "ru", label: "Russian" },
] as const;

export function NormTranslation({ text, sourceLang = "de", label = "Translate" }: Props) {
  const [targetLang, setTargetLang] = useState<string>("en");
  const [translation, setTranslation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    setError(null);
    setTranslation(null);
    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, sourceLang, targetLang, useCache: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Translation request failed");
      if (data.available === false) {
        setError(data.error || "Translation unavailable");
      } else {
        setTranslation(data.translation as string);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Translation unavailable");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-border p-3" data-testid="norm-translation">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="translation-language" className="text-sm">Target language</label>
        <select
          id="translation-language"
          value={targetLang}
          onChange={(event) => setTargetLang(event.target.value)}
          className="rounded border border-border bg-background px-2 py-1 text-sm"
        >
          {TARGET_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>{lang.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={run}
          disabled={loading}
          className="rounded bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50"
        >
          {loading ? "Translating…" : label}
        </button>
      </div>

      {(translation || error) && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Original (German)</p>
            <p className="whitespace-pre-wrap text-sm">{text}</p>
          </div>
          <div>
            <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Translation</p>
            {translation ? (
              <p className="whitespace-pre-wrap text-sm">{translation}</p>
            ) : (
              <p className="text-sm text-destructive" role="alert">{error}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
