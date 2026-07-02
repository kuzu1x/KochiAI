// localStorage keys, parsers, and guards — extracted from app/page.tsx (WEB-003)

import type {
  ActiveSession,
  ChatMessage,
  ChatRole,
  ConversationRecall,
  ConversationRecallTurn,
  EngineSource,
} from "./chatTypes";

export const viewModeStorageKey = "kochi:view-mode";
export const activeSessionStorageKey = "kochi:active-session";
export const messagesStorageKey = "kochi:messages";
export const introSeenStorageKey = "kochi:intro-seen";
export const introDurationMs = 1800;

// ── Guards ──────────────────────────────────────────────────────────────────

export function isChatRole(value: unknown): value is ChatRole {
  return value === "assistant" || value === "user";
}

export function isEngineSource(value: unknown): value is EngineSource {
  return (
    value === "llm" ||
    value === "local_fallback" ||
    value === "engine_error" ||
    value === "quota_limit"
  );
}

// ── Parsers ─────────────────────────────────────────────────────────────────

export function parseStoredActiveSession(value: string | null): ActiveSession | null {
  if (!value) {
    return null;
  }

  try {
    const session = JSON.parse(value) as Partial<ActiveSession>;
    const kind = session.kind;
    const label = session.label;
    const validKind = kind === "demo" || kind === "match";
    const validLabel = typeof label === "string" && label.trim().length > 0;
    const validMatchId = session.matchId === null || typeof session.matchId === "string";
    const validConversationId =
      session.conversationId === null ||
      (typeof session.conversationId === "number" &&
        Number.isInteger(session.conversationId) &&
        session.conversationId > 0);

    if (validKind && validLabel && validMatchId && validConversationId) {
      return {
        kind,
        label,
        matchId: session.matchId ?? null,
        conversationId: session.conversationId ?? null,
      };
    }
  } catch {
    return null;
  }

  return null;
}

export function parseStoredMessages(value: string | null): ChatMessage[] | null {
  if (!value) {
    return null;
  }

  try {
    const messages = JSON.parse(value) as unknown;
    if (!Array.isArray(messages)) {
      return null;
    }

    const parsed: ChatMessage[] = [];
    for (const item of messages) {
      if (typeof item !== "object" || item === null) {
        return null;
      }

      const message = item as Record<string, unknown>;
      if (
        typeof message.id !== "string" ||
        !isChatRole(message.role) ||
        typeof message.content !== "string"
      ) {
        return null;
      }

      parsed.push({
        id: message.id,
        role: message.role,
        content: message.content,
        source: isEngineSource(message.source) ? message.source : undefined,
        matchId:
          message.matchId === null || typeof message.matchId === "string"
            ? message.matchId
            : undefined,
        conversationId:
          message.conversationId === null ||
          (typeof message.conversationId === "number" &&
            Number.isInteger(message.conversationId) &&
            message.conversationId > 0)
            ? message.conversationId
            : undefined,
        model:
          message.model === null || typeof message.model === "string"
            ? message.model
            : undefined,
        error: typeof message.error === "string" ? message.error : undefined,
      });
    }

    return parsed.length > 0 ? parsed.slice(-200) : null;
  } catch {
    return null;
  }
}

export function parseConversationRecall(value: unknown): ConversationRecall | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const data = value as Record<string, unknown>;
  if (
    typeof data.id !== "number" ||
    !Number.isInteger(data.id) ||
    data.id <= 0 ||
    typeof data.puuid !== "string" ||
    !(data.matchId === null || typeof data.matchId === "string") ||
    typeof data.createdAt !== "string" ||
    !Array.isArray(data.messages)
  ) {
    return null;
  }

  const messages: ConversationRecallTurn[] = [];
  for (const item of data.messages) {
    if (typeof item !== "object" || item === null) {
      return null;
    }

    const turn = item as Record<string, unknown>;
    if (
      typeof turn.id !== "number" ||
      !Number.isInteger(turn.id) ||
      turn.id <= 0 ||
      !isChatRole(turn.role) ||
      typeof turn.content !== "string" ||
      typeof turn.createdAt !== "string"
    ) {
      return null;
    }

    messages.push({
      id: turn.id,
      role: turn.role,
      content: turn.content,
      createdAt: turn.createdAt,
    });
  }

  return {
    id: data.id,
    puuid: data.puuid,
    matchId: data.matchId,
    createdAt: data.createdAt,
    messages,
  };
}
