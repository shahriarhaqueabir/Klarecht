import { NextRequest, NextResponse } from "next/server";
import { chat, checkHealth } from "@/lib/ai-provider";
import { searchNorms, extractLawKeys } from "@/lib/search";
import { createDb, closeDb } from "@/lib/db";
import { gateApiFeature } from "@/lib/mvp-route";

export async function POST(req: NextRequest) {
  const gated = gateApiFeature(req.nextUrl.pathname);
  if (gated) return gated;

  // Rate limiting
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const { checkRateLimit, getRateLimitHeaders } = await import("@/lib/rate-limiter");
  const rl = checkRateLimit(ip, "chat");
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      { status: 429, headers: getRateLimitHeaders(rl.remaining, rl.resetAt) },
    );
  }

  try {
    const body = await req.json();
    const { messages, mode, stream: wantStream } = body ?? {};

    const safeMessages = Array.isArray(messages) ? messages : [];
    const lastUserMsg =
      [...safeMessages].reverse().find((m: any) => m?.role === "user")
        ?.content || "";

    if (mode === "basic") {
      const db = createDb();
      try {
        const results = searchNorms(db, { query: lastUserMsg, limit: 10 });
        return NextResponse.json({
          mode: "basic",
          lawKeys: extractLawKeys(lastUserMsg),
          results: results.map((r) => ({
            law_key: r.law_key,
            norm_id: r.norm_id,
            title: r.title,
            content: r.content?.substring(0, 500),
          })),
        });
      } finally {
        closeDb(db);
      }
    }

    // Local AI mode
    const health = await checkHealth();
    if (!health.healthy) {
      return NextResponse.json(
        {
          error: "No AI backend available. Configure a model or start Ollama.",
          degraded: true,
          suggestion:
            "Switch to Basic Search mode for law search without AI, or configure a model in Settings.",
        },
        { status: 503 },
      );
    }

    const db = createDb();
    let norms: ReturnType<typeof searchNorms> = [];
    try {
      norms = searchNorms(db, { query: lastUserMsg, limit: 5 });
    } finally {
      closeDb(db);
    }

    const context = norms
      .map((n) => `[${n.law_key} ${n.norm_id}] ${n.title || ""}\n${n.content}`)
      .join("\n\n---\n\n");

    const augmentedMessages = [
      {
        role: "system" as const,
        content: `You are a German legal assistant. Answer questions based on the provided legal text. Always cite the specific law and paragraph. If the provided context doesn't contain relevant information, say so. Respond in the user's language.\n\nRelevant legal text:\n${context}`,
      },
      ...safeMessages,
    ];

    if (wantStream) {
      // Streaming response via ReadableStream
      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        async start(controller) {
          try {
            const fullResponse = await chat(augmentedMessages, undefined, {
              onToken: (token: string) => {
                controller.enqueue(
                  encoder.encode(`data: ${JSON.stringify({ token })}\n\n`),
                );
              },
            });
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ done: true, response: fullResponse })}\n\n`),
            );
            controller.close();
          } catch (e: any) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ error: e?.message || "Unknown error" })}\n\n`),
            );
            controller.close();
          }
        },
      });

      return new Response(readable, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }

    const response = await chat(augmentedMessages);
    return NextResponse.json({ mode: "local", response });
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || "Unknown error" },
      { status: 500 },
    );
  }
}
