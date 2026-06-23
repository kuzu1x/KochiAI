import { NextResponse } from "next/server";
import { generateKochiReply } from "@/app/lib/kochiMock";

type ChatPayload = {
  message?: unknown;
};

type EngineResponse = {
  reply: string;
  source: "llm" | "local_fallback";
  match_id: string | null;
};

export async function POST(request: Request) {
  const payload = (await request.json()) as ChatPayload;

  if (typeof payload.message !== "string" || payload.message.trim().length === 0) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  const engineReply = await askEngine(payload.message);
  if (engineReply) {
    return NextResponse.json({
      reply: engineReply.reply,
      source: engineReply.source,
      matchId: engineReply.match_id,
    });
  }

  return NextResponse.json({
    reply: generateKochiReply(payload.message),
    source: "web_mock",
    matchId: null,
  });
}

async function askEngine(message: string): Promise<EngineResponse | null> {
  const engineUrl = process.env.KOCHI_ENGINE_URL ?? "http://127.0.0.1:8000";

  try {
    const response = await fetch(`${engineUrl}/coach`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message,
        use_demo_digest: true,
      }),
    });

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as EngineResponse;
  } catch {
    return null;
  }
}
