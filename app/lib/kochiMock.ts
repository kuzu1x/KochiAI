export type CoachIntent =
  | "match_review"
  | "death_review"
  | "practice_plan"
  | "riot_link"
  | "post_game_boundary"
  | "general";

type SampleMatch = {
  champion: string;
  role: string;
  result: "win" | "loss";
  kda: string;
  deaths: number;
  csPerMin: number;
  postKillDeaths: number;
  repeatKiller: string;
  repeatKillerDeaths: number;
  enemyTerritoryDeathPct: number;
};

const sampleMatch: SampleMatch = {
  champion: "Yone",
  role: "mid",
  result: "loss",
  kda: "15/11/3",
  deaths: 11,
  csPerMin: 8.1,
  postKillDeaths: 4,
  repeatKiller: "Warwick",
  repeatKillerDeaths: 6,
  enemyTerritoryDeathPct: 55,
};

export function detectIntent(message: string): CoachIntent {
  const text = message.toLowerCase();

  if (text.includes("live") || text.includes("in game") || text.includes("current game")) {
    return "post_game_boundary";
  }

  if (text.includes("riot") || text.includes("#") || text.includes("connect")) {
    return "riot_link";
  }

  if (text.includes("death") || text.includes("died") || text.includes("int")) {
    return "death_review";
  }

  if (text.includes("plan") || text.includes("fix") || text.includes("practice")) {
    return "practice_plan";
  }

  if (text.includes("match") || text.includes("game") || text.includes("analyze") || text.includes("review")) {
    return "match_review";
  }

  return "general";
}

export function generateKochiReply(message: string): string {
  const intent = detectIntent(message);

  if (intent === "post_game_boundary") {
    return "I only review completed ranked games. Send me a finished match or your Riot ID, and I will keep the advice post-game and evidence-based.";
  }

  if (intent === "riot_link") {
    return "Drop a Riot ID in the format gameName#tagLine. For v1, Kochi would pull recent ranked matches through the server-side engine, then coach from the match digest. No Riot key belongs in the browser.";
  }

  if (intent === "death_review") {
    return `The first problem is not mechanics, it is reset discipline. In the sample ${sampleMatch.champion} ${sampleMatch.role} ${sampleMatch.result}, there were ${sampleMatch.deaths} deaths, ${sampleMatch.postKillDeaths} right after getting a kill, and ${sampleMatch.repeatKillerDeaths} to ${sampleMatch.repeatKiller}. Fix: after a kill, spend three seconds checking wave, jungle position, and nearest objective before chasing. If two are unclear, reset.`;
  }

  if (intent === "practice_plan") {
    return "Work on three things only: 1. After every kill, stop chasing unless vision and wave state both support it. 2. Buy and place one control ward before your next side-lane push. 3. Review each death and label it as greed, no vision, bad wave, or forced fight. The pattern matters more than the scoreline.";
  }

  if (intent === "match_review") {
    return `Sample read: ${sampleMatch.champion} ${sampleMatch.role}, ${sampleMatch.result}, ${sampleMatch.kda}, ${sampleMatch.csPerMin} CS/min. The score looks flashy, but ${sampleMatch.enemyTerritoryDeathPct}% of deaths happened in enemy territory and ${sampleMatch.repeatKiller} killed you ${sampleMatch.repeatKillerDeaths} times. Kochi would call this a lead-throwing pattern, not a carry performance.`;
  }

  return "I can review a finished ranked match, explain the biggest mistake, or turn the review into 1-3 concrete fixes. Send a Riot ID, a match question, or ask for a practice plan.";
}
