/**
 * Unified AI provider — tries local LLM (node-llama-cpp) first,
 * falls back to Ollama if no local model is configured.
 *
 * Drop-in replacement for direct ollama.ts calls in API routes.
 */

import { checkLlmHealth, chatWithLlm, embedWithLlm, translateWithLlm } from "./llm";
import {
  checkOllamaHealth,
  chatWithOllama,
  embedWithOllama,
  translateWithOllama as translateWithOllamaOllama,
} from "./ollama";

export type AiBackend = "local" | "ollama" | "none";

export async function getAiBackend(): Promise<AiBackend> {
  const llmHealth = await checkLlmHealth();
  if (llmHealth.healthy) return "local";

  const ollamaHealth = await checkOllamaHealth();
  if (ollamaHealth.healthy) return "ollama";

  return "none";
}

export async function chat(
  messages: { role: "user" | "assistant" | "system"; content: string }[],
  model?: string,
  options?: { onToken?: (token: string) => void },
): Promise<string> {
  const backend = await getAiBackend();

  if (backend === "local") {
    return chatWithLlm(messages, { onToken: options?.onToken });
  }
  if (backend === "ollama") {
    return chatWithOllama(messages, model);
  }
  throw new Error("No AI backend available. Configure a model or start Ollama.");
}

export async function embed(text: string, model?: string): Promise<number[]> {
  const backend = await getAiBackend();

  if (backend === "local") {
    return embedWithLlm(text);
  }
  if (backend === "ollama") {
    return embedWithOllama(text, model);
  }
  throw new Error("No AI backend available.");
}

export async function translate(text: string, targetLang: string, model?: string): Promise<string> {
  const backend = await getAiBackend();

  if (backend === "local") {
    return translateWithLlm(text, targetLang);
  }
  if (backend === "ollama") {
    return translateWithOllamaOllama(text, targetLang, model);
  }
  throw new Error("No AI backend available.");
}

export async function checkHealth(): Promise<{
  healthy: boolean;
  backend: AiBackend;
  models: string[];
  error?: string;
}> {
  const backend = await getAiBackend();

  if (backend === "local") {
    const h = await checkLlmHealth();
    return { healthy: true, backend, models: h.models };
  }
  if (backend === "ollama") {
    const h = await checkOllamaHealth();
    return { healthy: h.healthy, backend, models: h.models, error: h.error };
  }
  return { healthy: false, backend: "none", models: [], error: "No AI backend available" };
}