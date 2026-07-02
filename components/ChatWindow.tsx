import { type RefObject } from "react";
import VirtualChat from "@/components/VirtualChat";
import type { ChatMessage, ViewMode } from "@/app/lib/chatTypes";

interface ChatWindowProps {
  messages: ChatMessage[];
  isThinking: boolean;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  viewMode: ViewMode;
}

export default function ChatWindow({ messages, isThinking, scrollContainerRef, viewMode }: ChatWindowProps) {
  return (
    <section className="chat-panel" aria-label="Kochi chat">
      <VirtualChat
        isThinking={isThinking}
        messages={messages}
        scrollContainerRef={scrollContainerRef}
        viewMode={viewMode}
      />
    </section>
  );
}
