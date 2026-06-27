"""Per-player daily usage caps — the launch spend cap and the Riot rate-limit valve.

Two counters per player per day (UTC): coaching questions and match pulls. Over a cap,
the coaching path raises ``QuotaExceeded``, which the API turns into a friendly HTTP 429.
Caps are config-driven (``engine/.env``); set ``COACH_QUOTA_DISABLED=1`` to turn the gate
off (the test suite and local dev do this).

Why a separate module: enforcement is a cross-cutting concern (the API checks questions,
the analyze path checks pulls), and keeping it here keeps both call sites a one-liner.
"""
from __future__ import annotations

import logging
import os
from datetime import datetime, timezone

import config
from db import repository as repo
from db.session import SessionLocal

logger = logging.getLogger("kochi.quota")

# The two things a coaching action can spend (also the QuotaCounter column names).
QUESTION = "questions_asked"
MATCH = "matches_analyzed"

# Read the limit at call time (a test can monkeypatch config to use a tiny cap).
_LIMIT = {
    QUESTION: lambda: config.QUOTA_QUESTIONS_PER_DAY,
    MATCH:    lambda: config.QUOTA_MATCHES_PER_DAY,
}
_LABEL = {QUESTION: "coaching questions", MATCH: "match pulls"}

_TRUTHY = {"1", "true", "yes", "on"}


class QuotaExceeded(RuntimeError):
    """A player hit a daily cap. Carries a player-friendly message for the API (HTTP 429)."""

    def __init__(self, field: str, limit: int):
        self.field = field
        self.limit = limit
        super().__init__(
            f"You've hit today's limit of {limit} {_LABEL[field]}. "
            "It resets tomorrow — see you then."
        )


def _disabled() -> bool:
    return os.getenv("COACH_QUOTA_DISABLED", "").strip().lower() in _TRUTHY


def _today() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def assert_under_limit(puuid: str, field: str) -> None:
    """Raise ``QuotaExceeded`` if this player is already at today's cap for ``field``.

    No-op when quota is disabled or the puuid is empty (e.g. the demo digest), so those
    paths are never gated. Called *before* doing the work, so we never spend over a cap.
    """
    if _disabled() or not puuid:
        return
    limit = _LIMIT[field]()
    with SessionLocal() as s:
        row = repo.get_quota(s, puuid, _today())
        used = getattr(row, field) if row else 0
    if used >= limit:
        raise QuotaExceeded(field, limit)


def record(puuid: str, field: str) -> None:
    """Count one use of ``field`` for this player today. Best-effort — a counter write
    must never break a coaching reply, so failures are logged and swallowed."""
    if _disabled() or not puuid:
        return
    try:
        with SessionLocal() as s:
            repo.bump_quota(s, puuid, _today(), field)
            s.commit()
    except Exception as exc:  # noqa: BLE001 — never let a counter write break a reply
        logger.warning("quota record failed for %s/%s: %s", puuid, field, exc)
