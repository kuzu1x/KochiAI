import type { ChatMessage, ConversationRecall, ModelOverride, RecallSlot, Tier, ViewMode } from "@/app/lib/chatTypes";
import { conversationTurnCount, debugValue, formatConversationTime, recallSlots } from "@/app/lib/chatApi";
import VirtualChat from "@/components/VirtualChat";

interface RecallPanelProps {
  recallInputs: Record<RecallSlot, string>;
  setRecallInputs: React.Dispatch<React.SetStateAction<Record<RecallSlot, string>>>;
  recallConversations: Record<RecallSlot, ConversationRecall | null>;
  recallMessages: Record<RecallSlot, ChatMessage[]>;
  recallDrafts: Record<RecallSlot, string>;
  setRecallDrafts: React.Dispatch<React.SetStateAction<Record<RecallSlot, string>>>;
  recallErrors: Record<RecallSlot, string | null>;
  recallLoading: Record<RecallSlot, boolean>;
  recallSending: Record<RecallSlot, boolean>;
  recallQuotaMessages: Record<RecallSlot, string | null>;
  onLoadConversation: (slot: RecallSlot) => void;
  onSendRecallMessage: (slot: RecallSlot) => void;
  onRecallComposerKeyDown: (slot: RecallSlot, event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}

export default function RecallPanel({
  recallInputs,
  setRecallInputs,
  recallConversations,
  recallMessages,
  recallDrafts,
  setRecallDrafts,
  recallErrors,
  recallLoading,
  recallSending,
  recallQuotaMessages,
  onLoadConversation,
  onSendRecallMessage,
  onRecallComposerKeyDown,
}: RecallPanelProps) {
  function renderRecallSlot(slot: RecallSlot, label: string) {
    const conversation = recallConversations[slot];
    const slotMessages = recallMessages[slot];
    const canContinue =
      Boolean(conversation) && recallDrafts[slot].trim().length > 0 && !recallSending[slot];
    const turnCount = slotMessages.length > 0 ? slotMessages.length : conversation?.messages.length ?? 0;

    return (
      <section className="recall-column" aria-label={label} key={slot}>
        <div className="recall-controls">
          <label className="field recall-id-field">
            <span>{label}</span>
            <input
              inputMode="numeric"
              onChange={(event) =>
                setRecallInputs((current) => ({
                  ...current,
                  [slot]: event.target.value,
                }))
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onLoadConversation(slot);
                }
              }}
              pattern="[0-9]*"
              placeholder="42"
              value={recallInputs[slot]}
            />
          </label>
          <button
            className="secondary-button recall-load"
            disabled={recallLoading[slot]}
            onClick={() => onLoadConversation(slot)}
            type="button"
          >
            {recallLoading[slot] ? "Loading" : "Load"}
          </button>
        </div>

        {recallErrors[slot] ? <p className="inline-error">{recallErrors[slot]}</p> : null}

        <div className="recall-chat-frame">
          {conversation ? (
            <div className="recall-summary">
              <div className="recall-meta">
                <code>conversation_id: {conversation.id}</code>
                <code>match_id: {debugValue(conversation.matchId)}</code>
                <span>{conversationTurnCount(turnCount)}</span>
                <span>{formatConversationTime(conversation.createdAt)}</span>
              </div>
            </div>
          ) : null}

          <div className="recall-chat-panel">
            {conversation && slotMessages.length > 0 ? (
              <VirtualChat
                isThinking={recallSending[slot]}
                messages={slotMessages}
                viewMode="dev"
              />
            ) : (
              <div className="recall-placeholder">
                <span>{conversation ? "No turns stored yet." : "Load a conversation ID."}</span>
              </div>
            )}
          </div>

          <form
            className="composer recall-composer"
            onSubmit={(event) => {
              event.preventDefault();
              onSendRecallMessage(slot);
            }}
          >
            <label className="sr-only" htmlFor={`recall-input-${slot}`}>
              Continue {label}
            </label>
            <div className="input-row recall-input-row">
              <textarea
                disabled={!conversation}
                id={`recall-input-${slot}`}
                onChange={(event) =>
                  setRecallDrafts((current) => ({
                    ...current,
                    [slot]: event.target.value,
                  }))
                }
                onKeyDown={(event) => onRecallComposerKeyDown(slot, event)}
                placeholder={
                  conversation ? "Ask a follow-up on this conversation..." : "Load a conversation first..."
                }
                rows={2}
                value={recallDrafts[slot]}
              />
              <button disabled={!canContinue} type="submit">
                <span>Continue</span>
                <svg aria-hidden="true" className="send-icon" viewBox="0 0 24 24">
                  <path d="M5 12h12" />
                  <path d="m13 6 6 6-6 6" />
                </svg>
              </button>
            </div>
            {recallQuotaMessages[slot] ? (
              <p className="limit-note" aria-live="polite">
                {recallQuotaMessages[slot]}
              </p>
            ) : null}
          </form>
        </div>
      </section>
    );
  }

  return (
    <div className="recall-columns">
      {recallSlots.map((slot) => renderRecallSlot(slot, "Conversation ID"))}
    </div>
  );
}
