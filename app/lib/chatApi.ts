// API helpers, payload building, error handling — extracted from app/page.tsx (WEB-003)

import type {
  ActiveSession,
  CachedMatch,
  ChatMessage,
  ChatPayload,
  ChatResponse,
  ChatTurn,
  ConsumerSource,
  ConversationRecall,
  ModelOverride,
  SourceMode,
  Tier,
  ViewMode,
} from "./chatTypes";
import {
  parseConversationRecall,
} from "./chatStorage";

// ── Constants ───────────────────────────────────────────────────────────────

export const starterMessages: ChatMessage[] = [
  {
    id: "welcome",
    role: "assistant",
    content:
      "Ask for the review when you're ready. I'll keep it focused: what actually cost the game, and the one fix worth practicing next.",
  },
];

export const regionOptions = ["la1", "na1", "euw1", "eun1", "br1", "kr", "jp1", "la2"] as const;

export const recallSlots = ["left", "right"] as const;

export const devPanels: Record<"iteration" | "recall" | "ab", { label: string; description: string }> = {
  iteration: {
    label: "Iteration",
    description: "Tune source, model, and tier for a fresh review.",
  },
  recall: {
    label: "Recall",
    description: "Load one stored conversation and continue it with its original context.",
  },
  ab: {
    label: "A/B",
    description: "Load two stored conversations side by side for comparison.",
  },
};

// ── Utilities ───────────────────────────────────────────────────────────────

export function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function describeMatch(match: CachedMatch) {
  const champion = match.champion ?? "Unknown";
  const role = match.role ?? "role?";
  const result = match.win === true ? "Win" : match.win === false ? "Loss" : "Result?";

  return `${champion} ${role} - ${result} - ${match.kda}`;
}

export function chatHistory(messages: ChatMessage[]) {
  return messages
    .filter((message) => message.id !== "welcome")
    .filter((message) => message.role === "assistant" || message.role === "user")
    .map((message) => ({
      role: message.role,
      content: message.content,
    }));
}

export function parseRiotId(value: string) {
  const [gameName, ...tagParts] = value.split("#");
  const tagLine = tagParts.join("#").trim();

  if (!gameName.trim() || !tagLine) {
    return null;
  }

  return {
    gameName: gameName.trim(),
    tagLine: tagLine.replace(/^#/, "").trim(),
  };
}

export function recallMessagesFromConversation(conversation: ConversationRecall): ChatMessage[] {
  return conversation.messages.map((message) => ({
    id: `recall-${conversation.id}-${message.id}`,
    role: message.role,
    content: message.content,
    matchId: conversation.matchId,
    conversationId: conversation.id,
  }));
}

export function conversationLabel(slot: "left" | "right") {
  return slot === "left" ? "Conversation A" : "Conversation B";
}

export function formatConversationTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function conversationTurnCount(count: number) {
  return count === 1 ? "1 turn" : `${count} turns`;
}

export function apiErrorMessage(value: unknown, fallback: string) {
  if (typeof value === "object" && value !== null && "error" in value) {
    const error = (value as { error?: unknown }).error;
    if (typeof error === "string" && error.trim().length > 0) {
      return error;
    }
  }

  return fallback;
}

export function debugValue(value: string | number | null | undefined) {
  return value === null || value === undefined || value === "" ? "null" : String(value);
}

export function isViewMode(value: string | null): value is ViewMode {
  return value === "consumer" || value === "dev";
}

export function isModelOverride(value: string): value is ModelOverride {
  return value === "default" || value === "haiku" || value === "sonnet";
}

// ── API calls ───────────────────────────────────────────────────────────────

export async function fetchMatches(): Promise<{ matches: CachedMatch[]; error: string | null }> {
  try {
    const response = await fetch("/api/matches", { cache: "no-store" });
    const data = (await response.json()) as { matches?: CachedMatch[]; error?: string };

    if (!response.ok) {
      return { matches: [], error: data.error ?? "Could not load cached matches." };
    }

    const availableMatches = data.matches?.filter((match) => match.match_id) ?? [];
    return { matches: availableMatches, error: null };
  } catch (error) {
    return { matches: [], error: error instanceof Error ? error.message : "Could not load cached matches." };
  }
}

export async function fetchConversation(
  conversationId: string,
): Promise<{ conversation: ConversationRecall | null; error: string | null }> {
  try {
    const response = await fetch(`/api/conversations/${conversationId}`, { cache: "no-store" });
    const data = (await response.json()) as unknown;

    if (!response.ok) {
      return { conversation: null, error: apiErrorMessage(data, "Could not load that conversation.") };
    }

    const conversation = parseConversationRecall(data);
    if (!conversation) {
      return { conversation: null, error: "Conversation response was not readable." };
    }

    return { conversation, error: null };
  } catch (error) {
    return {
      conversation: null,
      error: error instanceof Error ? error.message : "Could not load that conversation.",
    };
  }
}

export async function sendChatMessage(
  payload: ChatPayload,
): Promise<{ response: ChatResponse | null; error: string | null; status: number }> {
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as ChatResponse;
    return { response: data, error: null, status: response.status };
  } catch (error) {
    return {
      response: null,
      error: error instanceof Error ? error.message : "Kochi could not answer.",
      status: 0,
    };
  }
}

// ── Payload builder ─────────────────────────────────────────────────────────

export interface BuildPayloadArgs {
  message: string;
  previousMessages: ChatMessage[];
  startNew: boolean;
  consumerSource: ConsumerSource;
  viewMode: ViewMode;
  activeSession: ActiveSession | null;
  mode: SourceMode;
  tier: Tier;
  modelOverride: ModelOverride;
  riotId: string;
  platform: string;
  selectedMatchId: string;
  gameName: string;
  tagLine: string;
  matchIndex: number;
  cachedMatch: CachedMatch | undefined;
}

export function buildChatPayload(args: BuildPayloadArgs): ChatPayload | string {
  const {
    message,
    previousMessages,
    startNew,
    consumerSource,
    viewMode,
    activeSession,
    mode,
    tier,
    modelOverride,
    riotId,
    platform,
    selectedMatchId,
    gameName,
    tagLine,
    matchIndex,
    cachedMatch,
  } = args;

  const activeTier = viewMode === "dev" ? tier : 1;
  const activeModel = viewMode === "dev" && modelOverride !== "default" ? modelOverride : undefined;

  if (!startNew && activeSession) {
    const payload: ChatPayload = {
      message,
      history: chatHistory(previousMessages),
      tier: activeTier,
    };
    if (activeModel) {
      payload.model = activeModel;
    }

    if (activeSession.conversationId !== null) {
      payload.conversationId = activeSession.conversationId;
    }

    if (activeSession.kind === "demo") {
      return { ...payload, useDemoDigest: true };
    }

    if (activeSession.matchId) {
      payload.matchId = activeSession.matchId;
    }

    payload.useDemoDigest = false;
    return payload;
  }

  if (viewMode === "consumer") {
    if (consumerSource === "riot") {
      const riot = parseRiotId(riotId);
      if (!riot) {
        return "Enter your Riot ID as gameName#tagLine before analyzing.";
      }

      return {
        message,
        analyzeRiot: true,
        tier: 1,
        riot: { ...riot, platform, index: 0 },
      };
    }

    return { message, tier: 1, useDemoDigest: true };
  }

  if (mode === "cached") {
    if (!selectedMatchId) {
      return "Pick a cached match first, or switch to demo/Riot ID.";
    }

    return {
      message,
      matchId: selectedMatchId,
      tier: activeTier,
      ...(activeModel ? { model: activeModel } : {}),
      useDemoDigest: false,
    };
  }

  if (mode === "riot") {
    return {
      message,
      analyzeRiot: true,
      tier: activeTier,
      ...(activeModel ? { model: activeModel } : {}),
      riot: { gameName, tagLine, platform, index: matchIndex },
    };
  }

  return {
    message,
    tier: activeTier,
    ...(activeModel ? { model: activeModel } : {}),
    useDemoDigest: true,
  };
}

// ── Session factory ─────────────────────────────────────────────────────────

export interface MakeSessionArgs {
  matchId: string | null | undefined;
  conversationId: number | null | undefined;
  payload: ChatPayload;
  mode: SourceMode;
  selectedMatchId: string;
  cachedMatch: CachedMatch | undefined;
  gameName: string;
  tagLine: string;
  matchIndex: number;
}

export function makeSession(args: MakeSessionArgs): ActiveSession {
  const { matchId, conversationId, payload, mode, selectedMatchId, cachedMatch, gameName, tagLine, matchIndex } = args;

  if (payload.analyzeRiot && payload.riot) {
    return {
      kind: "match",
      label: `${payload.riot.gameName}#${payload.riot.tagLine}`,
      matchId: matchId ?? null,
      conversationId: conversationId ?? null,
    };
  }

  if (mode === "demo" || payload.useDemoDigest === true) {
    return {
      kind: "demo",
      label: "Demo game",
      matchId: matchId ?? null,
      conversationId: conversationId ?? null,
    };
  }

  if (mode === "cached" && selectedMatchId) {
    return {
      kind: "match",
      label: cachedMatch ? describeMatch(cachedMatch) : selectedMatchId,
      matchId: matchId ?? selectedMatchId,
      conversationId: conversationId ?? null,
    };
  }

  return {
    kind: "match",
    label: `${gameName || "Riot ID"}#${tagLine || "tag"} game ${matchIndex + 1}`,
    matchId: matchId ?? null,
    conversationId: conversationId ?? null,
  };
}
