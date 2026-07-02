import type { CachedMatch, ModelOverride, SourceMode, Tier } from "@/app/lib/chatTypes";
import { describeMatch, isModelOverride, regionOptions } from "@/app/lib/chatApi";
import type { ActiveSession } from "@/app/lib/chatTypes";

export interface SourceSelectorProps {
  mode: SourceMode;
  setMode: (mode: SourceMode) => void;
  matches: CachedMatch[];
  matchesError: string | null;
  selectedMatchId: string;
  setSelectedMatchId: (id: string) => void;
  gameName: string;
  setGameName: (value: string) => void;
  tagLine: string;
  setTagLine: (value: string) => void;
  platform: string;
  setPlatform: (value: string) => void;
  matchIndex: number;
  setMatchIndex: (index: number) => void;
  tier: Tier;
  setTier: (tier: Tier) => void;
  modelOverride: ModelOverride;
  setModelOverride: (model: ModelOverride) => void;
  isSending: boolean;
  activeSession: ActiveSession | null;
  onSendMessage: (message: string, options?: { startNew?: boolean }) => void;
  onLoadMatches: () => void;
}

export default function SourceSelector({
  mode,
  setMode,
  matches,
  matchesError,
  selectedMatchId,
  setSelectedMatchId,
  gameName,
  setGameName,
  tagLine,
  setTagLine,
  platform,
  setPlatform,
  matchIndex,
  setMatchIndex,
  tier,
  setTier,
  modelOverride,
  setModelOverride,
  isSending,
  activeSession,
  onSendMessage,
  onLoadMatches,
}: SourceSelectorProps) {
  function selectSourceMode(nextMode: SourceMode) {
    setMode(nextMode);
    if (nextMode === "cached" && matches.length === 0) {
      onLoadMatches();
    }
  }

  return (
    <div className="dev-panel-body">
      <div className="iteration-panel">
        <div className="dev-control-bar">
          <div className="mode-row" role="tablist" aria-label="Game source mode">
            <button
              className={`text-action mode-tab${mode === "demo" ? " active" : ""}`}
              onClick={() => selectSourceMode("demo")}
              type="button"
            >
              demo
            </button>
            <span className="tab-sep" aria-hidden="true">·</span>
            <button
              className={`text-action mode-tab${mode === "cached" ? " active" : ""}`}
              onClick={() => selectSourceMode("cached")}
              type="button"
            >
              cached
            </button>
            <span className="tab-sep" aria-hidden="true">·</span>
            <button
              className={`text-action mode-tab${mode === "riot" ? " active" : ""}`}
              onClick={() => selectSourceMode("riot")}
              type="button"
            >
              riot id
            </button>
          </div>

          <label className="field dev-model-field">
            <span>Model</span>
            <select
              value={modelOverride}
              onChange={(event) => {
                const nextModel = event.target.value;
                if (isModelOverride(nextModel)) {
                  setModelOverride(nextModel);
                }
              }}
            >
              <option value="default">Engine default</option>
              <option value="haiku">Haiku</option>
              <option value="sonnet">Sonnet</option>
            </select>
          </label>

          <div className="tier-toggle" role="group" aria-label="Coaching tier">
            <button
              aria-pressed={tier === 1}
              className={`text-action tier-tab${tier === 1 ? " active" : ""}`}
              onClick={() => setTier(1)}
              type="button"
            >
              t1
            </button>
            <span className="tab-sep" aria-hidden="true">·</span>
            <button
              aria-pressed={tier === 2}
              className={`text-action tier-tab${tier === 2 ? " active" : ""}`}
              onClick={() => setTier(2)}
              type="button"
            >
              t2
            </button>
          </div>
        </div>

        {mode === "cached" ? (
          <div className="source-grid">
            <label className="field">
              <span>Cached match</span>
              <select
                value={selectedMatchId}
                onChange={(event) => setSelectedMatchId(event.target.value)}
              >
                {matches.length === 0 ? <option value="">No cached matches</option> : null}
                {matches.map((match) => (
                  <option key={match.match_id ?? "unknown"} value={match.match_id ?? ""}>
                    {describeMatch(match)}
                  </option>
                ))}
              </select>
            </label>
            <button className="secondary-button" onClick={onLoadMatches} type="button">
              Refresh
            </button>
          </div>
        ) : null}

        {mode === "riot" ? (
          <div className="source-grid riot-grid">
            <label className="field">
              <span>Game name</span>
              <input
                value={gameName}
                onChange={(event) => setGameName(event.target.value)}
                placeholder="Alvarez"
              />
            </label>
            <label className="field short-field">
              <span>Tag</span>
              <input value={tagLine} onChange={(event) => setTagLine(event.target.value)} placeholder="stbc" />
            </label>
            <label className="field short-field">
              <span>Region</span>
              <select value={platform} onChange={(event) => setPlatform(event.target.value)}>
                {regionOptions.map((region) => (
                  <option key={region} value={region}>
                    {region.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="field short-field">
              <span>Ranked game</span>
              <input
                min={1}
                max={20}
                onChange={(event) => setMatchIndex(Math.max(0, Number(event.target.value) - 1))}
                type="number"
                value={matchIndex + 1}
              />
            </label>
          </div>
        ) : null}

        <div className="source-actions">
          <button
            className="primary-action"
            disabled={isSending}
            onClick={() => {
              onSendMessage("Review this game and give me the diagnosis.", { startNew: true });
            }}
            type="button"
          >
            {mode === "riot" ? "Analyze ranked match" : "Review game"}
          </button>
          <span className="session-label">
            {activeSession ? `Active: ${activeSession.label}` : "No active review"}
          </span>
        </div>

        <div className="debug-strip" aria-label="Active review debug details">
          <code>match_id: {activeSession?.matchId === null || activeSession?.matchId === undefined ? "null" : String(activeSession?.matchId)}</code>
          <code>conversation_id: {activeSession?.conversationId === null || activeSession?.conversationId === undefined ? "null" : String(activeSession?.conversationId)}</code>
          <code>tier: {tier}</code>
          <code>model: {modelOverride}</code>
        </div>

        {matchesError ? <p className="inline-error">{matchesError}</p> : null}
      </div>
    </div>
  );
}
