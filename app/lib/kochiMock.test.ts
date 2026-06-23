import { describe, expect, it } from "vitest";
import { detectIntent, generateKochiReply } from "./kochiMock";

describe("kochi mock coach", () => {
  it("keeps live-game requests out of scope", () => {
    expect(detectIntent("can you help with my live game")).toBe("post_game_boundary");
    expect(generateKochiReply("current game advice")).toContain("completed ranked games");
  });

  it("prioritizes a small practice plan", () => {
    const reply = generateKochiReply("give me a practice plan");

    expect(reply).toContain("three things only");
    expect(reply).toContain("After every kill");
  });
});
