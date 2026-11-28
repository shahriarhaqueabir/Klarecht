"use client";

import { useState, useEffect } from "react";
import { Settings, Database, FileText, Languages } from "lucide-react";
import { useChat } from "../../components/chat-context";
import { useOnboarding } from "../../components/onboarding-context";
import { useLanguage } from "../../hooks/useLanguage";
import { LANGUAGE_LABELS, type AppLanguage } from "../../lib/types";
import { EXPECTED_MODELS } from "../../lib/model-catalog";
import { SystemStatus } from "../../components/system-status";

interface DetectedModel {
  name: string;
  path: string;
  sizeBytes: number;
}

interface ExpectedModel {
  id: string;
  role: "translate" | "embed";
  name: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  sourceUrl: string;
  license: string;
}

const PLACEMENT_TEXT = "Place the file manually, then select it below.";

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 * 1024
    ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
    : `${(bytes / 1024 ** 2).toFixed(0)} MB`;
}

export default function SettingsPage() {
  useEffect(() => {
    document.title = "Settings — German Law Vault";
  }, []);

  const { updateSettings } = useChat();
  const {
    state: onboardingState,
    setShowWizard,
    resetOnboarding,
  } = useOnboarding();
  const { language } = useLanguage();

  const [saved, setSaved] = useState(false);
  const [detected, setDetected] = useState<DetectedModel[]>([]);
  const [configured, setConfigured] = useState<Record<string, string | null>>(
    {},
  );
  const [modelError, setModelError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/models/available")
      .then((res) => {
        if (!res.ok) throw new Error("Could not scan models");
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setDetected(data.detected || []);
        setConfigured({
          translateModelPath: data.configured?.translateModelPath ?? null,
          embedModelPath: data.configured?.embedModelPath ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setModelError("Could not scan the models directory.");
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const markSaved = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleLanguage = (next: AppLanguage) => {
    updateSettings({ language: next });
    markSaved();
  };

  const handleSelect = async (model: ExpectedModel) => {
    const match = detected.find(
      (entry) => entry.name.toLowerCase() === model.filename.toLowerCase(),
    );
    if (!match) {
      setModelError(`File not found: ${model.filename}. ${PLACEMENT_TEXT}`);
      return;
    }
    const field =
      model.role === "translate" ? "translateModelPath" : "embedModelPath";
    try {
      setModelError(null);
      const response = await fetch("/api/models/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: match.path }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setModelError(data.error || "Could not select model");
        return;
      }
      setConfigured((current) => ({ ...current, [field]: match.path }));
      setRefreshKey((key) => key + 1);
      markSaved();
    } catch (err: unknown) {
      setModelError(err instanceof Error ? err.message : "Network error");
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-6 py-20 bg-transparent min-h-screen relative">
      <div className="flex items-center justify-between mb-16 pb-8 border-b border-white/5">
        <div className="flex items-center gap-4">
          <div className="p-3 border border-accent-gold/20 bg-accent-gold/5">
            <Settings className="w-6 h-6 text-accent-gold" />
          </div>
          <div>
            <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest opacity-40 mb-1">
              Settings
            </p>
            <h1 className="text-4xl font-serif font-bold text-white tracking-tight">
              Configuration
            </h1>
          </div>
        </div>
        {saved && (
          <span
            className="text-xs font-black uppercase tracking-[0.3em] text-accent-gold-bright animate-fade-in bg-accent-gold/10 px-3 py-1 border border-accent-gold/20"
            role="status"
            aria-live="polite"
          >
            Saved
          </span>
        )}
      </div>

      {/* ── Onboarding ── */}
      <section className="mb-12">
        <div className="flex items-center gap-4 mb-8">
          <h2 className="text-zinc-500 text-xs font-bold uppercase tracking-widest opacity-50 shrink-0">
            Onboarding
          </h2>
          <div className="h-px w-full bg-zinc-800/50" />
        </div>
        <div className="glass-panel p-6 border-white/5">
          {onboardingState.completed ? (
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-zinc-400">
                  You completed setup on {onboardingState.completedDate}
                </p>
                <p className="text-xs text-zinc-600 mt-1">
                  Language: {LANGUAGE_LABELS[language]}
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowWizard(true)}
                  className="px-4 py-2 border border-accent-gold/20 text-accent-gold-body text-xs font-bold hover:bg-accent-gold/10 transition-all"
                >
                  View Setup Guide
                </button>
                <button
                  onClick={resetOnboarding}
                  className="px-4 py-2 border border-white/10 text-zinc-400 text-xs font-bold hover:bg-white/5 transition-all"
                >
                  Restart Onboarding
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <p className="text-xs text-zinc-400">
                {onboardingState.step > 0
                  ? `Continue where you left off (Step ${onboardingState.step + 1})`
                  : "Choose your language and place optional local models"}
              </p>
              <button
                onClick={() => setShowWizard(true)}
                className="px-4 py-2 bg-accent-gold text-black font-black uppercase tracking-[0.2em] text-xs hover:bg-accent-gold-bright transition-all"
              >
                {onboardingState.step > 0 ? "Continue" : "Start Setup"}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ── Local models ── */}
      <section className="mb-12">
        <div className="flex items-center gap-4 mb-8">
          <h2 className="text-zinc-500 text-xs font-bold uppercase tracking-widest opacity-50 shrink-0">
            Local Models
          </h2>
          <div className="h-px w-full bg-zinc-800/50" />
        </div>

        <div className="glass-panel p-8 border-white/5 space-y-6">
          <p className="text-xs text-zinc-500 font-medium leading-relaxed max-w-xl">
            Search works with no model installed. Translation and semantic
            search are optional, run on this device, and never download or
            bundle a model for you. {PLACEMENT_TEXT}
          </p>

          <div className="grid gap-4">
            {EXPECTED_MODELS.map((model) => {
              const field =
                model.role === "translate"
                  ? "translateModelPath"
                  : "embedModelPath";
              const match = detected.find(
                (entry) =>
                  entry.name.toLowerCase() === model.filename.toLowerCase(),
              );
              const isConfigured = Boolean(configured[field]);
              return (
                <div
                  key={model.id}
                  className="p-5 border border-white/10 bg-white/[0.02] space-y-3"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-black text-accent-gold-bright uppercase tracking-[0.2em] mb-1">
                        {model.role === "translate"
                          ? "Translation (Hy-MT3)"
                          : "Semantic search (nomic)"}
                      </p>
                      <p className="text-sm font-bold font-mono text-zinc-200 break-all">
                        {model.filename}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-black uppercase tracking-widest ${
                        isConfigured ? "text-emerald-400" : "text-zinc-600"
                      }`}
                    >
                      {isConfigured ? "Ready" : "Not set"}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 font-mono break-all">
                    {model.sizeBytes} bytes ({formatSize(model.sizeBytes)}) · SHA-256{" "}
                    {model.sha256}
                  </p>
                  <button
                    onClick={() => handleSelect(model)}
                    disabled={!match || isConfigured}
                    className="px-4 py-2 border border-accent-gold/20 text-accent-gold-body text-xs font-bold hover:bg-accent-gold/10 disabled:opacity-30 disabled:hover:bg-transparent transition-all"
                  >
                    {isConfigured
                      ? "Selected"
                      : match
                        ? "Select this file"
                        : "File not found"}
                  </button>
                </div>
              );
            })}
          </div>

          {modelError && (
            <p
              role="alert"
              className="p-4 border border-red-900/40 bg-red-950/20 text-xs font-bold text-red-400"
            >
              {modelError}
            </p>
          )}
        </div>
      </section>

      {/* ── Language ── */}
      <section className="mb-12">
        <div className="flex items-center gap-4 mb-8">
          <h2 className="text-zinc-500 text-xs font-bold uppercase tracking-widest opacity-50 shrink-0">
            Interface Language
          </h2>
          <div className="h-px w-full bg-zinc-800/50" />
        </div>
        <div className="glass-panel p-8 border-white/5">
          <div className="flex items-center gap-4 mb-3">
            <Languages className="w-5 h-5 text-accent-gold" />
            <label
              htmlFor="settings-language"
              className="text-xs font-black text-zinc-400 uppercase tracking-widest"
            >
              Language
            </label>
          </div>
          <select
            id="settings-language"
            value={language}
            onChange={(event) => handleLanguage(event.target.value as AppLanguage)}
            className="w-full md:w-1/2 px-4 py-3 border border-white/10 bg-white/5 text-white focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-gold focus:border-accent-gold/40 transition-colors text-sm"
          >
            {(Object.keys(LANGUAGE_LABELS) as AppLanguage[]).map((key) => (
              <option key={key} value={key}>
                {LANGUAGE_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* ── System status ── */}
      <section className="border-t border-white/5 pt-12">
        <div className="flex items-center gap-4 mb-8">
          <Database className="w-5 h-5 text-zinc-600" />
          <h2 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 opacity-50 shrink-0">
            System Status
          </h2>
          <div className="h-px w-full bg-zinc-800/50" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 border border-white/5 bg-white/[0.01]">
            <SystemStatus panel />
          </div>
          <div className="space-y-3">
            <div className="p-5 border border-white/5 bg-white/[0.01]">
              <p className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">
                Search
              </p>
              <p className="text-xs text-zinc-400 font-bold">
                SQLite FTS5 · optional local nomic vectors
              </p>
            </div>
            <div className="p-5 border border-white/5 bg-white/[0.01]">
              <div className="flex items-center gap-2 mb-2">
                <FileText className="w-4 h-4 text-accent-gold" />
                <p className="text-xs font-black text-zinc-400 uppercase tracking-widest">
                  Database
                </p>
              </div>
              <p className="text-xs text-zinc-400 font-bold">
                SQLite (Local // 6,147 Laws // 107,864 Norms)
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
