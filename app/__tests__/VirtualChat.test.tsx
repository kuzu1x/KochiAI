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
});
