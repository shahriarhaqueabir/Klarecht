"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Download,
  FolderOpen,
  Check,
  X,
  HardDrive,
  Cpu,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface DetectedModel {
  name: string;
  path: string;
  sizeGB: number;
  family: string;
  quantization: string;
  isEmbedding: boolean;
}

interface CatalogModel {
  id: string;
  name: string;
  description: string;
  sizeGB: number;
  family: string;
  quantization: string;
  recommended: boolean;
  minVRAM: number;
}

interface ModelOnboardingProps {
  onComplete: () => void;
  onSkip: () => void;
}

export function ModelOnboarding({ onComplete, onSkip }: ModelOnboardingProps) {
  const [step, setStep] = useState<"detect" | "choose" | "download" | "done">(
    "detect",
  );
  const [detected, setDetected] = useState<DetectedModel[]>([]);
  const [catalog, setCatalog] = useState<CatalogModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [customDir, setCustomDir] = useState("");
  const [showDirInput, setShowDirInput] = useState(false);

  // Fetch available models on mount
  useEffect(() => {
    fetch("/api/models/available")
      .then((r) => r.json())
      .then((data) => {
        setDetected(data.detected || []);
        setCatalog(data.catalog || []);
        if (data.hasChatModel) {
          setStep("done");
        } else {
          setStep("choose");
        }
      })
      .catch(() => {
        setStep("choose");
      });
  }, []);

  const chatModels = detected.filter((m) => !m.isEmbedding);
  const embedModels = detected.filter((m) => m.isEmbedding);

  const handleSelectDetected = async (model: DetectedModel) => {
    try {
      const res = await fetch("/api/models/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatModelPath: model.path }),
      });
      if (res.ok) {
        // Also select embed model if available
        const embed = embedModels[0];
        if (embed) {
          await fetch("/api/models/select", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ embedModelPath: embed.path }),
          });
        }
        setStep("done");
        setTimeout(onComplete, 1500);
      } else {
        const data = await res.json();
        setError(data.error || "Failed to select model");
      }
    } catch (e: any) {
      setError(e?.message || "Network error");
    }
  };

  const handleSetCustomDir = async () => {
    if (!customDir.trim()) return;
    try {
      const res = await fetch("/api/models/available?dir=" + encodeURIComponent(customDir));
      // Just save the dir — detection happens server-side
      await fetch("/api/models/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelsDir: customDir }),
      });
      // Re-fetch
      const r = await fetch("/api/models/available");
      const data = await r.json();
      setDetected(data.detected || []);
      if (data.hasChatModel) {
        setStep("done");
        setTimeout(onComplete, 1500);
      }
    } catch (e: any) {
      setError(e?.message || "Failed to scan directory");
    }
  };

  const handleDownload = async (modelId: string) => {
    setSelectedModel(modelId);
    setDownloading(true);
    setError(null);
    setDownloadProgress(0);

    try {
      const res = await fetch("/api/models/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Download failed");
        setDownloading(false);
        return;
      }

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("text/event-stream")) {
        const reader = res.body?.getReader();
        if (!reader) throw new Error("No response body");
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value, { stream: true });
          for (const line of text.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith("data: ")) continue;
            try {
              const parsed = JSON.parse(trimmed.slice(6));
              if (parsed.progress !== undefined) {
                setDownloadProgress(parsed.progress);
              }
              if (parsed.done) {
                setDownloadProgress(100);
                setStep("done");
                setTimeout(onComplete, 1500);
              }
              if (parsed.error) {
                setError(parsed.error);
                setDownloading(false);
              }
            } catch {
              // Skip malformed lines
            }
          }
        }
      } else {
        const data = await res.json();
        setDownloadProgress(100);
        setStep("done");
        setTimeout(onComplete, 1500);
      }
    } catch (e: any) {
      setError(e?.message || "Network error");
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl mx-4 bg-zinc-950 border border-white/10 shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-8 pt-8 pb-4 border-b border-white/5">
          <div>
            <h2 className="text-xl font-serif font-bold text-white">
              AI Model Setup
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              Choose how to provide an AI model for chat, translation, and guidance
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
            {/* Step: Detecting */}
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

            {/* Step: Choose */}
            {step === "choose" && (
              <motion.div
                key="choose"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-6"
              >
                {/* Detected models */}
                {chatModels.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-zinc-300 mb-3 flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-green-500" />
                      Models Found on Your System
                    </h3>
                    <div className="space-y-2">
                      {chatModels.map((m) => (
                        <button
                          key={m.path}
                          onClick={() => handleSelectDetected(m)}
                          className="w-full flex items-center justify-between px-4 py-3 border border-white/10 bg-white/[0.02] hover:border-accent-gold/30 hover:bg-accent-gold/5 transition-all text-left"
                        >
                          <div>
                            <p className="text-sm font-bold text-white">
                              {m.name}
                            </p>
                            <p className="text-xs text-zinc-500">
                              {m.family} · {m.quantization} · {m.sizeGB} GB
                            </p>
                          </div>
                          <Check className="w-4 h-4 text-zinc-600" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Embedding models */}
                {embedModels.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold text-zinc-500 mb-2">
                      Embedding models found: {embedModels.map((m) => m.name).join(", ")}
                    </h3>
                  </div>
                )}

                {/* Custom directory */}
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
                        placeholder="C:\path\to\models"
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

                {/* Download options */}
                <div>
                  <h3 className="text-sm font-bold text-zinc-300 mb-3 flex items-center gap-2">
                    <Download className="w-4 h-4 text-accent-gold" />
                    Download a Model
                  </h3>
                  <div className="space-y-2">
                    {catalog.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => handleDownload(m.id)}
                          disabled={downloading}
                          className={`w-full flex items-center justify-between px-4 py-3 border transition-all text-left ${
                            m.recommended
                              ? "border-accent-gold/30 bg-accent-gold/5"
                              : "border-white/10 bg-white/[0.02]"
                          } hover:border-accent-gold/50 disabled:opacity-50`}
                        >
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-bold text-white">
                                {m.name}
                              </p>
                              {m.recommended && (
                                <span className="text-[10px] font-black uppercase tracking-wider text-accent-gold bg-accent-gold/10 px-2 py-0.5">
                                  Recommended
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-500 mt-0.5">
                              {m.description}
                            </p>
                            <p className="text-xs text-zinc-600 mt-1">
                              {m.sizeGB} GB · {m.quantization} · Min {m.minVRAM}GB
                              VRAM
                            </p>
                          </div>
                          {downloading && selectedModel === m.id ? (
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 bg-white/10 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-accent-gold transition-all duration-300"
                                  style={{ width: `${downloadProgress}%` }}
                                />
                              </div>
                              <span className="text-[10px] text-zinc-400">
                                {downloadProgress}%
                              </span>
                            </div>
                          ) : (
                            <Download className="w-4 h-4 text-zinc-600" />
                          )}
                        </button>
                      ))}
                  </div>
                </div>

                {error && (
                  <div className="flex items-center gap-2 text-red-400 text-sm">
                    <AlertCircle className="w-4 h-4" />
                    {error}
                  </div>
                )}
              </motion.div>
            )}

            {/* Step: Done */}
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
                  AI features are now available. Enjoy!
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}