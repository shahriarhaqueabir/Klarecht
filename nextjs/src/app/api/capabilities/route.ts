import fs from "fs";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/model-manager";
import { gateApiFeature } from "@/lib/mvp-route";

export async function GET(req?: NextRequest) {
  const gated = gateApiFeature(req?.nextUrl?.pathname ?? "");
  if (gated) return gated;

  const config = loadConfig();
  return NextResponse.json({
    search: { available: true, mode: "fts" },
    translation: {
      available: Boolean(
        config.translateModelPath && fs.existsSync(config.translateModelPath),
      ),
      mode: "node-llama-cpp",
    },
    semantic: {
      available: Boolean(
        config.embedModelPath && fs.existsSync(config.embedModelPath),
      ),
    },
  });
}
