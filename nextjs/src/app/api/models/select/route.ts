import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { saveConfig } from "@/lib/model-manager";
import fs from "fs";

const SelectBodySchema = z.object({
  chatModelPath: z.string().optional(),
  embedModelPath: z.string().optional(),
  translateModelPath: z.string().optional(),
  modelsDir: z.string().optional(),
});

function validateGgufPath(label: string, value: string | undefined) {
  if (!value) return null;
  if (!fs.existsSync(value)) {
    return NextResponse.json(
      { error: `${label} model not found: ${value}` },
      { status: 404 },
    );
  }
  if (!value.toLowerCase().endsWith(".gguf")) {
    return NextResponse.json(
      { error: `${label} model must be a .gguf file` },
      { status: 400 },
    );
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SelectBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { chatModelPath, embedModelPath, translateModelPath, modelsDir } =
      parsed.data;

    const invalid = [
      validateGgufPath("Chat", chatModelPath),
      validateGgufPath("Embed", embedModelPath),
      validateGgufPath("Translate", translateModelPath),
    ].find((result) => result !== null);
    if (invalid) return invalid;

    if (modelsDir && !fs.existsSync(modelsDir)) {
      return NextResponse.json(
        { error: `Directory not found: ${modelsDir}` },
        { status: 404 },
      );
    }

    saveConfig({
      ...(chatModelPath ? { chatModelPath } : {}),
      ...(embedModelPath ? { embedModelPath } : {}),
      ...(translateModelPath ? { translateModelPath } : {}),
      ...(modelsDir ? { modelsDir } : {}),
      firstRunComplete: true,
    });

    return NextResponse.json({
      status: "saved",
      config: { chatModelPath, embedModelPath, translateModelPath, modelsDir },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Unknown error" }, { status: 500 });
  }
}
