import { NextResponse } from "next/server";

type ChatPayload = {
  message?: unknown;
  history?: unknown;
  matchId?: unknown;
  conversationId?: unknown;
  tier?: unknown;
  model?: unknown;
  useDemoDigest?: unknown;
  analyzeRiot?: unknown;
  riot?: unknown;
};

type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

type EngineResponse = {
  reply: string;
  source: "llm" | "local_fallback";
  match_id: string | null;
  conversation_id?: number | null;
  model?: string | null;
};

type EngineError = {
  detail?: unknown;
  error?: unknown;
};

export async function POST(request: Request) {
  const payload = (await request.json()) as ChatPayload;

  if (typeof payload.message !== "string" || payload.message.trim().length === 0) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  const history = parseHistory(payload.history);
  if (history === null) {
    return NextResponse.json({ error: "Invalid chat history." }, { status: 400 });
  }

  const conversationId = parseConversationId(payload.conversationId);
  if (conversationId === undefined) {
    return NextResponse.json({ error: "Invalid conversation id." }, { status: 400 });
  }

  const tier = parseTier(payload.tier);
  const model = parseModelOverride(payload.model);
  if (model === undefined) {
    return NextResponse.json({ error: "Invalid model override." }, { status: 400 });
  }

  const engineResult = await askEngine(payload, payload.message.trim(), history, conversationId, tier, model);

  if (!engineResult.ok) {
    if (engineResult.status === 429) {
      return NextResponse.json(
        {
          reply: engineResult.error,
          source: "quota_limit",
          matchId: null,
          conversationId: null,
          model: null,
        },
        { status: 429 },
      );
    }

    return NextResponse.json(
      {
        error: engineResult.error,
        source: "engine_error",
        matchId: null,
        conversationId: null,
        model: null,
      },
      { status: engineResult.status },
    );
  }

  return NextResponse.json({
    reply: engineResult.data.reply,
    source: engineResult.data.source,
    matchId: engineResult.data.match_id,
    conversationId: engineResult.data.conversation_id ?? null,
    model: engineResult.data.model ?? null,
  });
}

async function askEngine(
  payload: ChatPayload,
  message: string,
  history: ChatTurn[],
  conversationId: number | null,
  tier: 1 | 2,
  model: "haiku" | "sonnet" | null,
): Promise<
  | { ok: true; data: EngineResponse }
  | { ok: false; error: string; status: number }
> {
  const engineUrl = process.env.KOCHI_ENGINE_URL ?? "http://127.0.0.1:8000";
  const matchId = typeof payload.matchId === "string" && payload.matchId.length > 0 ? payload.matchId : null;
  const useDemoDigest = typeof payload.useDemoDigest === "boolean" ? payload.useDemoDigest : matchId === null;

  let path = "/coach";
  let body: Record<string, unknown> = {
    message,
    tier,
    use_demo_digest: useDemoDigest,
  };

  if (conversationId !== null) {
    body.conversation_id = conversationId;
  }
  if (model !== null) {
    body.model = model;
  }

  if (matchId) {
    body.match_id = matchId;
  }

  if (payload.analyzeRiot === true) {
    const riot = parseRiotPayload(payload.riot);
    if (!riot) {
      return { ok: false, error: "Enter a Riot ID as gameName#tagLine before analyzing.", status: 400 };
    }

    path = "/coach/analyze";
    body = {
      game_name: riot.gameName,
      tag_line: riot.tagLine,
      platform: riot.platform,
      index: riot.index,
      message,
      tier,
    };
    if (conversationId !== null) {
      body.conversation_id = conversationId;
    }
    if (model !== null) {
      body.model = model;
    }
  } else if (history.length > 0 || conversationId !== null) {
    path = "/coach/ask";
    body.history = history;
  }

  try {
    const response = await fetch(`${engineUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as EngineError;
      return {
        ok: false,
        error: stringifyEngineError(data) || `Engine request failed with ${response.status}.`,
        status: response.status,
      };
    }

    return { ok: true, data: (await response.json()) as EngineResponse };
  } catch {
    return {
      ok: false,
      error: `Could not reach Kochi engine at ${engineUrl}. Start the engine, then retry.`,
      status: 503,
    };
  }
}

function parseTier(value: unknown): 1 | 2 {
  if (value === 2 || value === "2") {
    return 2;
  }

  return 1;
}

function parseModelOverride(value: unknown): "haiku" | "sonnet" | null | undefined {
  if (value === undefined || value === null || value === "" || value === "default") {
    return null;
  }

  if (value === "haiku" || value === "sonnet") {
    return value;
  }

  return undefined;
}

function parseConversationId(value: unknown): number | null | undefined {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }

  if (typeof value === "string" && /^[1-9]\d*$/.test(value.trim())) {
    return Number(value);
  }

  return undefined;
}

function parseHistory(value: unknown): ChatTurn[] | null {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    return null;
  }

  const turns: ChatTurn[] = [];
  for (const item of value) {
    if (
      typeof item === "object" &&
      item !== null &&
      "role" in item &&
      "content" in item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string" &&
      item.content.trim().length > 0
    ) {
      turns.push({ role: item.role, content: item.content });
    } else {
      return null;
    }
  }

  return turns.slice(-12);
}

function parseRiotPayload(value: unknown) {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const riot = value as Record<string, unknown>;
  const gameName = typeof riot.gameName === "string" ? riot.gameName.trim() : "";
  const tagLine = typeof riot.tagLine === "string" ? riot.tagLine.trim().replace(/^#/, "") : "";

  if (!gameName || !tagLine) {
    return null;
  }

  const platform = typeof riot.platform === "string" && riot.platform.trim() ? riot.platform.trim() : undefined;
  const index = typeof riot.index === "number" && Number.isInteger(riot.index) ? riot.index : 0;

  return { gameName, tagLine, platform, index };
}

function stringifyEngineError(data: EngineError) {
  const detail = data.detail ?? data.error;
  if (typeof detail === "string") {
    return detail;
  }
  if (detail && typeof detail === "object") {
    return JSON.stringify(detail);
  }
  return "";
}
