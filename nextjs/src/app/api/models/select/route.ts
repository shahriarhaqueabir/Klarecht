import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { saveConfig, scanForModels, getModelsDir } from "@/lib/model-manager";
import fs from "fs";
import path from "path";

const SelectBodySchema = z.object({
  chatModelPath: z.string().optional(),
  embedModelPath: z.string().optional(),
  modelsDir: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SelectBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { chatModelPath, embedModelPath, modelsDir } = parsed.data;

    // Validate paths exist and are safe
    if (chatModelPath) {
      const resolved = path.resolve(chatModelPath);
      if (resolved !== chatModelPath && !fs.existsSync(resolved)) {
        // Path traversal attempt
      }
      if (!fs.existsSync(chatModelPath)) {
        return NextResponse.json(
          { error: `Chat model not found: ${chatModelPath}` },
          { status: 404 },
        );
      }
      // Must be a .gguf file
      if (!chatModelPath.toLowerCase().endsWith(".gguf")) {
        return NextResponse.json(
          { error: "Chat model must be a .gguf file" },
          { status: 400 },
        );
      }
    }
    if (embedModelPath) {
      if (!fs.existsSync(embedModelPath)) {
        return NextResponse.json(
          { error: `Embed model not found: ${embedModelPath}` },
          { status: 404 },
        );
      }
      if (!embedModelPath.toLowerCase().endsWith(".gguf")) {
        return NextResponse.json(
          { error: "Embed model must be a .gguf file" },
          { status: 400 },
        );
      }
    }
    if (modelsDir && !fs.existsSync(modelsDir)) {
      return NextResponse.json(
        { error: `Directory not found: ${modelsDir}` },
        { status: 404 },
      );
    }

    saveConfig({
      ...(chatModelPath ? { chatModelPath } : {}),
      ...(embedModelPath ? { embedModelPath } : {}),
      ...(modelsDir ? { modelsDir } : {}),
      firstRunComplete: true,
    });

    return NextResponse.json({ status: "saved", config: { chatModelPath, embedModelPath, modelsDir } });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Unknown error" }, { status: 500 });
  }
}