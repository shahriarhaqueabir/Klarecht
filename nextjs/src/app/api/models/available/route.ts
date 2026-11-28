import { NextResponse } from "next/server";
import {
  COMMON_MODEL_DIRS,
  EXPECTED_MODELS,
  MODEL_CATALOG,
  loadConfig,
  scanForModels,
} from "@/lib/model-manager";

export async function GET() {
  const config = loadConfig();

  return NextResponse.json({
    models: MODEL_CATALOG,
    expectedModels: EXPECTED_MODELS,
    detected: scanForModels([config.modelsDir, ...COMMON_MODEL_DIRS]),
    configured: {
      translateModelPath: config.translateModelPath,
      embedModelPath: config.embedModelPath,
    },
    downloadEnabled: false,
  });
}
