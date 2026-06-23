"use client";

import { FormEvent, useMemo, useState } from "react";

type ChatMessage = {
  id: string;
  role: "assistant" | "user";
  content: string;
};

const starterMessages: ChatMessage[] = [
  {
    id: "welcome",
    role: "assistant",
    content:
      "Bring me a finished ranked match or ask what went wrong. I will keep it blunt, specific, and useful.",
  },
];

const promptChips = [
  "Analyze my last match",
  "Why did I die so much?",
  "Give me 3 fixes",
];

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>(starterMessages);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);

  const canSend = useMemo(() => draft.trim().length > 0 && !isSending, [draft, isSending]);

  async function sendMessage(message: string) {
    const cleanMessage = message.trim();

    if (cleanMessage.length === 0 || isSending) {
      return;
    }

    const userMessage: ChatMessage = {
      id: makeId("user"),
      role: "user",
      content: cleanMessage,
    };

    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setIsSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: cleanMessage }),
      });

      if (!response.ok) {
        throw new Error("Kochi could not answer.");
      }

      const data = (await response.json()) as { reply: string };
      const kochiMessage: ChatMessage = {
        id: makeId("assistant"),
        role: "assistant",
        content: data.reply,
      };

      setMessages((current) => [...current, kochiMessage]);
    } catch {
      const fallbackMessage: ChatMessage = {
        id: makeId("assistant-error"),
        role: "assistant",
        content: "I could not read that cleanly. Try asking for a match review, death review, or practice plan.",
      };

      setMessages((current) => [...current, fallbackMessage]);
    } finally {
      setIsSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  return (
    <main className="app-shell">
      <section className="hero" aria-labelledby="kochi-title">
        <div className="brand-mark" aria-hidden="true" />
        <p className="eyebrow">League coaching, post-game only</p>
        <h1 id="kochi-title">Ask Kochi</h1>
      </section>

      <section className="chat-panel" aria-label="Kochi chat">
        <div className="message-list" aria-live="polite">
          {messages.map((message) => (
            <article className={`message ${message.role}`} key={message.id}>
              <span className="message-author">{message.role === "assistant" ? "Kochi" : "You"}</span>
              <p>{message.content}</p>
            </article>
          ))}
          {isSending ? (
            <article className="message assistant pending">
              <span className="message-author">Kochi</span>
              <p>Reading the pattern...</p>
            </article>
          ) : null}
        </div>

        <div className="prompt-row" aria-label="Suggested prompts">
          {promptChips.map((prompt) => (
            <button
              className="chip"
              key={prompt}
              onClick={() => {
                void sendMessage(prompt);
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
              placeholder="Ask for a match review, death pattern, or practice plan..."
              rows={2}
              value={draft}
            />
            <button aria-label="Send message" disabled={!canSend} type="submit">
              Send
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
