/**
 * Local LLM service using node-llama-cpp.
 *
 * Drop-in replacement for ollama.ts — same function signatures,
 * so API routes can switch between Ollama and local LLM transparently.
 *
 * Usage:
 *   const health = await checkLlmHealth();
 *   if (health.healthy) {
 *     const response = await chatWithLlm(messages);
 *   }
 */

// Dynamic import to avoid Next.js bundling native platform-specific modules
let _nodeLlamaCpp: any = null;
async function getNodeLlamaCpp(): Promise<any> {
  if (!_nodeLlamaCpp) {
    _nodeLlamaCpp = await import("node-llama-cpp");
  }
  return _nodeLlamaCpp;
}

import { loadConfig } from "./model-manager";
import fs from "fs";

// ── State ──────────────────────────────────────────────────────────────────────

let llamaInstance: any = null;
let chatModel: any = null;
let chatContext: any = null;
let chatSession: any = null;
let embedModel: any = null;
let embedContext: any = null;
let translateModel: any = null;
let translateContext: any = null;
let translateSequence: unknown = null;
let translateSession: any = null;

let modelLoadPromise: Promise<void> | null = null;
let lastUsed = Date.now();
// Base idle timeout — adjusted by VRAM availability
const BASE_IDLE_UNLOAD_MS = 5 * 60 * 1000; // 5 minutes
const LOW_VRAM_IDLE_UNLOAD_MS = 2 * 60 * 1000; // 2 minutes (low VRAM)
const HIGH_VRAM_IDLE_UNLOAD_MS = 10 * 60 * 1000; // 10 minutes (plenty of VRAM)

let currentIdleTimeout = BASE_IDLE_UNLOAD_MS;

async function getIdleTimeout(): Promise<number> {
  try {
    if (llamaInstance) {
      const vramState = await llamaInstance.getVramState();
      const totalVram = vramState.total || 0;
      const usedVram = vramState.used || 0;
      const freeVram = vramState.free || (totalVram - usedVram);
      const freeVramGB = freeVram / 1e9;

      if (freeVramGB < 2) {
        // Low VRAM — unload quickly to free resources
        return LOW_VRAM_IDLE_UNLOAD_MS;
      } else if (freeVramGB > 6) {
        // Plenty of VRAM — keep loaded longer
        return HIGH_VRAM_IDLE_UNLOAD_MS;
      }
    }
  } catch {
    // VRAM detection failed — use base timeout
  }
  return BASE_IDLE_UNLOAD_MS;
}

// ── Types (compatible with ollama.ts) ─────────────────────────────────────────

export interface LlmMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface LlmHealth {
  healthy: boolean;
  models: string[];
  error?: string;
}

// ── Lifecycle ──────────────────────────────────────────────────────────────────

async function ensureLlama(): Promise<any> {
  if (llamaInstance) return llamaInstance;
  const mod = await getNodeLlamaCpp();
  llamaInstance = await mod.getLlama();
  return llamaInstance;
}

async function loadChatModel(): Promise<any> {
  if (chatModel) return chatModel;

  const config = loadConfig();
  if (!config.chatModelPath || !fs.existsSync(config.chatModelPath)) {
    throw new Error("No chat model configured. Run model onboarding first.");
  }

  const llama = await ensureLlama();
  chatModel = await llama.loadModel({ modelPath: config.chatModelPath });
  chatContext = await chatModel.createContext({ contextSize: 2048 });
  const mod = await getNodeLlamaCpp();
  chatSession = new mod.LlamaChatSession({ contextSequence: chatContext.getSequence() });

  return chatModel;
}

async function loadEmbedModel(): Promise<any> {
  if (embedModel) return embedModel;

  const config = loadConfig();
  if (!config.embedModelPath || !fs.existsSync(config.embedModelPath)) {
    throw new Error("No embedding model configured.");
  }

  const llama = await ensureLlama();
  embedModel = await llama.loadModel({ modelPath: config.embedModelPath });
  embedContext = await embedModel.createEmbeddingContext();

  return embedModel;
}

async function unloadIfIdle(): Promise<void> {
  const timeout = await getIdleTimeout();
  if (Date.now() - lastUsed < timeout) return;

  if (chatSession) {
    chatSession = null;
  }
  if (chatContext) {
    await chatContext.dispose();
    chatContext = null;
  }
  if (chatModel) {
    await chatModel.dispose();
    chatModel = null;
  }
  if (translateSession) translateSession = null;
  translateSequence = null;
  if (translateContext) {
    await translateContext.dispose();
    translateContext = null;
  }
  if (translateModel) {
    await translateModel.dispose();
    translateModel = null;
  }
  if (embedContext) {
    await embedContext.dispose();
    embedContext = null;
  }
  if (embedModel) {
    await embedModel.dispose();
    embedModel = null;
  }
}

// ── Public API ─────────────────────────────────────────────────────────────────

export async function checkLlmHealth(): Promise<LlmHealth> {
  const config = loadConfig();

  if (!config.translateModelPath || !fs.existsSync(config.translateModelPath)) {
    return {
      healthy: false,
      models: [],
      error: "No translation model configured",
    };
  }

  const models: string[] = [
    config.translateModelPath.split(/[\\/]/).pop() || "translate",
  ];
  if (config.embedModelPath && fs.existsSync(config.embedModelPath)) {
    models.push(config.embedModelPath.split(/[\\/]/).pop() || "embed");
  }

  return { healthy: true, models };
}

export async function chatWithLlm(
  messages: LlmMessage[],
  options?: {
    temperature?: number;
    maxTokens?: number;
    onToken?: (token: string) => void;
  },
): Promise<string> {
  lastUsed = Date.now();

  await loadChatModel();
  if (!chatSession) throw new Error("Chat session not initialized");

  // Build prompt from messages
  const systemMsg = messages.find((m) => m.role === "system")?.content || "";
  const userMsgs = messages.filter((m) => m.role !== "system");

  // Reset session for new conversation
  const mod = await getNodeLlamaCpp();
  chatSession = new mod.LlamaChatSession({
    contextSequence: chatContext!.getSequence(),
  });

  let response = "";
  if (systemMsg) {
    // Set system prompt via a priming message
    await chatSession.prompt(systemMsg, {
      onToken: () => {},
      maxTokens: 1,
    });
  }

  for (const msg of userMsgs) {
    if (msg.role === "user") {
      response = await chatSession.prompt(msg.content, {
        temperature: options?.temperature ?? 0.3,
        maxTokens: options?.maxTokens ?? 512,
        onToken: (chunk: any) => {
          const token = typeof chunk === "string" ? chunk : chunk?.token || "";
          if (token && options?.onToken) {
            options.onToken(token);
          }
        },
      });
    }
  }

  // Schedule idle unload with VRAM-aware timeout
  getIdleTimeout().then((timeout) => {
    setTimeout(() => unloadIfIdle().catch(() => {}), timeout);
  });

  return response;
}

export async function embedWithLlm(text: string): Promise<number[]> {
  lastUsed = Date.now();

  await loadEmbedModel();
  if (!embedContext) throw new Error("Embed context not loaded");

  const embedding = await embedContext.getEmbeddingFor(text);

  // Schedule idle unload with VRAM-aware timeout
  getIdleTimeout().then((timeout) => {
    setTimeout(() => unloadIfIdle().catch(() => {}), timeout);
  });

  return Array.from(embedding.vector);
}

export async function translateWithLlm(
  text: string,
  targetLang: string,
): Promise<string> {
  return translateWithLocalModel(text, targetLang);
}

export function buildTranslationPrompt(
  text: string,
  targetLanguage: string,
): string {
  return [
    `You are a literal legal translator. Translate the German legal text below into ${targetLanguage}.`,
    "Do not summarize. Do not paraphrase. Do not omit any sentence, number, or legal reference.",
    "Preserve legal terms such as §, Absatz, Satz, BGB, and paragraph numbering verbatim.",
    "Output only the translation, with no preamble or commentary.",
    "",
    "German legal text:",
    text,
  ].join("\n");
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operation: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${operation} timed out after ${timeoutMs}ms`)),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function loadTranslateModel(): Promise<void> {
  if (translateModel) return;
  const config = loadConfig();
  if (!config.translateModelPath || !fs.existsSync(config.translateModelPath)) {
    throw new Error(
      "No translation model configured. Place the Hy-MT3 GGUF to enable translation.",
    );
  }
  const llama = await ensureLlama();
  translateModel = await llama.loadModel({ modelPath: config.translateModelPath });
  translateContext = await translateModel.createContext({ contextSize: 2048 });
  // A context has one allocatable sequence; reuse it for every translation.
  translateSequence = translateContext.getSequence();
  const mod = await getNodeLlamaCpp();
  translateSession = new mod.LlamaChatSession({
    contextSequence: translateSequence,
  });
}

/**
 * Translate using the dedicated Hy-MT3 slot. Never falls back to chat or Ollama.
 */
export async function translateWithLocalModel(
  text: string,
  targetLanguage: string,
  timeoutMs = 90_000,
): Promise<string> {
  lastUsed = Date.now();
  await loadTranslateModel();
  if (!translateContext) throw new Error("Translation context not initialized");

  if (!translateSequence) throw new Error("Translation sequence not initialized");

  // A fresh chat session reuses the single context sequence sequentially, so
  // prior legal text cannot leak into the next translation.
  const mod = await getNodeLlamaCpp();
  translateSession = new mod.LlamaChatSession({
    contextSequence: translateSequence,
  });

  const prompt = buildTranslationPrompt(text, targetLanguage);
  const result = await withTimeout(
    translateSession.prompt(prompt, { temperature: 0, maxTokens: 2048 }),
    timeoutMs,
    "translation",
  );

  return typeof result === "string" ? result.trim() : String(result ?? "").trim();
}

// ── Cleanup ────────────────────────────────────────────────────────────────────

export async function disposeLlm(): Promise<void> {
  if (chatSession) chatSession = null;
  if (chatContext) {
    await chatContext.dispose();
    chatContext = null;
  }
  if (chatModel) {
    await chatModel.dispose();
    chatModel = null;
  }
  if (translateSession) translateSession = null;
  translateSequence = null;
  if (translateContext) {
    await translateContext.dispose();
    translateContext = null;
  }
  if (translateModel) {
    await translateModel.dispose();
    translateModel = null;
  }
  if (embedContext) {
    await embedContext.dispose();
    embedContext = null;
  }
  if (embedModel) {
    await embedModel.dispose();
    embedModel = null;
  }
  if (llamaInstance) {
    await llamaInstance.dispose();
    llamaInstance = null;
  }
}