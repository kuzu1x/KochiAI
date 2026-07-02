"use client";

import VirtualChat from "@/components/VirtualChat";
import type { CSSProperties } from "react";
import {
  FormEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type ChatRole = "assistant" | "user";
type SourceMode = "demo" | "cached" | "riot";
type ConsumerSource = "demo" | "riot";
type ViewMode = "consumer" | "dev";
type DevPanel = "iteration" | "recall" | "ab";
type EngineSource = "llm" | "local_fallback" | "engine_error" | "quota_limit";
type Tier = 1 | 2;
type ModelOverride = "default" | "haiku" | "sonnet";

type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  source?: EngineSource;
  matchId?: string | null;
  conversationId?: number | null;
  model?: string | null;
  error?: string;
};

type CachedMatch = {
  match_id: string | null;
  champion: string | null;
  role: string | null;
  win: boolean | null;
  kda: string;
};

type ActiveSession = {
  kind: "demo" | "match";
  label: string;
  matchId: string | null;
  conversationId: number | null;
};

type ChatTurn = {
  role: ChatRole;
  content: string;
};

type ChatPayload = {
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

type ChatResponse = {
  reply?: string;
  error?: string;
  source?: EngineSource | "web_mock";
  matchId?: string | null;
  conversationId?: number | null;
  model?: string | null;
};

type RecallSlot = "left" | "right";

type ConversationRecallTurn = {
  id: number;
  role: ChatRole;
  content: string;
  createdAt: string;
};

type ConversationRecall = {
  id: number;
  puuid: string;
  matchId: string | null;
  createdAt: string;
  messages: ConversationRecallTurn[];
};

const recallSlots = ["left", "right"] as const;
const devPanels: Record<DevPanel, { label: string; description: string }> = {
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

const viewModeStorageKey = "kochi:view-mode";
const activeSessionStorageKey = "kochi:active-session";
const messagesStorageKey = "kochi:messages";
const introSeenStorageKey = "kochi:intro-seen";
const introDurationMs = 1800;

const starterMessages: ChatMessage[] = [
  {
    id: "welcome",
    role: "assistant",
    content:
      "Ask for the review when you're ready. I'll keep it focused: what actually cost the game, and the one fix worth practicing next.",
  },
];

const regionOptions = ["la1", "na1", "euw1", "eun1", "br1", "kr", "jp1", "la2"];

const sakuraLeaves = [
  { left: 6, delay: 0, duration: 13, drift: 4, size: 0.72, rotate: 16 },
  { left: 13, delay: 3.1, duration: 16, drift: -3, size: 0.54, rotate: -22 },
  { left: 20, delay: 1.4, duration: 14, drift: 5, size: 0.62, rotate: 36 },
  { left: 31, delay: 4.8, duration: 18, drift: -4, size: 0.5, rotate: 12 },
  { left: 42, delay: 0.8, duration: 15, drift: 3, size: 0.68, rotate: -30 },
  { left: 54, delay: 5.6, duration: 19, drift: -5, size: 0.56, rotate: 25 },
  { left: 63, delay: 2.2, duration: 13, drift: 4, size: 0.74, rotate: -18 },
  { left: 72, delay: 6.5, duration: 17, drift: -3, size: 0.52, rotate: 40 },
  { left: 82, delay: 1.1, duration: 16, drift: 5, size: 0.64, rotate: -8 },
  { left: 91, delay: 4.2, duration: 18, drift: -4, size: 0.58, rotate: 24 },
];

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function describeMatch(match: CachedMatch) {
  const champion = match.champion ?? "Unknown";
  const role = match.role ?? "role?";
  const result = match.win === true ? "Win" : match.win === false ? "Loss" : "Result?";

  return `${champion} ${role} - ${result} - ${match.kda}`;
}

function chatHistory(messages: ChatMessage[]) {
  return messages
    .filter((message) => message.id !== "welcome")
    .filter((message) => message.role === "assistant" || message.role === "user")
    .map((message) => ({
      role: message.role,
      content: message.content,
    }));
}

function isViewMode(value: string | null): value is ViewMode {
  return value === "consumer" || value === "dev";
}

function isChatRole(value: unknown): value is ChatRole {
  return value === "assistant" || value === "user";
}

function isEngineSource(value: unknown): value is EngineSource {
  return (
    value === "llm" ||
    value === "local_fallback" ||
    value === "engine_error" ||
    value === "quota_limit"
  );
}

function isModelOverride(value: string): value is ModelOverride {
  return value === "default" || value === "haiku" || value === "sonnet";
}

function parseRiotId(value: string) {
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

function parseStoredActiveSession(value: string | null): ActiveSession | null {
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

function parseStoredMessages(value: string | null): ChatMessage[] | null {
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

function parseConversationRecall(value: unknown): ConversationRecall | null {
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

function recallMessagesFromConversation(conversation: ConversationRecall): ChatMessage[] {
  return conversation.messages.map((message) => ({
    id: `recall-${conversation.id}-${message.id}`,
    role: message.role,
    content: message.content,
    matchId: conversation.matchId,
    conversationId: conversation.id,
  }));
}

function conversationLabel(slot: RecallSlot) {
  return slot === "left" ? "Conversation A" : "Conversation B";
}

function formatConversationTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function conversationTurnCount(count: number) {
  return count === 1 ? "1 turn" : `${count} turns`;
}

function apiErrorMessage(value: unknown, fallback: string) {
  if (typeof value === "object" && value !== null && "error" in value) {
    const error = (value as { error?: unknown }).error;
    if (typeof error === "string" && error.trim().length > 0) {
      return error;
    }
  }

  return fallback;
}

function debugValue(value: string | number | null | undefined) {
  return value === null || value === undefined || value === "" ? "null" : String(value);
}

export default function Home() {
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(starterMessages);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [mode, setMode] = useState<SourceMode>("demo");
  const [matches, setMatches] = useState<CachedMatch[]>([]);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [gameName, setGameName] = useState("");
  const [tagLine, setTagLine] = useState("");
  const [platform, setPlatform] = useState("la1");
  const [matchIndex, setMatchIndex] = useState(0);
  const [consumerSource, setConsumerSource] = useState<ConsumerSource>("demo");
  const [riotId, setRiotId] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("consumer");
  const [devPanel, setDevPanel] = useState<DevPanel>("iteration");
  const [tier, setTier] = useState<Tier>(1);
  const [modelOverride, setModelOverride] = useState<ModelOverride>("default");
  const [quotaMessage, setQuotaMessage] = useState<string | null>(null);
  const [recallInputs, setRecallInputs] = useState<Record<RecallSlot, string>>({
    left: "",
    right: "",
  });
  const [recallConversations, setRecallConversations] = useState<
    Record<RecallSlot, ConversationRecall | null>
  >({
    left: null,
    right: null,
  });
  const [recallMessages, setRecallMessages] = useState<Record<RecallSlot, ChatMessage[]>>({
    left: [],
    right: [],
  });
  const [recallDrafts, setRecallDrafts] = useState<Record<RecallSlot, string>>({
    left: "",
    right: "",
  });
  const [recallErrors, setRecallErrors] = useState<Record<RecallSlot, string | null>>({
    left: null,
    right: null,
  });
  const [recallLoading, setRecallLoading] = useState<Record<RecallSlot, boolean>>({
    left: false,
    right: false,
  });
  const [recallSending, setRecallSending] = useState<Record<RecallSlot, boolean>>({
    left: false,
    right: false,
  });
  const [recallQuotaMessages, setRecallQuotaMessages] = useState<Record<RecallSlot, string | null>>({
    left: null,
    right: null,
  });
  const [hasLoadedLocalState, setHasLoadedLocalState] = useState(false);
  const [showIntro, setShowIntro] = useState(false);

  const canSend = useMemo(() => draft.trim().length > 0 && !isSending, [draft, isSending]);
  const cachedMatch = matches.find((match) => match.match_id === selectedMatchId);

  useEffect(() => {
    setViewMode((current) => {
      const stored = window.localStorage.getItem(viewModeStorageKey);
      return isViewMode(stored) ? stored : current;
    });
    setActiveSession(parseStoredActiveSession(window.localStorage.getItem(activeSessionStorageKey)));
    setMessages(parseStoredMessages(window.localStorage.getItem(messagesStorageKey)) ?? starterMessages);
    setHasLoadedLocalState(true);

    const shouldSkipIntro =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.sessionStorage.getItem(introSeenStorageKey) === "1";

    if (shouldSkipIntro) {
      setShowIntro(false);
      return;
    }

    setShowIntro(true);
    window.sessionStorage.setItem(introSeenStorageKey, "1");
    const introTimer = window.setTimeout(() => setShowIntro(false), introDurationMs);
    return () => window.clearTimeout(introTimer);
  }, []);

  useEffect(() => {
    if (!hasLoadedLocalState) {
      return;
    }

    window.localStorage.setItem(viewModeStorageKey, viewMode);
  }, [hasLoadedLocalState, viewMode]);

  useEffect(() => {
    if (!hasLoadedLocalState) {
      return;
    }

    if (activeSession) {
      window.localStorage.setItem(activeSessionStorageKey, JSON.stringify(activeSession));
    } else {
      window.localStorage.removeItem(activeSessionStorageKey);
    }
  }, [activeSession, hasLoadedLocalState]);

  useEffect(() => {
    if (!hasLoadedLocalState) {
      return;
    }

    window.localStorage.setItem(messagesStorageKey, JSON.stringify(messages.slice(-200)));
  }, [hasLoadedLocalState, messages]);

  useEffect(() => {
    if (viewMode === "dev" && matches.length === 0) {
      void loadMatches();
    }
  }, [matches.length, viewMode]);

  async function loadMatches() {
    setMatchesError(null);

    try {
      const response = await fetch("/api/matches", { cache: "no-store" });
      const data = (await response.json()) as { matches?: CachedMatch[]; error?: string };

      if (!response.ok) {
        throw new Error(data.error ?? "Could not load cached matches.");
      }

      const availableMatches = data.matches?.filter((match) => match.match_id) ?? [];
      setMatches(availableMatches);
      if (!selectedMatchId && availableMatches[0]?.match_id) {
        setSelectedMatchId(availableMatches[0].match_id);
      }
    } catch (error) {
      setMatchesError(error instanceof Error ? error.message : "Could not load cached matches.");
    }
  }

  async function loadConversation(slot: RecallSlot) {
    const conversationId = recallInputs[slot].trim();

    if (!/^[1-9]\d*$/.test(conversationId)) {
      setRecallErrors((current) => ({
        ...current,
        [slot]: "Enter a valid conversation ID.",
      }));
      return;
    }

    setRecallLoading((current) => ({ ...current, [slot]: true }));
    setRecallErrors((current) => ({ ...current, [slot]: null }));

    try {
      const response = await fetch(`/api/conversations/${conversationId}`, { cache: "no-store" });
      const data = (await response.json()) as unknown;

      if (!response.ok) {
        throw new Error(apiErrorMessage(data, "Could not load that conversation."));
      }

      const conversation = parseConversationRecall(data);
      if (!conversation) {
        throw new Error("Conversation response was not readable.");
      }

      setRecallConversations((current) => ({ ...current, [slot]: conversation }));
      setRecallMessages((current) => ({
        ...current,
        [slot]: recallMessagesFromConversation(conversation),
      }));
      setRecallInputs((current) => ({ ...current, [slot]: String(conversation.id) }));
      setRecallDrafts((current) => ({ ...current, [slot]: "" }));
      setRecallQuotaMessages((current) => ({ ...current, [slot]: null }));
    } catch (error) {
      setRecallConversations((current) => ({ ...current, [slot]: null }));
      setRecallMessages((current) => ({ ...current, [slot]: [] }));
      setRecallQuotaMessages((current) => ({ ...current, [slot]: null }));
      setRecallErrors((current) => ({
        ...current,
        [slot]: error instanceof Error ? error.message : "Could not load that conversation.",
      }));
    } finally {
      setRecallLoading((current) => ({ ...current, [slot]: false }));
    }
  }

  async function sendRecallMessage(slot: RecallSlot) {
    const conversation = recallConversations[slot];
    const cleanMessage = recallDrafts[slot].trim();

    if (!conversation || cleanMessage.length === 0 || recallSending[slot]) {
      return;
    }

    const previousMessages =
      recallMessages[slot].length > 0
        ? recallMessages[slot]
        : recallMessagesFromConversation(conversation);
    const userMessage: ChatMessage = {
      id: makeId(`recall-${slot}-user`),
      role: "user",
      content: cleanMessage,
      matchId: conversation.matchId,
      conversationId: conversation.id,
    };

    setRecallMessages((current) => ({
      ...current,
      [slot]: [...previousMessages, userMessage],
    }));
    setRecallDrafts((current) => ({ ...current, [slot]: "" }));
    setRecallSending((current) => ({ ...current, [slot]: true }));

    try {
      const activeModel = modelOverride !== "default" ? modelOverride : undefined;
      const payload: ChatPayload = {
        message: cleanMessage,
        history: chatHistory(previousMessages),
        conversationId: conversation.id,
        tier,
      };
      if (activeModel) {
        payload.model = activeModel;
      }

      if (conversation.matchId === null || conversation.matchId.startsWith("DEMO_")) {
        payload.useDemoDigest = true;
      } else {
        payload.matchId = conversation.matchId;
        payload.useDemoDigest = false;
      }

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as ChatResponse;

      if (response.status === 429) {
        const limitMessage =
          data.reply ?? data.error ?? "You've hit today's limit. It resets tomorrow.";
        setRecallQuotaMessages((current) => ({
          ...current,
          [slot]: "Daily limit reached. It resets tomorrow.",
        }));
        setRecallMessages((current) => ({
          ...current,
          [slot]: [
            ...current[slot],
            {
              id: makeId(`recall-${slot}-limit`),
              role: "assistant",
              source: "quota_limit",
              content: limitMessage,
              matchId: data.matchId ?? conversation.matchId,
              conversationId: data.conversationId ?? conversation.id,
              model: data.model ?? null,
            },
          ],
        }));
        return;
      }

      if (!response.ok || !data.reply) {
        throw new Error(data.error ?? "Kochi could not answer.");
      }

      const matchId = data.matchId ?? conversation.matchId;
      const conversationId = data.conversationId ?? conversation.id;
      const source = data.source === "web_mock" ? "engine_error" : data.source;

      setRecallQuotaMessages((current) => ({ ...current, [slot]: null }));
      setRecallConversations((current) => {
        const currentConversation = current[slot];
        if (!currentConversation) {
          return current;
        }

        return {
          ...current,
          [slot]: {
            ...currentConversation,
            matchId,
          },
        };
      });
      setRecallMessages((current) => ({
        ...current,
        [slot]: [
          ...current[slot],
          {
            id: makeId(`recall-${slot}-assistant`),
            role: "assistant",
            content: data.reply,
            source,
            matchId,
            conversationId,
            model: data.model ?? null,
          },
        ],
      }));
    } catch (error) {
      const rawError =
        error instanceof Error ? `Engine error: ${error.message}` : "Engine error: Kochi could not answer.";

      setRecallQuotaMessages((current) => ({ ...current, [slot]: null }));
      setRecallMessages((current) => ({
        ...current,
        [slot]: [
          ...current[slot],
          {
            id: makeId(`recall-${slot}-error`),
            role: "assistant",
            source: "engine_error",
            content: "Kochi hit a snag, try again.",
            conversationId: conversation.id,
            matchId: conversation.matchId,
            error: rawError,
          },
        ],
      }));
    } finally {
      setRecallSending((current) => ({ ...current, [slot]: false }));
    }
  }

  async function sendMessage(
    message: string,
    options: { consumerSource?: ConsumerSource; startNew?: boolean } = {},
  ) {
    const startNew = options.startNew ?? false;
    const sourceForRequest = options.consumerSource ?? consumerSource;
    const cleanMessage = message.trim();

    if (cleanMessage.length === 0 || isSending) {
      return;
    }

    const previousMessages = startNew ? starterMessages : messages;
    const userMessage: ChatMessage = {
      id: makeId("user"),
      role: "user",
      content: cleanMessage,
    };

    if (startNew) {
      setActiveSession(null);
      setMessages([...starterMessages, userMessage]);
    } else {
      setMessages((current) => [...current, userMessage]);
    }
    setDraft("");
    setIsSending(true);

    try {
      const payload = buildChatPayload(cleanMessage, previousMessages, startNew, sourceForRequest);
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as ChatResponse;

      if (response.status === 429) {
        const limitMessage =
          data.reply ?? data.error ?? "You've hit today's limit. It resets tomorrow.";
        setQuotaMessage("Daily limit reached. It resets tomorrow.");
        setMessages((current) => [
          ...current,
          {
            id: makeId("assistant-limit"),
            role: "assistant",
            source: "quota_limit",
            content: limitMessage,
            model: data.model ?? null,
          },
        ]);
        return;
      }

      if (!response.ok || !data.reply) {
        throw new Error(data.error ?? "Kochi could not answer.");
      }

      setQuotaMessage(null);
      const reply = data.reply;
      const matchId = data.matchId ?? payload.matchId ?? null;
      const conversationId = data.conversationId ?? payload.conversationId ?? null;
      const source = data.source === "web_mock" ? "engine_error" : data.source;
      const model = data.model ?? null;
      const nextSession =
        startNew || !activeSession
          ? makeSession(matchId, conversationId, payload)
          : {
              ...activeSession,
              matchId: matchId ?? activeSession.matchId,
              conversationId,
            };

      setActiveSession(nextSession);

      setMessages((current) => [
        ...current,
        {
          id: makeId("assistant"),
          role: "assistant",
          content: reply,
          source,
          matchId,
          conversationId,
          model,
        },
      ]);
    } catch (error) {
      setQuotaMessage(null);
      const rawError =
        error instanceof Error ? `Engine error: ${error.message}` : "Engine error: Kochi could not answer.";

      setMessages((current) => [
        ...current,
        {
          id: makeId("assistant-error"),
          role: "assistant",
          source: "engine_error",
          content: "Kochi hit a snag, try again.",
          error: rawError,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  }

  function buildChatPayload(
    message: string,
    previousMessages: ChatMessage[],
    startNew: boolean,
    sourceForRequest: ConsumerSource,
  ): ChatPayload {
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
        return {
          ...payload,
          useDemoDigest: true,
        };
      }

      if (activeSession.matchId) {
        payload.matchId = activeSession.matchId;
      }

      payload.useDemoDigest = false;
      return payload;
    }

    if (viewMode === "consumer") {
      if (sourceForRequest === "riot") {
        const riot = parseRiotId(riotId);
        if (!riot) {
          throw new Error("Enter your Riot ID as gameName#tagLine before analyzing.");
        }

        return {
          message,
          analyzeRiot: true,
          tier: 1,
          riot: {
            ...riot,
            platform,
            index: 0,
          },
        };
      }

      return {
        message,
        tier: 1,
        useDemoDigest: true,
      };
    }

    if (mode === "cached") {
      if (!selectedMatchId) {
        throw new Error("Pick a cached match first, or switch to demo/Riot ID.");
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
        riot: {
          gameName,
          tagLine,
          platform,
          index: matchIndex,
        },
      };
    }

    return {
      message,
      tier: activeTier,
      ...(activeModel ? { model: activeModel } : {}),
      useDemoDigest: true,
    };
  }

  function makeSession(
    matchId: string | null | undefined,
    conversationId: number | null | undefined,
    payload: ChatPayload,
  ): ActiveSession {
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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) {
      return;
    }

    event.preventDefault();
    if (canSend) {
      void sendMessage(draft);
    }
  }

  function handleRecallComposerKeyDown(slot: RecallSlot, event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) {
      return;
    }

    event.preventDefault();
    if (recallConversations[slot] && recallDrafts[slot].trim().length > 0 && !recallSending[slot]) {
      void sendRecallMessage(slot);
    }
  }

  function selectSourceMode(nextMode: SourceMode) {
    setMode(nextMode);
    if (nextMode === "cached" && matches.length === 0) {
      void loadMatches();
    }
  }

  function renderRecallSlot(slot: RecallSlot, label: string) {
    const conversation = recallConversations[slot];
    const slotMessages = recallMessages[slot];
    const canContinue =
      Boolean(conversation) && recallDrafts[slot].trim().length > 0 && !recallSending[slot];
    const turnCount = slotMessages.length > 0 ? slotMessages.length : conversation?.messages.length ?? 0;

    return (
      <section className="recall-column" aria-label={label} key={slot}>
        <div className="recall-controls">
          <label className="field recall-id-field">
            <span>{label}</span>
            <input
              inputMode="numeric"
              onChange={(event) =>
                setRecallInputs((current) => ({
                  ...current,
                  [slot]: event.target.value,
                }))
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void loadConversation(slot);
                }
              }}
              pattern="[0-9]*"
              placeholder="42"
              value={recallInputs[slot]}
            />
          </label>
          <button
            className="secondary-button recall-load"
            disabled={recallLoading[slot]}
            onClick={() => void loadConversation(slot)}
            type="button"
          >
            {recallLoading[slot] ? "Loading" : "Load"}
          </button>
        </div>

        {recallErrors[slot] ? <p className="inline-error">{recallErrors[slot]}</p> : null}

        <div className="recall-chat-frame">
          {conversation ? (
            <div className="recall-summary">
              <div className="recall-meta">
                <code>conversation_id: {conversation.id}</code>
                <code>match_id: {debugValue(conversation.matchId)}</code>
                <span>{conversationTurnCount(turnCount)}</span>
                <span>{formatConversationTime(conversation.createdAt)}</span>
              </div>
            </div>
          ) : null}

          <div className="recall-chat-panel">
            {conversation && slotMessages.length > 0 ? (
              <VirtualChat
                isThinking={recallSending[slot]}
                messages={slotMessages}
                viewMode="dev"
              />
            ) : (
              <div className="recall-placeholder">
                <span>{conversation ? "No turns stored yet." : "Load a conversation ID."}</span>
              </div>
            )}
          </div>

          <form
            className="composer recall-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void sendRecallMessage(slot);
            }}
          >
            <label className="sr-only" htmlFor={`recall-input-${slot}`}>
              Continue {label}
            </label>
            <div className="input-row recall-input-row">
              <textarea
                disabled={!conversation}
                id={`recall-input-${slot}`}
                onChange={(event) =>
                  setRecallDrafts((current) => ({
                    ...current,
                    [slot]: event.target.value,
                  }))
                }
                onKeyDown={(event) => handleRecallComposerKeyDown(slot, event)}
                placeholder={
                  conversation ? "Ask a follow-up on this conversation..." : "Load a conversation first..."
                }
                rows={2}
                value={recallDrafts[slot]}
              />
              <button disabled={!canContinue} type="submit">
                <span>Continue</span>
                <svg aria-hidden="true" className="send-icon" viewBox="0 0 24 24">
                  <path d="M5 12h12" />
                  <path d="m13 6 6 6-6 6" />
                </svg>
              </button>
            </div>
            {recallQuotaMessages[slot] ? (
              <p className="limit-note" aria-live="polite">
                {recallQuotaMessages[slot]}
              </p>
            ) : null}
          </form>
        </div>
      </section>
    );
  }

  const isDevRecallPanel = viewMode === "dev" && devPanel !== "iteration";
  const appClassName = `app-shell ${viewMode === "consumer" ? "consumer-shell" : "dev-shell"}${
    isDevRecallPanel ? " dev-recall-shell" : ""
  }`;
  const activeDevPanel = devPanels[devPanel];
  const activeRecallSlots: readonly RecallSlot[] = devPanel === "ab" ? recallSlots : ["left"];

  return (
    <>
      {showIntro ? <IntroOverlay /> : null}
      <main className={appClassName}>
        <SakuraLeaves />
        <header className="app-header">
          <nav className="brand-navbar" aria-label="Ask Kochi">
            <a className="brand-logo" href="/" aria-label="Ask Kochi home">
              <img alt="Ask Kochi" src="/askkochilogo.png?v=ko19-logo-mask" />
            </a>
            <div className="brand-nav-links">
              <a className="brand-nav-link" href="#" onClick={(e) => e.preventDefault()}>
                Blog
              </a>
              <a className="brand-nav-link" href="#" onClick={(e) => e.preventDefault()}>
                Dashboard
              </a>
            </div>
          </nav>

          <div className="dev-toolbar" aria-label="Developer view controls">
            <div className="view-toggle" role="group" aria-label="View mode">
              <button
                aria-pressed={viewMode === "consumer"}
                className={viewMode === "consumer" ? "active" : ""}
                onClick={() => setViewMode("consumer")}
                type="button"
              >
                Consumer
              </button>
              <button
                aria-pressed={viewMode === "dev"}
                className={viewMode === "dev" ? "active" : ""}
                onClick={() => setViewMode("dev")}
                type="button"
              >
                Dev
              </button>
            </div>
          </div>

          {viewMode === "consumer" ? (
            <section className="consumer-source-panel" aria-label="Consumer game source">
              <div className="consumer-source-tabs" role="group" aria-label="Consumer game source mode">
                <button
                  aria-pressed={consumerSource === "demo"}
                  className={consumerSource === "demo" ? "active" : ""}
                  onClick={() => setConsumerSource("demo")}
                  type="button"
                >
                  Demo
                </button>
                <button
                  aria-pressed={consumerSource === "riot"}
                  className={consumerSource === "riot" ? "active" : ""}
                  onClick={() => setConsumerSource("riot")}
                  type="button"
                >
                  Riot ID
                </button>
              </div>

              {consumerSource === "riot" ? (
                <div className="consumer-riot-grid">
                  <label className="field">
                    <span>Riot ID</span>
                    <input
                      onChange={(event) => setRiotId(event.target.value)}
                      placeholder="gameName#tagLine"
                      value={riotId}
                    />
                  </label>
                  <label className="field short-field">
                    <span>Region</span>
                    <select value={platform} onChange={(event) => setPlatform(event.target.value)}>
                      {regionOptions.map((region) => (
                        <option key={region} value={region}>
                          {region.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="primary-action"
                    disabled={isSending}
                    onClick={() => {
                      void sendMessage("Review this game and give me the diagnosis.", {
                        consumerSource: "riot",
                        startNew: true,
                      });
                    }}
                    type="button"
                  >
                    Connect Riot ID
                  </button>
                </div>
              ) : (
                <button
                  className="secondary-button consumer-demo-button"
                  disabled={isSending}
                  onClick={() => {
                    void sendMessage("Review this demo game and give me the diagnosis.", {
                      consumerSource: "demo",
                      startNew: true,
                    });
                  }}
                  type="button"
                >
                  Review demo game
                </button>
              )}
            </section>
          ) : null}

          {viewMode === "dev" ? (
            <section
              className={`source-panel ${devPanel === "iteration" ? "iteration-tools" : "recall-tools"}`}
              aria-label="Developer review tools"
            >
              <div className="dev-mode-header">
                <div className="dev-mode-switch" role="group" aria-label="Developer tool mode">
                  {(Object.keys(devPanels) as DevPanel[]).map((panel) => (
                    <button
                      aria-pressed={devPanel === panel}
                      className={devPanel === panel ? "active" : ""}
                      key={panel}
                      onClick={() => setDevPanel(panel)}
                      type="button"
                    >
                      {devPanels[panel].label}
                    </button>
                  ))}
                </div>
                <p className="dev-mode-note">{activeDevPanel.description}</p>
              </div>

              {devPanel === "iteration" ? (
                <div className="dev-panel-body">
                  <div className="iteration-panel">
                    <div className="dev-control-bar">
                      <div className="mode-row" role="tablist" aria-label="Game source mode">
                        <button
                          className={mode === "demo" ? "mode active" : "mode"}
                          onClick={() => selectSourceMode("demo")}
                          type="button"
                        >
                          Demo
                        </button>
                        <button
                          className={mode === "cached" ? "mode active" : "mode"}
                          onClick={() => selectSourceMode("cached")}
                          type="button"
                        >
                          Cached
                        </button>
                        <button
                          className={mode === "riot" ? "mode active" : "mode"}
                          onClick={() => selectSourceMode("riot")}
                          type="button"
                        >
                          Riot ID
                        </button>
                      </div>

                      <label className="field dev-model-field">
                        <span>Model</span>
                        <select
                          value={modelOverride}
                          onChange={(event) => {
                            const nextModel = event.target.value;
                            if (isModelOverride(nextModel)) {
                              setModelOverride(nextModel);
                            }
                          }}
                        >
                          <option value="default">Engine default</option>
                          <option value="haiku">Haiku</option>
                          <option value="sonnet">Sonnet</option>
                        </select>
                      </label>

                      <div className="tier-toggle" role="group" aria-label="Coaching tier">
                        <button
                          aria-pressed={tier === 1}
                          className={tier === 1 ? "active" : ""}
                          onClick={() => setTier(1)}
                          type="button"
                        >
                          Tier 1
                        </button>
                        <button
                          aria-pressed={tier === 2}
                          className={tier === 2 ? "active" : ""}
                          onClick={() => setTier(2)}
                          type="button"
                        >
                          Tier 2
                        </button>
                      </div>
                    </div>

                    {mode === "cached" ? (
                      <div className="source-grid">
                        <label className="field">
                          <span>Cached match</span>
                          <select
                            value={selectedMatchId}
                            onChange={(event) => setSelectedMatchId(event.target.value)}
                          >
                            {matches.length === 0 ? <option value="">No cached matches</option> : null}
                            {matches.map((match) => (
                              <option key={match.match_id ?? "unknown"} value={match.match_id ?? ""}>
                                {describeMatch(match)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button className="secondary-button" onClick={() => void loadMatches()} type="button">
                          Refresh
                        </button>
                      </div>
                    ) : null}

                    {mode === "riot" ? (
                      <div className="source-grid riot-grid">
                        <label className="field">
                          <span>Game name</span>
                          <input
                            value={gameName}
                            onChange={(event) => setGameName(event.target.value)}
                            placeholder="Alvarez"
                          />
                        </label>
                        <label className="field short-field">
                          <span>Tag</span>
                          <input value={tagLine} onChange={(event) => setTagLine(event.target.value)} placeholder="stbc" />
                        </label>
                        <label className="field short-field">
                          <span>Region</span>
                          <select value={platform} onChange={(event) => setPlatform(event.target.value)}>
                            {regionOptions.map((region) => (
                              <option key={region} value={region}>
                                {region.toUpperCase()}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field short-field">
                          <span>Ranked game</span>
                          <input
                            min={1}
                            max={20}
                            onChange={(event) => setMatchIndex(Math.max(0, Number(event.target.value) - 1))}
                            type="number"
                            value={matchIndex + 1}
                          />
                        </label>
                      </div>
                    ) : null}

                    <div className="source-actions">
                      <button
                        className="primary-action"
                        disabled={isSending}
                        onClick={() => {
                          void sendMessage("Review this game and give me the diagnosis.", { startNew: true });
                        }}
                        type="button"
                      >
                        {mode === "riot" ? "Analyze ranked match" : "Review game"}
                      </button>
                      <span className="session-label">
                        {activeSession ? `Active: ${activeSession.label}` : "No active review"}
                      </span>
                    </div>

                    <div className="debug-strip" aria-label="Active review debug details">
                      <code>match_id: {debugValue(activeSession?.matchId)}</code>
                      <code>conversation_id: {debugValue(activeSession?.conversationId)}</code>
                      <code>tier: {tier}</code>
                      <code>model: {modelOverride}</code>
                    </div>

                    {matchesError ? <p className="inline-error">{matchesError}</p> : null}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
        </header>

        {isDevRecallPanel ? (
          <section
            className={`recall-workspace ${devPanel === "recall" ? "single-recall" : "ab-recall"}`}
            aria-label={devPanel === "recall" ? "Conversation recall" : "Conversation comparison"}
          >
            <div className="recall-columns">
              {activeRecallSlots.map((slot) =>
                renderRecallSlot(slot, devPanel === "recall" ? "Conversation ID" : conversationLabel(slot)),
              )}
            </div>
          </section>
        ) : (
          <>
            <section className="chat-panel" aria-label="Kochi chat">
              <VirtualChat
                isThinking={isSending}
                messages={messages}
                scrollContainerRef={chatScrollRef}
                viewMode={viewMode}
              />
            </section>

            <footer className="chat-footer">
              <form className="composer" onSubmit={handleSubmit}>
                <label className="sr-only" htmlFor="kochi-input">
                  What can Kochi assist you with today?
                </label>
                <div className="input-row">
                  <textarea
                    id="kochi-input"
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Ask a follow-up about the current review..."
                    rows={2}
                    value={draft}
                  />
                  <button aria-label="Send message" disabled={!canSend} type="submit">
                    <svg aria-hidden="true" className="send-icon" viewBox="0 0 24 24">
                      <path d="M5 12h12" />
                      <path d="m13 6 6 6-6 6" />
                    </svg>
                  </button>
                </div>
                {quotaMessage ? (
                  <p className="limit-note" aria-live="polite">
                    {quotaMessage}
                  </p>
                ) : null}
              </form>
            </footer>
          </>
        )}
      </main>
    </>
  );
}

function IntroOverlay() {
  return (
    <div className="intro-overlay" aria-hidden="true">
      <span className="intro-wordmark" data-text="Ask Kochi">
        Ask Kochi
      </span>
    </div>
  );
}

function SakuraLeaves() {
  return (
    <div className="sakura-field" aria-hidden="true">
      {sakuraLeaves.map((leaf, index) => (
        <span
          className="sakura-leaf"
          key={`sakura-leaf-${index}`}
          style={
            {
              "--leaf-delay": `${leaf.delay}s`,
              "--leaf-drift": `${leaf.drift}rem`,
              "--leaf-drift-end": `${leaf.drift * -1}rem`,
              "--leaf-duration": `${leaf.duration}s`,
              "--leaf-left": `${leaf.left}%`,
              "--leaf-rotate": `${leaf.rotate}deg`,
              "--leaf-size": `${leaf.size}rem`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
