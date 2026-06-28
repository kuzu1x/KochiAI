"""Thin data-access helpers. Callers own the Session and commit when ready.

Keeps SQLAlchemy specifics out of the service/API layers. The next increment wires
these into the coaching endpoints (persist digests, conversations, profile).
"""
from __future__ import annotations

import datetime as dt

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import (
    Conversation, Goal, MatchDigest, Message, Player, PlayerProfile, QuotaCounter,
)


# ── players & profile ─────────────────────────────────────────────────────────

def upsert_player(
    session: Session,
    puuid: str,
    game_name: str = "",
    tag_line: str = "",
    platform: str = "",
) -> Player:
    """Create or update a player; ensure a (blank) profile exists alongside it."""
    player = session.get(Player, puuid)
    if player is None:
        player = Player(puuid=puuid, game_name=game_name, tag_line=tag_line, platform=platform)
        session.add(player)
        session.add(PlayerProfile(puuid=puuid))
    else:
        if game_name:
            player.game_name = game_name
        if tag_line:
            player.tag_line = tag_line
        if platform:
            player.platform = platform
    return player


def get_profile(session: Session, puuid: str) -> PlayerProfile | None:
    return session.get(PlayerProfile, puuid)


def update_profile(
    session: Session,
    puuid: str,
    leak_profile: dict | None = None,
    notebook: dict | None = None,
    absorption_level: int | None = None,
) -> PlayerProfile:
    """Patch the persisted Leak Profile / Coach's Notebook (merges into existing JSON)."""
    profile = session.get(PlayerProfile, puuid)
    if profile is None:
        profile = PlayerProfile(puuid=puuid)
        session.add(profile)
    if leak_profile is not None:
        profile.leak_profile = {**(profile.leak_profile or {}), **leak_profile}
    if notebook is not None:
        profile.notebook = {**(profile.notebook or {}), **notebook}
    if absorption_level is not None:
        profile.absorption_level = absorption_level
    return profile


# ── match digests (cache) ─────────────────────────────────────────────────────

def save_digest(session: Session, digest: dict) -> MatchDigest:
    """Persist a digest if not already cached (matches are immutable once finished)."""
    match_id = digest["match_id"]
    existing = session.get(MatchDigest, match_id)
    if existing is not None:
        return existing
    player = digest["player"]
    row = MatchDigest(
        match_id=match_id,
        puuid=digest["puuid"],
        queue=digest.get("game", {}).get("queue_id", 0),
        champion=player.get("champion", ""),
        role=player.get("role", ""),
        win=player.get("win", False),
        digest_json=digest,
        digest_schema_version=digest.get("digest_schema_version", "1.0"),
    )
    session.add(row)
    session.flush()  # make it findable by a later get() in the same session (idempotency)
    return row


def get_digest(session: Session, match_id: str) -> dict | None:
    row = session.get(MatchDigest, match_id)
    return row.digest_json if row else None


def list_digests(session: Session, puuid: str) -> list[MatchDigest]:
    stmt = select(MatchDigest).where(MatchDigest.puuid == puuid).order_by(MatchDigest.created_at)
    return list(session.scalars(stmt))


# ── conversations & messages ──────────────────────────────────────────────────

def start_conversation(session: Session, puuid: str, match_id: str | None = None) -> Conversation:
    convo = Conversation(puuid=puuid, match_id=match_id)
    session.add(convo)
    session.flush()  # assign convo.id
    return convo


def add_message(session: Session, conversation_id: int, role: str, content: str) -> Message:
    msg = Message(conversation_id=conversation_id, role=role, content=content)
    session.add(msg)
    return msg


def get_conversation(session: Session, conversation_id: int) -> Conversation | None:
    return session.get(Conversation, conversation_id)


def get_history(session: Session, conversation_id: int | None) -> list[dict]:
    """Return the conversation as [{role, content}] for replay into the coach."""
    if conversation_id is None:
        return []
    convo = session.get(Conversation, conversation_id)
    if convo is None:
        return []
    return [{"role": m.role, "content": m.content} for m in convo.messages]


# ── goals ─────────────────────────────────────────────────────────────────────

def add_goal(
    session: Session,
    puuid: str,
    label: str,
    metric: str = "",
    source_match_id: str | None = None,
) -> Goal:
    goal = Goal(puuid=puuid, label=label, metric=metric, source_match_id=source_match_id)
    session.add(goal)
    return goal


def open_goals(session: Session, puuid: str) -> list[Goal]:
    stmt = select(Goal).where(Goal.puuid == puuid, Goal.status == "open").order_by(Goal.created_at)
    return list(session.scalars(stmt))


def resolve_goal(session: Session, goal_id: int, status: str = "resolved") -> Goal | None:
    goal = session.get(Goal, goal_id)
    if goal is None:
        return None
    goal.status = status
    goal.resolved_at = dt.datetime.now(dt.timezone.utc)
    return goal


# ── quota (per-player daily caps) ───────────────────────────────────────────────

def get_quota(session: Session, puuid: str, period: str) -> QuotaCounter | None:
    return session.get(QuotaCounter, (puuid, period))


def bump_quota(session: Session, puuid: str, period: str, field: str) -> int:
    """Increment one quota counter for (puuid, period), creating the row if needed.

    `field` is 'matches_analyzed' or 'questions_asked'. Returns the new value.
    """
    row = session.get(QuotaCounter, (puuid, period))
    if row is None:
        row = QuotaCounter(puuid=puuid, period=period)
        session.add(row)
        session.flush()
    setattr(row, field, getattr(row, field) + 1)
    return getattr(row, field)
