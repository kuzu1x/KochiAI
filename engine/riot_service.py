import time
import urllib.parse
import requests

# Maps platform codes → regional routing cluster for ACCOUNT-V1 and MATCH-V5.
REGIONAL_CLUSTER: dict[str, str] = {
    "na1": "americas", "br1": "americas", "la1": "americas", "la2": "americas",
    "euw1": "europe",  "eun1": "europe",  "tr1": "europe",   "ru": "europe",
    "kr": "asia",      "jp1": "asia",
    "oc1": "sea",      "ph2": "sea",      "sg2": "sea",      "th2": "sea",
    "tw2": "sea",      "vn2": "sea",
}


class RiotService:
    """The only class allowed to hold the API key or call Riot directly.

    Rate limits (dev key): 20 req/s, 100 req/2-min.
    On 429 we back off using the Retry-After header (hard constraint per ARCHITECTURE §5).
    """

    def __init__(self, api_key: str, platform: str = "na1") -> None:
        if not api_key:
            raise ValueError(
                "RIOT_API_KEY is not set. Add it to engine/.env to pull live games "
                "(dev keys expire every 24h: https://developer.riotgames.com)."
            )
        self.platform = platform.lower()
        if self.platform not in REGIONAL_CLUSTER:
            raise ValueError(f"Unknown platform '{platform}'. Expected one of {list(REGIONAL_CLUSTER)}")
        self.cluster = REGIONAL_CLUSTER[self.platform]
        self._headers = {"X-Riot-Token": api_key}

    # ── internal ─────────────────────────────────────────────────────────────

    def _get(self, url: str, retries: int = 3) -> dict | list:
        for attempt in range(retries):
            resp = requests.get(url, headers=self._headers, timeout=10)
            if resp.status_code == 429:
                wait = int(resp.headers.get("Retry-After", "2"))
                print(f"      [rate-limit] 429 — waiting {wait}s (attempt {attempt + 1}/{retries})")
                time.sleep(wait + 0.5)
                continue
            resp.raise_for_status()
            return resp.json()
        # All retries exhausted — let the last raise propagate.
        resp.raise_for_status()

    # ── public API ────────────────────────────────────────────────────────────

    def get_puuid(self, game_name: str, tag_line: str) -> str:
        """ACCOUNT-V1: Riot ID → PUUID (the stable, cross-region player key)."""
        encoded_name = urllib.parse.quote(game_name, safe="")
        encoded_tag = urllib.parse.quote(tag_line, safe="")
        url = (
            f"https://{self.cluster}.api.riotgames.com"
            f"/riot/account/v1/accounts/by-riot-id/{encoded_name}/{encoded_tag}"
        )
        return self._get(url)["puuid"]

    def get_ranked_match_ids(self, puuid: str, count: int = 5) -> list[str]:
        """MATCH-V5: PUUID → recent ranked solo/duo match IDs (queue 420)."""
        url = (
            f"https://{self.cluster}.api.riotgames.com"
            f"/lol/match/v5/matches/by-puuid/{puuid}/ids"
            f"?queue=420&count={count}"
        )
        return self._get(url)

    def get_match(self, match_id: str) -> dict:
        """MATCH-V5: match ID → post-game summary (all participants, final stats)."""
        url = (
            f"https://{self.cluster}.api.riotgames.com"
            f"/lol/match/v5/matches/{match_id}"
        )
        return self._get(url)

    def get_timeline(self, match_id: str) -> dict:
        """MATCH-V5: match ID → frame-by-frame event timeline (the coaching data)."""
        url = (
            f"https://{self.cluster}.api.riotgames.com"
            f"/lol/match/v5/matches/{match_id}/timeline"
        )
        return self._get(url)
