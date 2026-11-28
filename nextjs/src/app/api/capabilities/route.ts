import { NextResponse } from "next/server";
import { createDb, closeDb } from "@/lib/db";
import { checkOllamaHealth } from "@/lib/ollama";
import { checkLlmHealth } from "@/lib/llm";
import { detectModels } from "@/lib/model-selector";

export type Capability = {
  available: boolean;
  reason?: string;
};

export type Capabilities = {
  database: Capability;
  search: Capability;
  embeddings: Capability;
  chat: Capability;
  translation: Capability;
  guidance: Capability;
  models: {
    available: string[];
    chat: string | null;
    embed: string | null;
    translate: string | null;
  };
  overall: "full" | "degraded" | "offline";
};

export async function GET() {
  const capabilities: Capabilities = {
    database: { available: false },
    search: { available: false },
    embeddings: { available: false },
    chat: { available: false },
    translation: { available: false },
    guidance: { available: false },
    models: { available: [], chat: null, embed: null, translate: null },
    overall: "offline",
  };

  // 1. Database check
  try {
    const db = createDb();
    const laws = db.prepare("SELECT COUNT(*) as c FROM laws").get() as {
      c: number;
    };
    const norms = db.prepare("SELECT COUNT(*) as c FROM norms").get() as {
      c: number;
    };
    const embeddings = db
      .prepare("SELECT COUNT(*) as c FROM norm_embeddings")
      .get() as { c: number };
    closeDb(db);

    if (laws.c > 0) {
      capabilities.database = { available: true };
      capabilities.search = { available: true };
    } else {
      capabilities.database = {
        available: false,
        reason: "No laws imported",
      };
    }

    if (embeddings.c > 0) {
      capabilities.embeddings = { available: true };
    } else {
      capabilities.embeddings = {
        available: false,
        reason: "No embeddings yet — run ingest_embeddings.py",
      };
    }
  } catch (e: any) {
    capabilities.database = { available: false, reason: e?.message };
    capabilities.search = { available: false, reason: e?.message };
  }

  // 2. Local LLM check (node-llama-cpp)
  const llmHealth = await checkLlmHealth();
  const hasLocalLlm = llmHealth.healthy;

  // 3. Ollama check (fallback)
  const health = await checkOllamaHealth();

  if (hasLocalLlm) {
    // Local LLM (node-llama-cpp) takes priority
    capabilities.models.available = llmHealth.models;
    capabilities.models.chat = llmHealth.models[0] || null;
    capabilities.models.embed = llmHealth.models[1] || null;
    capabilities.models.translate = llmHealth.models[0] || null;

    capabilities.chat = { available: true };
    capabilities.translation = { available: true };
    capabilities.guidance = { available: true };
  } else if (health.healthy) {
    capabilities.models.available = health.models;

    // Detect best models per role
    const detected = await detectModels();
    capabilities.models.chat = detected.chat || null;
    capabilities.models.embed = detected.embed || null;
    capabilities.models.translate = detected.translate || null;

    // Chat available if a chat model is detected
    if (detected.chat) {
      capabilities.chat = { available: true };
    } else {
      capabilities.chat = {
        available: false,
        reason: "No chat model found in Ollama",
      };
    }

    // Translation available if a translate model is detected
    if (detected.translate) {
      capabilities.translation = { available: true };
    } else {
      capabilities.translation = {
        available: false,
        reason: "No translation model found in Ollama",
      };
    }

    // Guidance requires chat model
    if (detected.chat) {
      capabilities.guidance = { available: true };
    } else {
      capabilities.guidance = {
        available: false,
        reason: "Requires a chat model",
      };
    }
  } else {
    capabilities.chat = {
      available: false,
      reason: "No local LLM or Ollama available",
    };
    capabilities.translation = {
      available: false,
      reason: "No local LLM or Ollama available",
    };
    capabilities.guidance = {
      available: false,
      reason: "No local LLM or Ollama available",
    };
  }

  // 3. Overall status
  if (!capabilities.database.available) {
    capabilities.overall = "offline";
  } else if (
    capabilities.chat.available &&
    capabilities.search.available
  ) {
    capabilities.overall = "full";
  } else {
    capabilities.overall = "degraded";
  }

  return NextResponse.json(capabilities);
}