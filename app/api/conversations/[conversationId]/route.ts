import { NextResponse } from "next/server";

type RouteContext = {
  params: Promise<{ conversationId?: string }>;
};

type EngineError = {
  detail?: unknown;
  error?: unknown;
};

type ConversationTurn = {
  id: number;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

type ConversationResponse = {
  id: number;
  puuid: string;
  matchId: string | null;
  createdAt: string;
  messages: ConversationTurn[];
};

export async function GET(_request: Request, context: RouteContext) {
  const params = await context.params;
  const conversationId = parseConversationId(params.conversationId);

  if (conversationId === null) {
    return NextResponse.json({ error: "Invalid conversation id." }, { status: 400 });
  }

  const engineUrl = process.env.KOCHI_ENGINE_URL ?? "http://127.0.0.1:8000";

  try {
    const response = await fetch(`${engineUrl}/conversations/${conversationId}`, {
      cache: "no-store",
    });
    const data = (await response.json().catch(() => ({}))) as unknown;

    if (!response.ok) {
      return NextResponse.json(
        {
          error: stringifyEngineError(data) || `Conversation request failed with ${response.status}.`,
        },
        { status: response.status },
      );
    }

    const parsed = parseEngineConversation(data);
    if (!parsed) {
      return NextResponse.json(
        { error: "Engine returned an invalid conversation payload." },
        { status: 502 },
      );
    }

    return NextResponse.json(parsed);
  } catch {
    return NextResponse.json(
      { error: `Could not reach Kochi engine at ${engineUrl}. Start the engine, then retry.` },
      { status: 503 },
    );
  }
}

function parseConversationId(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value.trim())) {
    return null;
  }

  return Number(value);
}

function parseEngineConversation(data: unknown): ConversationResponse | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }

  const conversation = data as Record<string, unknown>;
  if (
    typeof conversation.id !== "number" ||
    !Number.isInteger(conversation.id) ||
    conversation.id <= 0 ||
    typeof conversation.puuid !== "string" ||
    !(conversation.match_id === null || typeof conversation.match_id === "string") ||
    typeof conversation.created_at !== "string" ||
    !Array.isArray(conversation.messages)
  ) {
    return null;
  }

  const messages: ConversationTurn[] = [];
  for (const item of conversation.messages) {
    if (typeof item !== "object" || item === null) {
      return null;
    }

    const turn = item as Record<string, unknown>;
    if (
      typeof turn.id !== "number" ||
      !Number.isInteger(turn.id) ||
      turn.id <= 0 ||
      (turn.role !== "user" && turn.role !== "assistant") ||
      typeof turn.content !== "string" ||
      typeof turn.created_at !== "string"
    ) {
      return null;
    }

    messages.push({
      id: turn.id,
      role: turn.role,
      content: turn.content,
      createdAt: turn.created_at,
    });
  }

  return {
    id: conversation.id,
    puuid: conversation.puuid,
    matchId: conversation.match_id,
    createdAt: conversation.created_at,
    messages,
  };
}

function stringifyEngineError(data: unknown) {
  if (typeof data !== "object" || data === null) {
    return "";
  }

  const error = data as EngineError;
  const detail = error.detail ?? error.error;
  if (typeof detail === "string") {
    return detail;
  }
  if (detail && typeof detail === "object") {
    return JSON.stringify(detail);
  }
  return "";
}
