// useChatSession — messages, draft, isSending, activeSession, send flow, quota
// Extracted from app/page.tsx (WEB-003)

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ActiveSession,
  CachedMatch,
  ChatMessage,
  ChatPayload,
  ChatResponse,
  ChatTurn,
  ConsumerSource,
  EngineSource,
  ModelOverride,
  SourceMode,
  Tier,
  ViewMode,
} from "@/app/lib/chatTypes";
import {
  parseStoredActiveSession,
  parseStoredMessages,
  activeSessionStorageKey,
  messagesStorageKey,
  viewModeStorageKey,
  introSeenStorageKey,
  introDurationMs,
} from "@/app/lib/chatStorage";
import {
  starterMessages,
  makeId,
  chatHistory,
  buildChatPayload,
  makeSession,
  sendChatMessage,
  isViewMode,
} from "@/app/lib/chatApi";

interface UseChatSessionArgs {
  viewMode: ViewMode;
  setViewMode: React.Dispatch<React.SetStateAction<ViewMode>>;
  cachedMatch: CachedMatch | undefined;
  mode: SourceMode;
  tier: Tier;
  modelOverride: ModelOverride;
  riotId: string;
  platform: string;
  selectedMatchId: string;
  gameName: string;
  tagLine: string;
  matchIndex: number;
}

interface UseChatSessionReturn {
  chatScrollRef: React.RefObject<HTMLDivElement | null>;
  messages: ChatMessage[];
  draft: string;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  isSending: boolean;
  activeSession: ActiveSession | null;
  setActiveSession: React.Dispatch<React.SetStateAction<ActiveSession | null>>;
  quotaMessage: string | null;
  showIntro: boolean;
  canSend: boolean;
  sendMessage: (
    message: string,
    options?: { consumerSource?: ConsumerSource; startNew?: boolean },
  ) => void;
  handleSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  handleComposerKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}

export function useChatSession(args: UseChatSessionArgs): UseChatSessionReturn {
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(starterMessages);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [quotaMessage, setQuotaMessage] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [hasLoadedLocalState, setHasLoadedLocalState] = useState(false);

  const { viewMode, setViewMode, mode, tier, modelOverride, riotId, platform, selectedMatchId, gameName, tagLine, matchIndex } = args;
  // We need the latest args for the send callback — use a ref
  const argsRef = useRef(args);
  argsRef.current = args;

  const canSend = useMemo(() => draft.trim().length > 0 && !isSending, [draft, isSending]);

  // Load from localStorage on mount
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

  // Persist viewMode
  useEffect(() => {
    if (!hasLoadedLocalState) return;
    window.localStorage.setItem(viewModeStorageKey, viewMode);
  }, [hasLoadedLocalState, viewMode]);

  // Persist activeSession
  useEffect(() => {
    if (!hasLoadedLocalState) return;
    if (activeSession) {
      window.localStorage.setItem(activeSessionStorageKey, JSON.stringify(activeSession));
    } else {
      window.localStorage.removeItem(activeSessionStorageKey);
    }
  }, [activeSession, hasLoadedLocalState]);

  // Persist messages
  useEffect(() => {
    if (!hasLoadedLocalState) return;
    window.localStorage.setItem(messagesStorageKey, JSON.stringify(messages.slice(-200)));
  }, [hasLoadedLocalState, messages]);

  // ── Send message ────────────────────────────────────────────────────────

  const sendMessage = useCallback(
    (
      message: string,
      options: { consumerSource?: ConsumerSource; startNew?: boolean } = {},
    ) => {
      const startNew = options.startNew ?? false;
      const sourceForRequest = options.consumerSource ?? argsRef.current.mode;
      const cleanMessage = message.trim();
      const { viewMode, mode, tier, modelOverride, riotId, platform, selectedMatchId, gameName, tagLine, matchIndex, cachedMatch } = argsRef.current;

      if (cleanMessage.length === 0 || isSending) return;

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

      const payloadOrError = buildChatPayload({
        message: cleanMessage,
        previousMessages,
        startNew,
        consumerSource: sourceForRequest as ConsumerSource,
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
      });

      if (typeof payloadOrError === "string") {
        setMessages((current) => [
          ...current,
          {
            id: makeId("assistant-error"),
            role: "assistant",
            source: "engine_error",
            content: payloadOrError,
          },
        ]);
        setIsSending(false);
        return;
      }

      const payload = payloadOrError;

      sendChatMessage(payload).then(({ response, error, status }) => {
        if (status === 429) {
          const limitMessage =
            response?.reply ?? response?.error ?? "You've hit today's limit. It resets tomorrow.";
          setQuotaMessage("Daily limit reached. It resets tomorrow.");
          setMessages((current) => [
            ...current,
            {
              id: makeId("assistant-limit"),
              role: "assistant",
              source: "quota_limit",
              content: limitMessage,
              model: response?.model ?? null,
            },
          ]);
          setIsSending(false);
          return;
        }

        if (!response || !response.reply) {
          setQuotaMessage(null);
          setMessages((current) => [
            ...current,
            {
              id: makeId("assistant-error"),
              role: "assistant",
              source: "engine_error",
              content: "Kochi hit a snag, try again.",
              error: error ?? "Kochi could not answer.",
            },
          ]);
          setIsSending(false);
          return;
        }

        setQuotaMessage(null);
        const reply = response.reply;
        const matchId = response.matchId ?? payload.matchId ?? null;
        const conversationId = response.conversationId ?? payload.conversationId ?? null;
        const source = response.source === "web_mock" ? "engine_error" : response.source;
        const model = response.model ?? null;
        const nextSession =
          startNew || !activeSession
            ? makeSession({
                matchId,
                conversationId,
                payload,
                mode,
                selectedMatchId,
                cachedMatch,
                gameName,
                tagLine,
                matchIndex,
              })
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
        setIsSending(false);
      });
    },
    [messages, isSending, activeSession],
  );

  // ── Form handlers ───────────────────────────────────────────────────────

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      sendMessage(draft);
    },
    [draft, sendMessage],
  );

  const handleComposerKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) return;
      event.preventDefault();
      if (canSend) {
        sendMessage(draft);
      }
    },
    [canSend, draft, sendMessage],
  );

  return {
    chatScrollRef,
    messages,
    draft,
    setDraft,
    isSending,
    activeSession,
    setActiveSession,
    quotaMessage,
    showIntro,
    canSend,
    sendMessage,
    handleSubmit,
    handleComposerKeyDown,
  };
}
