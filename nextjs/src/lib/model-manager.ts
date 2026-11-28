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

export type ModelRole = "translate" | "embed";

export interface ExpectedModel {
  id: string;
  role: ModelRole;
  name: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  sourceUrl: string;
  license: string;
}

/**
 * The only two models the MVP understands. Placement is manual and guided;
 * the app never downloads or bundles either file.
 */
export const EXPECTED_MODELS: ExpectedModel[] = [
  {
    id: "hy-mt3",
    role: "translate",
    name: "Hy-MT3 1.8B Q4_K_M",
    filename: "Hy-MT3-1.8B-Q4_K_M.gguf",
    sizeBytes: 1348432160,
    sha256: "bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942",
    sourceUrl: "https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF",
    license: "apache-2.0",
  },
  {
    id: "nomic-embed",
    role: "embed",
    name: "Nomic Embed Text v1.5 Q4_K_M",
    filename: "nomic-embed-text-v1.5.Q4_K_M.gguf",
    sizeBytes: 84106624,
    sha256: "d4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac",
    sourceUrl: "https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF",
    license: "apache-2.0",
  },
];

export function findExpectedModel(filename: string): ExpectedModel | null {
  const lower = filename.toLowerCase();
  return (
    EXPECTED_MODELS.find((model) => model.filename.toLowerCase() === lower) ?? null
  );
}

export function validateModelFile(
  model: ExpectedModel,
  sizeBytes: number,
  sha256: string,
): { ok: true } | { ok: false; reason: "size" | "sha256" } {
  if (sizeBytes !== model.sizeBytes) return { ok: false, reason: "size" };
  if (sha256.toLowerCase() !== model.sha256.toLowerCase()) {
    return { ok: false, reason: "sha256" };
  }
  return { ok: true };
}

export const MODEL_CATALOG: DownloadableModel[] = EXPECTED_MODELS.map((model) => ({
  id: model.id,
  name: model.name,
  description:
    model.role === "translate"
      ? "Local translation model. Place the GGUF manually to enable on-demand translation."
      : "Local embedding model. Place the GGUF manually to enable semantic search.",
  url: model.sourceUrl,
  filename: model.filename,
  sizeGB: Math.round((model.sizeBytes / 1e9) * 100) / 100,
  family: model.role,
  quantization: "Q4_K_M",
  recommended: true,
  minVRAM: 0.5,
}));

// ── Model detection ───────────────────────────────────────────────────────────

export const COMMON_MODEL_DIRS = [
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
  translateModelPath: string | null;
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
    translateModelPath: null,
    modelsDir: getModelsDir(),
    firstRunComplete: false,
  };
}