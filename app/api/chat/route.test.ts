import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

describe("POST /api/chat", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("passes the active conversation id through to the engine", async () => {
    vi.stubEnv("KOCHI_ENGINE_URL", "http://engine.test");
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          reply: "Stay on this same review.",
          source: "llm",
          match_id: "DEMO_kochi_yone_mid",
          conversation_id: 42,
        }),
        {
          headers: { "Content-Type": "application/json" },
          status: 200,
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: "What should I ask next?",
          history: [{ role: "assistant", content: "Earlier diagnosis." }],
          matchId: "DEMO_kochi_yone_mid",
          conversationId: 42,
          tier: 2,
          useDemoDigest: false,
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://engine.test/coach/ask",
      expect.objectContaining({ method: "POST" }),
    );

    const requestInit = fetchMock.mock.calls[0]?.[1];
    if (!requestInit) {
      throw new Error("Expected fetch to receive a RequestInit.");
    }

    expect(JSON.parse(String(requestInit.body))).toMatchObject({
      message: "What should I ask next?",
      match_id: "DEMO_kochi_yone_mid",
      conversation_id: 42,
      tier: 2,
      use_demo_digest: false,
    });
    await expect(response.json()).resolves.toMatchObject({
      conversationId: 42,
      matchId: "DEMO_kochi_yone_mid",
    });
  });

  it("rejects invalid conversation ids before calling the engine", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: "Continue",
          conversationId: 0,
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      error: "Invalid conversation id.",
    });
  });

  it("defaults invalid or missing tier values to tier 1", async () => {
    vi.stubEnv("KOCHI_ENGINE_URL", "http://engine.test");
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          reply: "Focused tier one response.",
          source: "llm",
          match_id: "DEMO_kochi_yone_mid",
          conversation_id: 7,
        }),
        {
          headers: { "Content-Type": "application/json" },
          status: 200,
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: "Review this game",
          tier: 99,
          useDemoDigest: true,
        }),
      }),
    );

    expect(response.status).toBe(200);
    const requestInit = fetchMock.mock.calls[0]?.[1];
    if (!requestInit) {
      throw new Error("Expected fetch to receive a RequestInit.");
    }

    expect(JSON.parse(String(requestInit.body))).toMatchObject({
      message: "Review this game",
      tier: 1,
      use_demo_digest: true,
    });
  });

  it("routes Riot ID analysis to the engine analyze endpoint", async () => {
    vi.stubEnv("KOCHI_ENGINE_URL", "http://engine.test");
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          reply: "Real match diagnosis.",
          source: "llm",
          match_id: "LA1_1234567890",
          conversation_id: 9,
        }),
        {
          headers: { "Content-Type": "application/json" },
          status: 200,
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: "Review this game",
          analyzeRiot: true,
          tier: 1,
          riot: {
            gameName: "Alvarez",
            tagLine: "#stbc",
            platform: "la1",
            index: 0,
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://engine.test/coach/analyze",
      expect.objectContaining({ method: "POST" }),
    );

    const requestInit = fetchMock.mock.calls[0]?.[1];
    if (!requestInit) {
      throw new Error("Expected fetch to receive a RequestInit.");
    }

    expect(JSON.parse(String(requestInit.body))).toMatchObject({
      game_name: "Alvarez",
      tag_line: "stbc",
      platform: "la1",
      index: 0,
      message: "Review this game",
      tier: 1,
    });
    await expect(response.json()).resolves.toMatchObject({
      conversationId: 9,
      matchId: "LA1_1234567890",
    });
  });

  it("passes the dev model override through and returns the used model", async () => {
    vi.stubEnv("KOCHI_ENGINE_URL", "http://engine.test");
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          reply: "Haiku diagnosis.",
          source: "llm",
          match_id: "DEMO_kochi_yone_mid",
          conversation_id: 11,
          model: "claude:claude-haiku-4-5-20251001",
        }),
        {
          headers: { "Content-Type": "application/json" },
          status: 200,
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: "Review this game",
          model: "haiku",
          tier: 2,
          useDemoDigest: true,
        }),
      }),
    );

    expect(response.status).toBe(200);
    const requestInit = fetchMock.mock.calls[0]?.[1];
    if (!requestInit) {
      throw new Error("Expected fetch to receive a RequestInit.");
    }

    expect(JSON.parse(String(requestInit.body))).toMatchObject({
      message: "Review this game",
      model: "haiku",
      tier: 2,
      use_demo_digest: true,
    });
    await expect(response.json()).resolves.toMatchObject({
      model: "claude:claude-haiku-4-5-20251001",
    });
  });

  it("returns engine quota 429 detail as a friendly quota reply", async () => {
    vi.stubEnv("KOCHI_ENGINE_URL", "http://engine.test");
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          detail: "You've hit today's limit of 25 coaching questions. It resets tomorrow.",
        }),
        {
          headers: { "Content-Type": "application/json" },
          status: 429,
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: "One more review?",
          useDemoDigest: true,
        }),
      }),
    );

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({
      reply: "You've hit today's limit of 25 coaching questions. It resets tomorrow.",
      source: "quota_limit",
      model: null,
    });
  });
});
