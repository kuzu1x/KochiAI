import type { ConsumerSource } from "@/app/lib/chatTypes";

interface ConsumerSourcePickerProps {
  consumerSource: ConsumerSource;
  setConsumerSource: (source: ConsumerSource) => void;
  riotId: string;
  setRiotId: (value: string) => void;
  platform: string;
  setPlatform: (value: string) => void;
  isSending: boolean;
  onSendMessage: (message: string, options: { consumerSource: ConsumerSource; startNew: boolean }) => void;
}

const regionOptions = ["la1", "na1", "euw1", "eun1", "br1", "kr", "jp1", "la2"];

export default function ConsumerSourcePicker({
  consumerSource,
  setConsumerSource,
  riotId,
  setRiotId,
  platform,
  setPlatform,
  isSending,
  onSendMessage,
}: ConsumerSourcePickerProps) {
  return (
    <section className="consumer-source-panel" aria-label="Consumer game source">
      <div className="consumer-source-choices" role="group" aria-label="Consumer game source mode">
        <button
          aria-pressed={consumerSource === "demo"}
          className={`text-action source-choice${consumerSource === "demo" ? " active" : ""}`}
          onClick={() => setConsumerSource("demo")}
          type="button"
        >
          Reviewing the{" "}
          <span className={consumerSource === "demo" ? "source-highlight" : ""}>demo game</span>
        </button>
        <span className="choice-sep" aria-hidden="true">
          ·
        </span>
        <button
          aria-pressed={consumerSource === "riot"}
          className={`text-action source-choice${consumerSource === "riot" ? " active" : ""}`}
          onClick={() => setConsumerSource("riot")}
          type="button"
        >
          <em>analyze your own</em>
        </button>
      </div>

      {consumerSource === "riot" ? (
        <div className="consumer-riot-grid">
          <label className="field">
            <span>Riot ID</span>
            <input
              onChange={(event) => setRiotId(event.target.value)}
              placeholder="gameName#tagLine"
              value={riotId}
            />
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
          <button
            className="primary-action"
            disabled={isSending}
            onClick={() => {
              onSendMessage("Review this game and give me the diagnosis.", {
                consumerSource: "riot",
                startNew: true,
              });
            }}
            type="button"
          >
            Analyze
          </button>
        </div>
      ) : (
        <button
          className="primary-action consumer-demo-button"
          disabled={isSending}
          onClick={() => {
            onSendMessage("Review this demo game and give me the diagnosis.", {
              consumerSource: "demo",
              startNew: true,
            });
          }}
          type="button"
        >
          Review demo game
        </button>
      )}
    </section>
  );
}
