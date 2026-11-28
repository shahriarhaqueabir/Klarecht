import { NextResponse } from "next/server";
import {
  scanForModels,
  findBestChatModel,
  findBestEmbedModel,
  loadConfig,
  MODEL_CATALOG,
} from "@/lib/model-manager";

export async function GET() {
  const config = loadConfig();
  const detected = scanForModels();

  // Also scan the configured models dir
  if (config.modelsDir && !detected.some((m) => m.path.startsWith(config.modelsDir))) {
    const extra = scanForModels([config.modelsDir]);
    detected.push(...extra);
  }

  const chatModel = findBestChatModel(detected);
  const embedModel = findBestEmbedModel(detected);

  return NextResponse.json({
    detected: detected.map((m) => ({
      name: m.name,
      path: m.path,
      sizeGB: m.sizeGB,
      family: m.family,
      quantization: m.quantization,
      isEmbedding: m.isEmbedding,
    })),
    recommended: {
      chat: chatModel
        ? { name: chatModel.name, path: chatModel.path, sizeGB: chatModel.sizeGB }
        : null,
      embed: embedModel
        ? { name: embedModel.name, path: embedModel.path, sizeGB: embedModel.sizeGB }
        : null,
    },
    catalog: MODEL_CATALOG,
    config,
    hasChatModel: chatModel !== null,
    hasEmbedModel: embedModel !== null,
  });
}