// Shared types for the chat UI — extracted from app/page.tsx (WEB-003)

export type ChatRole = "assistant" | "user";
export type SourceMode = "demo" | "cached" | "riot";
export type ConsumerSource = "demo" | "riot";
export type ViewMode = "consumer" | "dev";
export type DevPanel = "iteration" | "recall" | "ab";
export type EngineSource = "llm" | "local_fallback" | "engine_error" | "quota_limit";
export type Tier = 1 | 2;
export type ModelOverride = "default" | "haiku" | "sonnet";
export type RecallSlot = "left" | "right";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  source?: EngineSource;
  matchId?: string | null;
  conversationId?: number | null;
  model?: string | null;
  error?: string;
};

export type CachedMatch = {
  match_id: string | null;
  champion: string | null;
  role: string | null;
  win: boolean | null;
  kda: string;
};

export type ActiveSession = {
  kind: "demo" | "match";
  label: string;
  matchId: string | null;
  conversationId: number | null;
};

export type ChatTurn = {
  role: ChatRole;
  content: string;
};

export type ChatPayload = {
  message: string;
  history?: ChatTurn[];
  matchId?: string;
  conversationId?: number;
  tier: Tier;
  model?: Exclude<ModelOverride, "default">;
  useDemoDigest?: boolean;
  analyzeRiot?: boolean;
  riot?: {
    gameName: string;
    tagLine: string;
    platform: string;
    index: number;
  };
};

export type ChatResponse = {
  reply?: string;
  error?: string;
  source?: EngineSource | "web_mock";
  matchId?: string | null;
  conversationId?: number | null;
  model?: string | null;
};

export type ConversationRecallTurn = {
  id: number;
  role: ChatRole;
  content: string;
  createdAt: string;
};

export type ConversationRecall = {
  id: number;
  puuid: string;
  matchId: string | null;
  createdAt: string;
  messages: ConversationRecallTurn[];
};
