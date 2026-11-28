"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  FolderOpen,
  Check,
  X,
  HardDrive,
  Loader2,
  AlertCircle,
} from "lucide-react";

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

interface DetectedModel {
  name: string;
  path: string;
  sizeBytes: number;
  sizeGB: number;
  quantization: string;
  family: string;
  isEmbedding: boolean;
}

interface ModelOnboardingProps {
  onComplete: () => void;
  onSkip: () => void;
}

const PLACEMENT_TEXT = "Place the file in your models directory, then select it below.";

export function ModelOnboarding({ onComplete, onSkip }: ModelOnboardingProps) {
  const [step, setStep] = useState<"detect" | "choose" | "done">("detect");
  const [detected, setDetected] = useState<DetectedModel[]>([]);
  const [expected, setExpected] = useState<ExpectedModel[]>([]);
  const [configured, setConfigured] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [customDir, setCustomDir] = useState("");
  const [showDirInput, setShowDirInput] = useState(false);

  async function refresh() {
    const response = await fetch("/api/models/available");
    if (!response.ok) throw new Error("Could not scan models");
    const data = await response.json();
    setDetected(data.detected || []);
    setExpected(data.expectedModels || []);
    setConfigured({
      translateModelPath: data.configured?.translateModelPath ?? null,
      embedModelPath: data.configured?.embedModelPath ?? null,
    });
    setStep("choose");
  }

  useEffect(() => {
    refresh().catch(() => setStep("choose"));
  }, []);

  const handleSelect = async (model: ExpectedModel) => {
    const match = detected.find(
      (entry) => entry.name.toLowerCase() === model.filename.toLowerCase(),
    );
    if (!match) {
      setError(`File not found: ${model.filename}. ${PLACEMENT_TEXT}`);
      return;
    }
    const field = model.role === "translate" ? "translateModelPath" : "embedModelPath";
    try {
      setError(null);
      const response = await fetch("/api/models/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: match.path }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error || "Could not select model");
        return;
      }
      setConfigured((current) => ({ ...current, [field]: match.path }));
      if (model.role === "translate" || configured.embedModelPath || match.isEmbedding) {
        setStep("done");
        setTimeout(onComplete, 1500);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Network error");
    }
  };

  const handleSetCustomDir = async () => {
    if (!customDir.trim()) return;
    try {
      const save = await fetch("/api/models/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelsDir: customDir }),
      });
      if (!save.ok) {
        const data = await save.json().catch(() => ({}));
        setError(data.error || "Could not save models directory");
        return;
      }
      setError(null);
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Network error");
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl mx-4 bg-zinc-950 border border-white/10 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-8 pt-8 pb-4 border-b border-white/5">
          <div>
            <h2 className="text-xl font-serif font-bold text-white">
              Local AI Model Setup
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              Translation and semantic search run locally. No files are downloaded automatically.
            </p>
          </div>
          <button
            onClick={onSkip}
            className="p-2 text-zinc-600 hover:text-white transition-colors"
            aria-label="Skip"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-8 py-6">
          <AnimatePresence mode="wait">
            {step === "detect" && (
              <motion.div
                key="detect"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center justify-center py-12"
              >
                <Loader2 className="w-8 h-8 text-accent-gold animate-spin" />
                <span className="ml-3 text-zinc-400">Scanning for models...</span>
              </motion.div>
            )}

            {step === "choose" && (
              <motion.div
                key="choose"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-6"
              >
                <p className="text-sm text-zinc-300">{PLACEMENT_TEXT}</p>

                <div className="space-y-3">
                  {expected.map((model) => {
                    const field = model.role === "translate" ? "translateModelPath" : "embedModelPath";
                    const selected = !!configured[field];
                    return (
                      <div
                        key={model.id}
                        className="px-4 py-3 border border-white/10 bg-white/[0.02] text-left"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-sm font-bold text-white">{model.name}</p>
                            <p className="text-xs text-zinc-500 break-all">{model.filename}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSelect(model)}
                            disabled={selected}
                            className="shrink-0 px-3 py-1.5 bg-accent-gold text-black text-xs font-bold uppercase tracking-wider hover:bg-accent-gold-bright transition-all disabled:opacity-50"
                          >
                            {selected ? "Selected" : "Select"}
                          </button>
                        </div>
                        <p className="text-xs text-zinc-500 mt-2">
                          {model.sizeBytes.toLocaleString("de-DE")} bytes
                        </p>
                        <p className="text-xs text-zinc-600 break-all mt-1">
                          SHA-256: {model.sha256}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <button
                    onClick={() => setShowDirInput(!showDirInput)}
                    className="flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Use a different directory
                  </button>
                  {showDirInput && (
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={customDir}
                        onChange={(e) => setCustomDir(e.target.value)}
                        placeholder="Path to your models directory"
                        className="flex-1 px-3 py-2 bg-black/40 border border-white/10 text-white text-sm placeholder:text-zinc-700 focus:outline-none focus:border-accent-gold/40"
                      />
                      <button
                        onClick={handleSetCustomDir}
                        className="px-4 py-2 bg-accent-gold text-black text-xs font-bold uppercase tracking-wider hover:bg-accent-gold-bright transition-all"
                      >
                        Scan
                      </button>
                    </div>
                  )}
                </div>

                {detected.length > 0 && (
                  <p className="text-xs text-zinc-500 flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-green-500" />
                    Detected GGUF files: {detected.map((m) => m.name).join(", ")}
                  </p>
                )}

                {error && (
                  <div className="flex items-center gap-2 text-red-400 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {error}
                  </div>
                )}
              </motion.div>
            )}

            {step === "done" && (
              <motion.div
                key="done"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center justify-center py-12"
              >
                <div className="w-16 h-16 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mb-4">
                  <Check className="w-8 h-8 text-green-500" />
                </div>
                <h3 className="text-lg font-serif font-bold text-white mb-2">
                  Model Ready
                </h3>
                <p className="text-sm text-zinc-400">
                  Translation is available on demand in law detail views.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
