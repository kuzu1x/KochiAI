"use client";

import VirtualChat from "@/components/VirtualChat";
import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

type ChatRole = "assistant" | "user";
type SourceMode = "demo" | "cached" | "riot";
type ViewMode = "consumer" | "dev";
type EngineSource = "llm" | "local_fallback" | "engine_error";

type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  source?: EngineSource;
  matchId?: string | null;
  conversationId?: number | null;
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
};

const viewModeStorageKey = "kochi:view-mode";
const activeSessionStorageKey = "kochi:active-session";

const starterMessages: ChatMessage[] = [
  {
    id: "welcome",
    role: "assistant",
    content:
      "Ask for the review when you're ready. I'll keep it focused: what actually cost the game, and the one fix worth practicing next.",
  },
];

const promptChips = [
  "Review this game",
  "Why did I die so much?",
  "What is the one fix?",
];

const regionOptions = ["la1", "na1", "euw1", "eun1", "br1", "kr", "jp1", "la2"];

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
  const [viewMode, setViewMode] = useState<ViewMode>("consumer");
  const [hasLoadedLocalState, setHasLoadedLocalState] = useState(false);

  const canSend = useMemo(() => draft.trim().length > 0 && !isSending, [draft, isSending]);
  const cachedMatch = matches.find((match) => match.match_id === selectedMatchId);

  useEffect(() => {
    setViewMode((current) => {
      const stored = window.localStorage.getItem(viewModeStorageKey);
      return isViewMode(stored) ? stored : current;
    });
    setActiveSession(parseStoredActiveSession(window.localStorage.getItem(activeSessionStorageKey)));
    setHasLoadedLocalState(true);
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

  async function sendMessage(message: string, startNew = false) {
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
      const payload = buildChatPayload(cleanMessage, previousMessages, startNew);
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as ChatResponse;

      if (!response.ok || !data.reply) {
        throw new Error(data.error ?? "Kochi could not answer.");
      }

      const reply = data.reply;
      const matchId = data.matchId ?? payload.matchId ?? null;
      const conversationId = data.conversationId ?? payload.conversationId ?? null;
      const source = data.source === "web_mock" ? "engine_error" : data.source;
      const nextSession =
        startNew || !activeSession
          ? makeSession(matchId, conversationId)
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
        },
      ]);
    } catch (error) {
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

  function buildChatPayload(message: string, previousMessages: ChatMessage[], startNew: boolean): ChatPayload {
    if (!startNew && activeSession) {
      const payload: ChatPayload = {
        message,
        history: chatHistory(previousMessages),
      };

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
      return {
        message,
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
        useDemoDigest: false,
      };
    }

    if (mode === "riot") {
      return {
        message,
        analyzeRiot: true,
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
      useDemoDigest: true,
    };
  }

  function makeSession(matchId: string | null | undefined, conversationId: number | null | undefined): ActiveSession {
    if (viewMode === "consumer" || mode === "demo") {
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
    void sendMessage(draft, false);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) {
      return;
    }

    event.preventDefault();
    if (canSend) {
      void sendMessage(draft, false);
    }
  }

  function resetConversation(nextMode: SourceMode) {
    setMode(nextMode);
    setMessages(starterMessages);
    setActiveSession(null);
    setDraft("");
  }

  const appClassName = `app-shell ${viewMode === "consumer" ? "consumer-shell" : "dev-shell"}`;

  return (
    <main className={appClassName}>
      <header className="app-header">
        <section className="hero" aria-labelledby="kochi-title">
          <div className="brand-mark" aria-hidden="true" />
          <div className="hero-content">
            <div className="title-stack">
              <p className="eyebrow">League coaching, post-game only</p>
              <h1 id="kochi-title">Ask Kochi</h1>
            </div>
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
        </section>

        {viewMode === "dev" ? (
          <section className="source-panel" aria-label="Game source">
            <div className="mode-row" role="tablist" aria-label="Game source mode">
              <button
                className={mode === "demo" ? "mode active" : "mode"}
                onClick={() => resetConversation("demo")}
                type="button"
              >
                Demo
              </button>
              <button
                className={mode === "cached" ? "mode active" : "mode"}
                onClick={() => resetConversation("cached")}
                type="button"
              >
                Cached
              </button>
              <button
                className={mode === "riot" ? "mode active" : "mode"}
                onClick={() => resetConversation("riot")}
                type="button"
              >
                Riot ID
              </button>
            </div>

            {mode === "cached" ? (
              <div className="source-grid">
                <label className="field">
                  <span>Cached match</span>
                  <select value={selectedMatchId} onChange={(event) => setSelectedMatchId(event.target.value)}>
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
                  <input value={gameName} onChange={(event) => setGameName(event.target.value)} placeholder="Alvarez" />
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
                  void sendMessage("Review this game and give me the diagnosis.", true);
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
            </div>

            {matchesError ? <p className="inline-error">{matchesError}</p> : null}
          </section>
        ) : null}
      </header>

      <section className="chat-panel" aria-label="Kochi chat">
        <VirtualChat
          isThinking={isSending}
          messages={messages}
          scrollContainerRef={chatScrollRef}
          viewMode={viewMode}
        />
      </section>

      <footer className="chat-footer">
        <div className="prompt-row" aria-label="Suggested prompts">
          {promptChips.map((prompt) => (
            <button
              className="chip"
              disabled={isSending}
              key={prompt}
              onClick={() => {
                void sendMessage(prompt, prompt === "Review this game");
              }}
              type="button"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form className="composer" onSubmit={handleSubmit}>
          <label htmlFor="kochi-input">What can Kochi assist you with today?</label>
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
              Send
            </button>
          </div>
        </form>
      </footer>
    </main>
  );
}
