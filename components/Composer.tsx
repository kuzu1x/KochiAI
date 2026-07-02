interface ComposerProps {
  draft: string;
  setDraft: (value: string) => void;
  canSend: boolean;
  isSending: boolean;
  quotaMessage: string | null;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  sendLabel?: string;
}

export default function Composer({
  draft,
  setDraft,
  canSend,
  isSending,
  quotaMessage,
  onSubmit,
  onKeyDown,
  placeholder = "Ask a follow-up about the current review...",
  sendLabel = "Send message",
}: ComposerProps) {
  return (
    <form className="composer" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor="kochi-input">
        {placeholder}
      </label>
      <div className="input-row">
        <textarea
          id="kochi-input"
          disabled={isSending}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={2}
          value={draft}
        />
        <button aria-label={sendLabel} disabled={!canSend} type="submit">
          <svg aria-hidden="true" className="send-icon" viewBox="0 0 24 24">
            <path d="M5 12h12" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </button>
      </div>
      {quotaMessage ? (
        <p className="limit-note" aria-live="polite">
          {quotaMessage}
        </p>
      ) : null}
    </form>
  );
}
