import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { embed } from "@/lib/ai-provider";

const EmbedBodySchema = z.object({
  text: z.string().min(1).max(10000),
  model: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = EmbedBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { text, model } = parsed.data;

    try {
      const embedding = await embed(text, model);
      return NextResponse.json({
        embedding,
        dimensions: embedding.length,
        available: true,
      });
    } catch (e: any) {
      return NextResponse.json(
        {
          embedding: [],
          dimensions: 0,
          available: false,
          error: e?.message || "Embedding failed",
        },
        { status: 503 },
      );
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}