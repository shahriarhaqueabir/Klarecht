import fs from "fs";
import path from "path";
import os from "os";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface DetectedModel {
  name: string;
  path: string;
  sizeBytes: number;
  sizeGB: number;
  quantization: string;
  family: string;
  isEmbedding: boolean;
}

export interface DownloadableModel {
  id: string;
  name: string;
  description: string;
  url: string;
  filename: string;
  sizeGB: number;
  family: string;
  quantization: string;
  recommended: boolean;
  minVRAM: number; // GB
}

// ── Downloadable model catalog ─────────────────────────────────────────────────

export const MODEL_CATALOG: DownloadableModel[] = [
  {
    id: "gemma-4-e2b",
    name: "Gemma 4 E2B",
    description:
      "Google's smallest model. Fast, runs on almost any hardware. Good for basic chat and translation.",
    url: "https://huggingface.co/bartowski/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_0.gguf",
    filename: "gemma-4-E2B_q4_0-it.gguf",
    sizeGB: 3.1,
    family: "gemma",
    quantization: "Q4_0",
    recommended: true,
    minVRAM: 2.5,
  },
  {
    id: "qwen-3.8b-9b",
    name: "Qwen 3.8B (9B params)",
    description:
      "Alibaba's model. Excellent German language support. Best for legal text and translation.",
    url: "https://huggingface.co/bartowski/Qwen3.8-9B-GGUF/resolve/main/Qwen3.8-9B-Q4_K_M.gguf",
    filename: "Qwen3.8-9B-Q4_K_M.gguf",
    sizeGB: 5.4,
    family: "qwen",
    quantization: "Q4_K_M",
    recommended: false,
    minVRAM: 5.5,
  },
  {
    id: "qwythos-9b",
    name: "Qwythos 9B (Claude distillation)",
    description:
      "Claude-style model. Excellent at structured output (guidance paths, legal analysis).",
    url: "https://huggingface.co/bartowski/Qwythos-9B-Claude-Mythos-5-1M-GGUF/resolve/main/Qwythos-9B-Claude-Mythos-5-1M-Q4_K_M.gguf",
    filename: "Qwythos-9B-Claude-Mythos-5-1M-Q4_K_M.gguf",
    sizeGB: 5.2,
    family: "qwen",
    quantization: "Q4_K_M",
    recommended: false,
    minVRAM: 5.5,
  },
  {
    id: "nomic-embed",
    name: "Nomic Embed Text v1.5",
    description:
      "Purpose-built embedding model. Tiny (140MB). Enables semantic/vector search.",
    url: "https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF/resolve/main/nomic-embed-text-v1.5.Q4_K_M.gguf",
    filename: "nomic-embed-text-v1.5.Q4_K_M.gguf",
    sizeGB: 0.14,
    family: "nomic",
    quantization: "Q4_K_M",
    recommended: true,
    minVRAM: 0.5,
  },
];

// ── Model detection ───────────────────────────────────────────────────────────

const COMMON_MODEL_DIRS = [
  path.join(os.homedir(), ".cache", "huggingface", "hub"),
  path.join(os.homedir(), "models"),
  path.join(os.homedir(), "Downloads"),
  "E:\\Projects\\ai\\models",
  path.join(process.cwd(), "..", "models"),
  path.join(process.cwd(), "models"),
];

const GGUF_EXTENSIONS = [".gguf"];

function isEmbeddingModel(filename: string): boolean {
  const lower = filename.toLowerCase();
  return (
    lower.includes("embed") ||
    lower.includes("nomic") ||
    lower.includes("minilm") ||
    lower.includes("mxbai")
  );
}

function detectFamily(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.includes("gemma")) return "gemma";
  if (lower.includes("qwen") || lower.includes("qwythos")) return "qwen";
  if (lower.includes("llama")) return "llama";
  if (lower.includes("phi")) return "phi";
  if (lower.includes("nomic") || lower.includes("embed")) return "embedding";
  return "unknown";
}

function detectQuantization(filename: string): string {
  const match = filename.match(/Q\d+[_K]*[A-Z]*/i);
  return match ? match[0].toUpperCase() : "unknown";
}

// Directories that should never be scanned for security reasons
const BLOCKED_SCAN_DIRS = [
  "C:\\Windows",
  "C:\\Program Files",
  "C:\\Program Files (x86)",
  "/etc",
  "/usr",
  "/bin",
  "/sbin",
  "/root",
];

export function isSafeScanDir(dir: string): boolean {
  const normalized = path.resolve(dir).toLowerCase();
  return !BLOCKED_SCAN_DIRS.some((blocked) =>
    normalized.startsWith(blocked.toLowerCase()),
  );
}

export function scanForModels(dirs?: string[]): DetectedModel[] {
  const searchDirs = dirs || COMMON_MODEL_DIRS;
  const found: DetectedModel[] = [];
  const seen = new Set<string>();

  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    if (!isSafeScanDir(dir)) continue;

    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          // Recurse one level
          try {
            const subEntries = fs.readdirSync(fullPath, { withFileTypes: true });
            for (const sub of subEntries) {
              if (sub.isFile() && GGUF_EXTENSIONS.some((ext) => sub.name.endsWith(ext))) {
                const filePath = path.join(fullPath, sub.name);
                if (seen.has(filePath)) continue;
                seen.add(filePath);
                const stat = fs.statSync(filePath);
                found.push({
                  name: sub.name,
                  path: filePath,
                  sizeBytes: stat.size,
                  sizeGB: Math.round((stat.size / 1e9) * 100) / 100,
                  quantization: detectQuantization(sub.name),
                  family: detectFamily(sub.name),
                  isEmbedding: isEmbeddingModel(sub.name),
                });
              }
            }
          } catch {
            // Permission error — skip
          }
        } else if (entry.isFile() && GGUF_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) {
          if (seen.has(fullPath)) continue;
          seen.add(fullPath);
          const stat = fs.statSync(fullPath);
          found.push({
            name: entry.name,
            path: fullPath,
            sizeBytes: stat.size,
            sizeGB: Math.round((stat.size / 1e9) * 100) / 100,
            quantization: detectQuantization(entry.name),
            family: detectFamily(entry.name),
            isEmbedding: isEmbeddingModel(entry.name),
          });
        }
      }
    } catch {
      // Permission error — skip
    }
  }

  return found;
}

// ── Model selection helpers ───────────────────────────────────────────────────

export function findBestChatModel(models: DetectedModel[]): DetectedModel | null {
  const chatModels = models.filter((m) => !m.isEmbedding);
  if (chatModels.length === 0) return null;

  // Prefer Q4_K_M or Q4_0, then by size (larger = better quality)
  const sorted = [...chatModels].sort((a, b) => {
    const quantScore = (m: DetectedModel) => {
      if (m.quantization.includes("Q5") || m.quantization.includes("Q6"))
        return 3;
      if (m.quantization.includes("Q4")) return 2;
      return 1;
    };
    const qDiff = quantScore(b) - quantScore(a);
    if (qDiff !== 0) return qDiff;
    return b.sizeBytes - a.sizeBytes; // Larger = better quality
  });

  return sorted[0];
}

export function findBestEmbedModel(models: DetectedModel[]): DetectedModel | null {
  const embedModels = models.filter((m) => m.isEmbedding);
  if (embedModels.length === 0) return null;
  return embedModels.sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
}

// ── Download helper ───────────────────────────────────────────────────────────

export function getModelsDir(): string {
  const dir = path.join(os.homedir(), ".klarecht", "models");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getModelPath(filename: string): string {
  return path.join(getModelsDir(), filename);
}

export function isModelDownloaded(filename: string): boolean {
  const filePath = getModelPath(filename);
  return fs.existsSync(filePath);
}

// ── Config persistence ────────────────────────────────────────────────────────

const CONFIG_PATH = path.join(os.homedir(), ".klarecht", "config.json");

export interface KlarechtConfig {
  chatModelPath: string | null;
  embedModelPath: string | null;
  modelsDir: string;
  firstRunComplete: boolean;
}

export function loadConfig(): KlarechtConfig {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const data = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
      return { ...defaultConfig(), ...data };
    }
  } catch {
    // Corrupt config — reset
  }
  return defaultConfig();
}

export function saveConfig(config: Partial<KlarechtConfig>): void {
  const current = loadConfig();
  const merged = { ...current, ...config };
  const dir = path.dirname(CONFIG_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2));
}

function defaultConfig(): KlarechtConfig {
  return {
    chatModelPath: null,
    embedModelPath: null,
    modelsDir: getModelsDir(),
    firstRunComplete: false,
  };
}