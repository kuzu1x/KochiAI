import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import VirtualChat, { ChatMessage } from "../../components/VirtualChat";

function makeMessages(count: number): ChatMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `message-${index}`,
    role: index % 2 === 0 ? "assistant" : "user",
    content: `Message ${index}: review the same post-game pattern without rendering every row.`,
    source: "llm",
    matchId: "DEMO_kochi_yone_mid",
    conversationId: 123,
    model: "claude:claude-haiku-4-5-20251001",
  }));
}

describe("VirtualChat", () => {
  it("renders a virtual subset of a long message list", () => {
    const messages = makeMessages(200);
    const markup = renderToStaticMarkup(
      <VirtualChat messages={messages} viewportHeightForTest={360} viewMode="dev" />,
    );
    const renderedRows = markup.match(/data-chat-row=/g) ?? [];

    expect(renderedRows.length).toBeGreaterThan(0);
    expect(renderedRows.length).toBeLessThan(messages.length);
    expect(renderedRows.length).toBeLessThanOrEqual(30);
  });

  it("hides source, match, and conversation chrome in consumer mode", () => {
    const markup = renderToStaticMarkup(
      <VirtualChat messages={makeMessages(2)} viewportHeightForTest={360} viewMode="consumer" />,
    );

    expect(markup).not.toContain("conversation_id");
    expect(markup).not.toContain("match_id");
    expect(markup).not.toContain("claude:claude-haiku-4-5-20251001");
    expect(markup).not.toContain("source-badge");
  });

  it("shows the returned model in dev mode", () => {
    const markup = renderToStaticMarkup(
      <VirtualChat messages={makeMessages(1)} viewportHeightForTest={360} viewMode="dev" />,
    );

    expect(markup).toContain("model:");
    expect(markup).toContain("claude:claude-haiku-4-5-20251001");
  });

  it("renders assistant markdown as formatted chat content", () => {
    const messages: ChatMessage[] = [
      {
        id: "assistant-markdown",
        role: "assistant",
        content: "Fix **recall timing** first.\n\n- Crash the wave\n- Spend your gold\n\nBuy `control wards`.",
      },
    ];

    const markup = renderToStaticMarkup(
      <VirtualChat messages={messages} viewportHeightForTest={360} viewMode="consumer" />,
    );

    expect(markup).toContain("<strong>recall timing</strong>");
    expect(markup).toContain("<li>Crash the wave</li>");
    expect(markup).toContain("<code>control wards</code>");
    expect(markup).not.toContain("**recall timing**");
  });

  it("keeps player markdown-like text plain", () => {
    const messages: ChatMessage[] = [
      {
        id: "user-plain-text",
        role: "user",
        content: "I typed **this** literally.",
      },
    ];

    const markup = renderToStaticMarkup(
      <VirtualChat messages={messages} viewportHeightForTest={360} viewMode="consumer" />,
    );

    expect(markup).toContain("I typed **this** literally.");
    expect(markup).not.toContain("<strong>this</strong>");
  });
});
