"use client";

import { useEffect, useState } from "react";
import type {
  ActiveSession,
  CachedMatch,
  ChatMessage,
  ConsumerSource,
  DevPanel,
  ModelOverride,
  SourceMode,
  Tier,
  ViewMode,
} from "@/app/lib/chatTypes";
import { devPanels, fetchMatches, starterMessages } from "@/app/lib/chatApi";
import { useChatSession } from "@/app/hooks/useChatSession";
import { useRecall } from "@/app/hooks/useRecall";
import Navbar from "@/components/Navbar";
import ChatWindow from "@/components/ChatWindow";
import Composer from "@/components/Composer";
import ConsumerSourcePicker from "@/components/ConsumerSourcePicker";
import SourceSelector from "@/components/SourceSelector";
import IterationPanel from "@/components/DevPanels/IterationPanel";
import RecallPanel from "@/components/DevPanels/RecallPanel";
import ABPanel from "@/components/DevPanels/ABPanel";
import IntroOverlay from "@/components/IntroOverlay";
import SakuraLeaves from "@/components/SakuraLeaves";

export default function Home() {
  const [mode, setMode] = useState<SourceMode>("demo");
  const [matches, setMatches] = useState<CachedMatch[]>([]);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [gameName, setGameName] = useState("");
  const [tagLine, setTagLine] = useState("");
  const [platform, setPlatform] = useState("la1");
  const [matchIndex, setMatchIndex] = useState(0);
  const [consumerSource, setConsumerSource] = useState<ConsumerSource>("demo");
  const [riotId, setRiotId] = useState("");
  const [tier, setTier] = useState<Tier>(1);
  const [modelOverride, setModelOverride] = useState<ModelOverride>("default");
  const [devPanel, setDevPanel] = useState<DevPanel>("iteration");
  const [viewMode, setViewMode] = useState<ViewMode>("consumer");

  const cachedMatch = matches.find((m) => m.match_id === selectedMatchId);

  const {
    chatScrollRef,
    messages,
    draft,
    setDraft,
    isSending,
    activeSession,
    setActiveSession,
    quotaMessage,
    showIntro,
    canSend,
    sendMessage,
    handleSubmit,
    handleComposerKeyDown,
  } = useChatSession({ viewMode, setViewMode, cachedMatch, mode, tier, modelOverride, riotId, platform, selectedMatchId, gameName, tagLine, matchIndex });

  const {
    inputs: recallInputs,
    setInputs: setRecallInputs,
    conversations: recallConversations,
    messages: recallMessages,
    drafts: recallDrafts,
    setDrafts: setRecallDrafts,
    errors: recallErrors,
    loading: recallLoading,
    sending: recallSending,
    quotaMessages: recallQuotaMessages,
    loadConversation: loadRecallConversation,
    sendRecallMessage,
    handleRecallComposerKeyDown,
  } = useRecall({ tier, modelOverride, viewMode });

  useEffect(() => {
    if (viewMode === "dev" && matches.length === 0) {
      loadMatches();
    }
  }, [matches.length, viewMode]);

  async function loadMatches() {
    const result = await fetchMatches();
    if (result.error) {
      setMatchesError(result.error);
    } else {
      setMatches(result.matches);
      if (!selectedMatchId && result.matches[0]?.match_id) {
        setSelectedMatchId(result.matches[0].match_id);
      }
    }
  }

  const isDevRecallPanel = viewMode === "dev" && devPanel !== "iteration";
  const appClassName = `app-shell ${viewMode === "consumer" ? "consumer-shell" : "dev-shell"}${isDevRecallPanel ? " dev-recall-shell" : ""}`;
  const activeDevPanel = devPanels[devPanel];
  const activeRecallSlots: readonly ("left" | "right")[] = devPanel === "ab" ? ["left", "right"] : ["left"];

  return (
    <>
      {showIntro ? <IntroOverlay /> : null}
      <main className={appClassName}>
        <SakuraLeaves />
        <Navbar viewMode={viewMode} setViewMode={setViewMode} />

        {viewMode === "consumer" ? (
          <ConsumerSourcePicker
            consumerSource={consumerSource}
            setConsumerSource={setConsumerSource}
            riotId={riotId}
            setRiotId={setRiotId}
            platform={platform}
            setPlatform={setPlatform}
            isSending={isSending}
            onSendMessage={sendMessage}
          />
        ) : null}

        {viewMode === "dev" ? (
          <section
            className={`source-panel ${devPanel === "iteration" ? "iteration-tools" : "recall-tools"}`}
            aria-label="Developer review tools"
          >
            <div className="dev-mode-header">
              <div className="dev-mode-switch" role="group" aria-label="Developer tool mode">
                {(Object.keys(devPanels) as DevPanel[]).map((panel) => (
                  <button
                    aria-pressed={devPanel === panel}
                    className={devPanel === panel ? "active" : ""}
                    key={panel}
                    onClick={() => setDevPanel(panel)}
                    type="button"
                  >
                    {devPanels[panel].label}
                  </button>
                ))}
              </div>
              <p className="dev-mode-note">{activeDevPanel.description}</p>
            </div>

            {devPanel === "iteration" ? (
              <IterationPanel
                mode={mode}
                setMode={setMode}
                matches={matches}
                matchesError={matchesError}
                selectedMatchId={selectedMatchId}
                setSelectedMatchId={setSelectedMatchId}
                gameName={gameName}
                setGameName={setGameName}
                tagLine={tagLine}
                setTagLine={setTagLine}
                platform={platform}
                setPlatform={setPlatform}
                matchIndex={matchIndex}
                setMatchIndex={setMatchIndex}
                tier={tier}
                setTier={setTier}
                modelOverride={modelOverride}
                setModelOverride={setModelOverride}
                isSending={isSending}
                activeSession={activeSession}
                onSendMessage={(msg, opts) => sendMessage(msg, { startNew: opts?.startNew })}
                onLoadMatches={loadMatches}
              />
            ) : null}
          </section>
        ) : null}

        {isDevRecallPanel ? (
          <section
            className={`recall-workspace ${devPanel === "recall" ? "single-recall" : "ab-recall"}`}
            aria-label={devPanel === "recall" ? "Conversation recall" : "Conversation comparison"}
          >
            <div className="recall-columns">
              {devPanel === "recall" ? (
                <RecallPanel
                  recallInputs={recallInputs}
                  setRecallInputs={setRecallInputs}
                  recallConversations={recallConversations}
                  recallMessages={recallMessages}
                  recallDrafts={recallDrafts}
                  setRecallDrafts={setRecallDrafts}
                  recallErrors={recallErrors}
                  recallLoading={recallLoading}
                  recallSending={recallSending}
                  recallQuotaMessages={recallQuotaMessages}
                  onLoadConversation={loadRecallConversation}
                  onSendRecallMessage={sendRecallMessage}
                  onRecallComposerKeyDown={handleRecallComposerKeyDown}
                />
              ) : (
                <ABPanel
                  recallInputs={recallInputs}
                  setRecallInputs={setRecallInputs}
                  recallConversations={recallConversations}
                  recallMessages={recallMessages}
                  recallDrafts={recallDrafts}
                  setRecallDrafts={setRecallDrafts}
                  recallErrors={recallErrors}
                  recallLoading={recallLoading}
                  recallSending={recallSending}
                  recallQuotaMessages={recallQuotaMessages}
                  onLoadConversation={loadRecallConversation}
                  onSendRecallMessage={sendRecallMessage}
                  onRecallComposerKeyDown={handleRecallComposerKeyDown}
                />
              )}
            </div>
          </section>
        ) : (
          <>
            <ChatWindow
              messages={messages}
              isThinking={isSending}
              scrollContainerRef={chatScrollRef}
              viewMode={viewMode}
            />
            <footer className="chat-footer">
              <Composer
                draft={draft}
                setDraft={setDraft}
                canSend={canSend}
                isSending={isSending}
                quotaMessage={quotaMessage}
                onSubmit={handleSubmit}
                onKeyDown={handleComposerKeyDown}
              />
            </footer>
          </>
        )}
      </main>
    </>
  );
}
