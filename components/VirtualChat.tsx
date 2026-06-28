"use client";

import React, {
  MutableRefObject,
  RefCallback,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import {
  ListChildComponentProps,
  ListOnItemsRenderedProps,
  ListOnScrollProps,
  VariableSizeList,
} from "react-window";
import remarkGfm from "remark-gfm";

export type ViewMode = "consumer" | "dev";
export type ChatRole = "assistant" | "user";
export type EngineSource = "llm" | "local_fallback" | "engine_error" | "quota_limit";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  source?: EngineSource;
  matchId?: string | null;
  conversationId?: number | null;
  model?: string | null;
  error?: string;
  isPending?: boolean;
};

type VirtualChatProps = {
  messages: ChatMessage[];
  viewMode: ViewMode;
  scrollContainerRef?: MutableRefObject<HTMLDivElement | null>;
  isThinking?: boolean;
  onReachTop?: () => void;
  viewportHeightForTest?: number;
};

type RowData = {
  messages: ChatMessage[];
  setMeasuredHeight: (index: number, messageId: string, height: number) => void;
  viewMode: ViewMode;
};

const bottomThresholdPx = 30;
const defaultViewportHeight = 520;
const heightEstimateCache = new Map<string, number>();
const markdownAllowedElements = [
  "a",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "li",
  "ol",
  "p",
  "pre",
  "strong",
  "ul",
];
const markdownComponents: Components = {
  a({ children, href }) {
    return (
      <a href={href} rel="noreferrer" target="_blank">
        {children}
      </a>
    );
  },
};

export function estimateRowHeight(message: ChatMessage, viewMode: ViewMode) {
  const cacheKey = [
    viewMode,
    message.id,
    message.role,
    message.content.length,
    message.source ?? "",
    message.matchId ?? "",
    message.conversationId ?? "",
    message.model === undefined ? "" : message.model ?? "null",
    message.error ?? "",
    message.isPending ? "pending" : "",
  ].join(":");

  const cached = heightEstimateCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const displayContent = viewMode === "dev" && message.error ? message.error : message.content;
  const paragraphs = messageParagraphs(displayContent);
  const charactersPerLine = viewMode === "dev" ? 78 : 68;
  const lineCount = paragraphs.reduce(
    (total, paragraph) => total + Math.max(1, Math.ceil(paragraph.length / charactersPerLine)),
    0,
  );
  const paragraphGap = Math.max(0, paragraphs.length - 1) * 12;
  const debugRows = viewMode === "dev" && hasDebugChrome(message) ? 30 : 0;
  const pendingRows = message.isPending ? 56 : 0;
  const estimated = Math.max(82, 48 + lineCount * 24 + paragraphGap + debugRows + pendingRows);

  heightEstimateCache.set(cacheKey, estimated);
  return estimated;
}

export default function VirtualChat({
  messages,
  viewMode,
  scrollContainerRef,
  isThinking = false,
  onReachTop,
  viewportHeightForTest,
}: VirtualChatProps) {
  const listRef = useRef<VariableSizeList<RowData> | null>(null);
  const outerRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const measuredHeightsRef = useRef(new Map<string, number>());
  const isAtBottomRef = useRef(true);
  const [hasUnreadMessage, setHasUnreadMessage] = useState(false);
  const [viewportHeight, setViewportHeight] = useState(viewportHeightForTest ?? defaultViewportHeight);

  const displayMessages = useMemo(() => {
    if (!isThinking) {
      return messages;
    }

    return [
      ...messages,
      {
        id: "kochi-thinking",
        role: "assistant",
        content: "",
        isPending: true,
      } satisfies ChatMessage,
    ];
  }, [isThinking, messages]);

  useLayoutEffect(() => {
    if (!shellRef.current || viewportHeightForTest) {
      return;
    }

    const updateHeight = () => {
      if (shellRef.current) {
        setViewportHeight(Math.max(240, shellRef.current.getBoundingClientRect().height));
      }
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(shellRef.current);
    return () => observer.disconnect();
  }, [viewportHeightForTest]);

  useEffect(() => {
    listRef.current?.resetAfterIndex(0, false);
  }, [viewMode]);

  useEffect(() => {
    if (displayMessages.length === 0) {
      return;
    }

    window.requestAnimationFrame(() => {
      if (isAtBottomRef.current) {
        listRef.current?.scrollToItem(displayMessages.length - 1, "end");
        setHasUnreadMessage(false);
      } else {
        setHasUnreadMessage(true);
      }
    });
  }, [displayMessages.length]);

  const setOuterRef = useCallback<RefCallback<HTMLDivElement>>(
    (element) => {
      outerRef.current = element;
      if (scrollContainerRef) {
        scrollContainerRef.current = element;
      }
    },
    [scrollContainerRef],
  );

  const getItemSize = useCallback(
    (index: number) => {
      const message = displayMessages[index];
      if (!message) {
        return 0;
      }

      return measuredHeightsRef.current.get(message.id) ?? estimateRowHeight(message, viewMode);
    },
    [displayMessages, viewMode],
  );

  const setMeasuredHeight = useCallback((index: number, messageId: string, height: number) => {
    const current = measuredHeightsRef.current.get(messageId);
    if (current && Math.abs(current - height) < 2) {
      return;
    }

    measuredHeightsRef.current.set(messageId, height);
    listRef.current?.resetAfterIndex(index, false);
  }, []);

  const handleScroll = useCallback((event: ListOnScrollProps) => {
    const element = outerRef.current;
    if (!element) {
      return;
    }

    const isAtBottom =
      event.scrollOffset + element.clientHeight >= element.scrollHeight - bottomThresholdPx;
    isAtBottomRef.current = isAtBottom;
    if (isAtBottom) {
      setHasUnreadMessage(false);
    }
  }, []);

  const handleItemsRendered = useCallback(
    (event: ListOnItemsRenderedProps) => {
      if (event.visibleStartIndex <= 5) {
        onReachTop?.();
      }
    },
    [onReachTop],
  );

  const jumpToBottom = () => {
    isAtBottomRef.current = true;
    listRef.current?.scrollToItem(displayMessages.length - 1, "end");
    setHasUnreadMessage(false);
  };

  return (
    <div className="virtual-chat-shell" ref={shellRef}>
      <VariableSizeList
        className="virtual-chat-list"
        height={viewportHeight}
        itemCount={displayMessages.length}
        itemData={{
          messages: displayMessages,
          setMeasuredHeight,
          viewMode,
        }}
        itemKey={(index, data) => data.messages[index]?.id ?? index}
        itemSize={getItemSize}
        onItemsRendered={handleItemsRendered}
        onScroll={handleScroll}
        outerRef={setOuterRef}
        overscanCount={8}
        ref={listRef}
        width="100%"
      >
        {VirtualChatRow}
      </VariableSizeList>

      {hasUnreadMessage ? (
        <button className="new-message-toast" onClick={jumpToBottom} type="button">
          New message - click to jump
        </button>
      ) : null}
    </div>
  );
}

function VirtualChatRow({ data, index, style }: ListChildComponentProps<RowData>) {
  const message = data.messages[index];
  const rowRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const element = rowRef.current;
    if (!element || !message) {
      return;
    }

    data.setMeasuredHeight(index, message.id, Math.ceil(element.getBoundingClientRect().height) + 16);
  }, [data, index, message]);

  if (!message) {
    return null;
  }

  return (
    <div className="virtual-chat-row" data-chat-row={message.id} style={style}>
      <div className={`virtual-chat-row-inner ${message.role}`} ref={rowRef}>
        <MessageBubble message={message} viewMode={data.viewMode} />
      </div>
    </div>
  );
}

function MessageBubble({ message, viewMode }: { message: ChatMessage; viewMode: ViewMode }) {
  const displayContent = viewMode === "dev" && message.error ? message.error : message.content;
  const showDebug = viewMode === "dev" && hasDebugChrome(message);
  const renderMarkdown = message.role === "assistant" && !(viewMode === "dev" && message.error);

  return (
    <article className={`chat-bubble message ${message.role}${message.isPending ? " pending" : ""}`}>
      <span className="message-author">
        {message.role === "assistant" ? "Kochi" : "You"}
        {viewMode === "dev" && message.source ? (
          <span className={`dev-badge source-badge ${message.source}`}>{message.source}</span>
        ) : null}
      </span>

      {message.isPending ? (
        <>
          <div className="thinking-loader" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <span className="sr-only">Kochi is thinking</span>
        </>
      ) : (
        <div className={`message-body ${renderMarkdown ? "markdown-content" : "plain-text"}`}>
          {renderMarkdown ? (
            <ReactMarkdown
              allowedElements={markdownAllowedElements}
              components={markdownComponents}
              remarkPlugins={[remarkGfm]}
              skipHtml
            >
              {displayContent}
            </ReactMarkdown>
          ) : (
            messageParagraphs(displayContent).map((paragraph, paragraphIndex) => (
              <p key={`${message.id}-paragraph-${paragraphIndex}`}>{paragraph}</p>
            ))
          )}
        </div>
      )}

      {showDebug ? (
        <div className="message-meta">
          <code>match_id: {debugValue(message.matchId)}</code>
          <code>conversation_id: {debugValue(message.conversationId)}</code>
          {message.model !== undefined ? <code>model: {debugValue(message.model)}</code> : null}
        </div>
      ) : null}
    </article>
  );
}

function hasDebugChrome(message: ChatMessage) {
  return (
    message.source !== undefined ||
    message.matchId !== undefined ||
    message.conversationId !== undefined ||
    message.model !== undefined ||
    Boolean(message.error)
  );
}

function messageParagraphs(content: string) {
  const paragraphs = content
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return paragraphs.length > 0 ? paragraphs : [content];
}

function debugValue(value: string | number | null | undefined) {
  return value === null || value === undefined || value === "" ? "null" : String(value);
}
