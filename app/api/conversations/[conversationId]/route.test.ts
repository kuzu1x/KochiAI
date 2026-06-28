import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

describe("GET /api/conversations/[conversationId]", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("proxies a conversation lookup by id", async () => {
    vi.stubEnv("KOCHI_ENGINE_URL", "http://engine.test");
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          id: 42,
          puuid: "demo-puuid",
          match_id: "DEMO_kochi_yone_mid",
          created_at: "2026-06-28T21:00:00Z",
          messages: [
            {
              id: 1,
              role: "user",
              content: "Review this game.",
              created_at: "2026-06-28T21:00:01Z",
            },
            {
              id: 2,
              role: "assistant",
              content: "You died after kills.",
              created_at: "2026-06-28T21:00:02Z",
            },
          ],
        }),
        {
          headers: { "Content-Type": "application/json" },
          status: 200,
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(new Request("http://localhost/api/conversations/42"), {
      params: Promise.resolve({ conversationId: "42" }),
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://engine.test/conversations/42",
      expect.objectContaining({ cache: "no-store" }),
    );
    await expect(response.json()).resolves.toMatchObject({
      id: 42,
      matchId: "DEMO_kochi_yone_mid",
      messages: [
        { role: "user", content: "Review this game." },
        { role: "assistant", content: "You died after kills." },
      ],
    });
  });

  it("rejects invalid conversation ids before calling the engine", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(new Request("http://localhost/api/conversations/nope"), {
      params: Promise.resolve({ conversationId: "nope" }),
    });

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      error: "Invalid conversation id.",
    });
  });

  it("passes through engine lookup errors", async () => {
    vi.stubEnv("KOCHI_ENGINE_URL", "http://engine.test");
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      return new Response(JSON.stringify({ detail: "Conversation 9 was not found." }), {
        headers: { "Content-Type": "application/json" },
        status: 404,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(new Request("http://localhost/api/conversations/9"), {
      params: Promise.resolve({ conversationId: "9" }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "Conversation 9 was not found.",
    });
  });
});
