// useRecall — recall A/B slot state block (inputs, conversations, messages,
// drafts, errors, loading, sending, quota per slot)
// Extracted from app/page.tsx (WEB-003)

import { useCallback, useRef, useState } from "react";
import type {
  ChatMessage,
  ChatPayload,
  ConversationRecall,
  ModelOverride,
  RecallSlot,
  Tier,
  ViewMode,
} from "@/app/lib/chatTypes";
import {
  parseConversationRecall,
} from "@/app/lib/chatStorage";
import {
  makeId,
  chatHistory,
  recallMessagesFromConversation,
  apiErrorMessage,
  sendChatMessage,
} from "@/app/lib/chatApi";

interface UseRecallArgs {
  tier: Tier;
  modelOverride: ModelOverride;
  viewMode: ViewMode;
}

interface RecallSlotState {
  inputs: Record<RecallSlot, string>;
  conversations: Record<RecallSlot, ConversationRecall | null>;
  messages: Record<RecallSlot, ChatMessage[]>;
  drafts: Record<RecallSlot, string>;
  errors: Record<RecallSlot, string | null>;
  loading: Record<RecallSlot, boolean>;
  sending: Record<RecallSlot, boolean>;
  quotaMessages: Record<RecallSlot, string | null>;
}

interface UseRecallReturn extends RecallSlotState {
  setInputs: React.Dispatch<React.SetStateAction<Record<RecallSlot, string>>>;
  setDrafts: React.Dispatch<React.SetStateAction<Record<RecallSlot, string>>>;
  loadConversation: (slot: RecallSlot) => void;
  sendRecallMessage: (slot: RecallSlot) => void;
  handleRecallComposerKeyDown: (
    slot: RecallSlot,
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => void;
}

function defaultSlotState(): RecallSlotState {
  return {
    inputs: { left: "", right: "" },
    conversations: { left: null, right: null },
    messages: { left: [], right: [] },
    drafts: { left: "", right: "" },
    errors: { left: null, right: null },
    loading: { left: false, right: false },
    sending: { left: false, right: false },
    quotaMessages: { left: null, right: null },
  };
}

export function useRecall(args: UseRecallArgs): UseRecallReturn {
  const [state, setState] = useState<RecallSlotState>(defaultSlotState);
  const argsRef = useRef(args);
  argsRef.current = args;

  const loadConversation = useCallback((slot: RecallSlot) => {
    const conversationId = state.inputs[slot].trim();

    if (!/^[1-9]\d*$/.test(conversationId)) {
      setState((current) => ({
        ...current,
        errors: { ...current.errors, [slot]: "Enter a valid conversation ID." },
      }));
      return;
    }

    setState((current) => ({
      ...current,
      loading: { ...current.loading, [slot]: true },
      errors: { ...current.errors, [slot]: null },
    }));

    fetch(`/api/conversations/${conversationId}`, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as unknown;
        if (!response.ok) {
          throw new Error(apiErrorMessage(data, "Could not load that conversation."));
        }
        return data;
      })
      .then((data) => {
        const conversation = parseConversationRecall(data);
        if (!conversation) {
          throw new Error("Conversation response was not readable.");
        }
        return conversation;
      })
      .then((conversation) => {
        setState((current) => ({
          ...current,
          conversations: { ...current.conversations, [slot]: conversation },
          messages: {
            ...current.messages,
            [slot]: recallMessagesFromConversation(conversation),
          },
          inputs: { ...current.inputs, [slot]: String(conversation.id) },
          drafts: { ...current.drafts, [slot]: "" },
          quotaMessages: { ...current.quotaMessages, [slot]: null },
          errors: { ...current.errors, [slot]: null },
        }));
      })
      .catch((error) => {
        setState((current) => ({
          ...current,
          conversations: { ...current.conversations, [slot]: null },
          messages: { ...current.messages, [slot]: [] },
          quotaMessages: { ...current.quotaMessages, [slot]: null },
          errors: {
            ...current.errors,
            [slot]: error instanceof Error ? error.message : "Could not load that conversation.",
          },
        }));
      })
      .finally(() => {
        setState((current) => ({
          ...current,
          loading: { ...current.loading, [slot]: false },
        }));
      });
  }, [state.inputs]);

  const sendRecallMessage = useCallback(
    (slot: RecallSlot) => {
      const conversation = state.conversations[slot];
      const cleanMessage = state.drafts[slot].trim();

      if (!conversation || cleanMessage.length === 0 || state.sending[slot]) return;

      const previousMessages =
        state.messages[slot].length > 0
          ? state.messages[slot]
          : recallMessagesFromConversation(conversation);

      const userMessage: ChatMessage = {
        id: makeId(`recall-${slot}-user`),
        role: "user",
        content: cleanMessage,
        matchId: conversation.matchId,
        conversationId: conversation.id,
      };

      setState((current) => ({
        ...current,
        messages: { ...current.messages, [slot]: [...previousMessages, userMessage] },
        drafts: { ...current.drafts, [slot]: "" },
        sending: { ...current.sending, [slot]: true },
      }));

      const { tier, modelOverride, viewMode } = argsRef.current;
      const activeModel = modelOverride !== "default" ? modelOverride : undefined;
      const activeTier = viewMode === "dev" ? tier : 1;

      const payload: ChatPayload = {
        message: cleanMessage,
        history: chatHistory(previousMessages),
        conversationId: conversation.id,
        tier: activeTier as Tier,
      };
      if (activeModel) {
        payload.model = activeModel;
      }

      if (conversation.matchId === null || conversation.matchId.startsWith("DEMO_")) {
        payload.useDemoDigest = true;
      } else {
        payload.matchId = conversation.matchId;
        payload.useDemoDigest = false;
      }

      sendChatMessage(payload).then(({ response, error, status }) => {
        if (status === 429) {
          const limitMessage =
            response?.reply ?? response?.error ?? "You've hit today's limit. It resets tomorrow.";
          setState((current) => ({
            ...current,
            quotaMessages: { ...current.quotaMessages, [slot]: "Daily limit reached. It resets tomorrow." },
            messages: {
              ...current.messages,
              [slot]: [
                ...current.messages[slot],
                {
                  id: makeId(`recall-${slot}-limit`),
                  role: "assistant",
                  source: "quota_limit",
                  content: limitMessage,
                  matchId: response?.matchId ?? conversation.matchId,
                  conversationId: response?.conversationId ?? conversation.id,
                  model: response?.model ?? null,
                },
              ],
            },
            sending: { ...current.sending, [slot]: false },
          }));
          return;
        }

        if (!response || !response.reply) {
          setState((current) => ({
            ...current,
            quotaMessages: { ...current.quotaMessages, [slot]: null },
            messages: {
              ...current.messages,
              [slot]: [
                ...current.messages[slot],
                {
                  id: makeId(`recall-${slot}-error`),
                  role: "assistant",
                  source: "engine_error",
                  content: "Kochi hit a snag, try again.",
                  conversationId: conversation.id,
                  matchId: conversation.matchId,
                  error: error ?? "Kochi could not answer.",
                },
              ],
            },
            sending: { ...current.sending, [slot]: false },
          }));
          return;
        }

        const matchId = response.matchId ?? conversation.matchId;
        const conversationId = response.conversationId ?? conversation.id;
        const source = response.source === "web_mock" ? "engine_error" : response.source;

        setState((current) => {
          const currentConversation = current.conversations[slot];
          return {
            ...current,
            quotaMessages: { ...current.quotaMessages, [slot]: null },
            conversations: currentConversation
              ? {
                  ...current.conversations,
                  [slot]: { ...currentConversation, matchId },
                }
              : current.conversations,
            messages: {
              ...current.messages,
              [slot]: [
                ...current.messages[slot],
                {
                  id: makeId(`recall-${slot}-assistant`),
                  role: "assistant",
                  content: response.reply!,
                  source,
                  matchId,
                  conversationId,
                  model: response.model ?? null,
                },
              ],
            },
            sending: { ...current.sending, [slot]: false },
          };
        });
      });
    },
    [state.conversations, state.drafts, state.sending, state.messages],
  );

  const handleRecallComposerKeyDown = useCallback(
    (slot: RecallSlot, event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) return;
      event.preventDefault();
      if (state.conversations[slot] && state.drafts[slot].trim().length > 0 && !state.sending[slot]) {
        sendRecallMessage(slot);
      }
    },
    [state.conversations, state.drafts, state.sending, sendRecallMessage],
  );

  return {
    inputs: state.inputs,
    setInputs: (v) => setState((current) => ({ ...current, inputs: typeof v === "function" ? v(current.inputs) : v })),
    conversations: state.conversations,
    messages: state.messages,
    drafts: state.drafts,
    setDrafts: (v) => setState((current) => ({ ...current, drafts: typeof v === "function" ? v(current.drafts) : v })),
    errors: state.errors,
    loading: state.loading,
    sending: state.sending,
    quotaMessages: state.quotaMessages,
    loadConversation,
    sendRecallMessage,
    handleRecallComposerKeyDown,
  };
}
