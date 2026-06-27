"""SQLAlchemy models — the v1 data model (ARCHITECTURE.md §7).

Keyed on `puuid` (the beta has no app-auth; the PUUID is the identity). User/RiotLink
layer on at M2. JSON columns (digest_json, leak_profile, notebook) keep the data
ML-ready without committing to a column shape early.
"""
from __future__ import annotations

import datetime as dt

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def _utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


class Base(DeclarativeBase):
    pass


class Player(Base):
    """A tracked player. PUUID is the stable, cross-region identity key."""
    __tablename__ = "player"

    puuid:      Mapped[str] = mapped_column(String, primary_key=True)
    game_name:  Mapped[str] = mapped_column(String, default="")
    tag_line:   Mapped[str] = mapped_column(String, default="")
    platform:   Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)

    profile: Mapped["PlayerProfile"] = relationship(
        back_populates="player", uselist=False, cascade="all, delete-orphan"
    )


class PlayerProfile(Base):
    """Layer-4 memory: the persisted Leak Profile + the "Coach's Notebook".

    leak_profile: severity 0-100 per VOICE.md dimension, e.g.
        {"mental": 70, "mechanical": 20, "economy": 40, "macro": 45}
    notebook: behavioral metadata the coach should recall, e.g.
        {"tilts_when": "camped by jungler", "style": "aggressive limit-testing"}
    """
    __tablename__ = "player_profile"

    puuid:            Mapped[str] = mapped_column(ForeignKey("player.puuid"), primary_key=True)
    leak_profile:     Mapped[dict] = mapped_column(JSON, default=dict)
    notebook:         Mapped[dict] = mapped_column(JSON, default=dict)
    absorption_level: Mapped[int] = mapped_column(Integer, default=1)
    updated_at:       Mapped[dt.datetime] = mapped_column(
        DateTime, default=_utcnow, onupdate=_utcnow
    )

    player: Mapped["Player"] = relationship(back_populates="profile")


class MatchDigest(Base):
    """A cached Match Digest — immutable once a game is finished (cache forever)."""
    __tablename__ = "match_digest"

    match_id:              Mapped[str] = mapped_column(String, primary_key=True)
    puuid:                 Mapped[str] = mapped_column(ForeignKey("player.puuid"), index=True)
    queue:                 Mapped[int] = mapped_column(Integer, default=0)
    champion:              Mapped[str] = mapped_column(String, default="")
    role:                  Mapped[str] = mapped_column(String, default="")
    win:                   Mapped[bool] = mapped_column(Boolean, default=False)
    digest_json:           Mapped[dict] = mapped_column(JSON)
    digest_schema_version: Mapped[str] = mapped_column(String, default="1.0")
    created_at:            Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)


class Conversation(Base):
    __tablename__ = "conversation"

    id:         Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    puuid:      Mapped[str] = mapped_column(ForeignKey("player.puuid"), index=True)
    match_id:   Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)

    messages: Mapped[list["Message"]] = relationship(
        back_populates="conversation", order_by="Message.id", cascade="all, delete-orphan"
    )


class Message(Base):
    __tablename__ = "message"

    id:              Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversation.id"), index=True)
    role:            Mapped[str] = mapped_column(String)   # "user" | "assistant"
    content:         Mapped[str] = mapped_column(Text)
    created_at:      Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)

    conversation: Mapped["Conversation"] = relationship(back_populates="messages")


class QuotaCounter(Base):
    """Per-player, per-day usage caps (ARCHITECTURE.md §7/§8).

    `period` is an ISO date (UTC), so a fresh row per puuid per day gives an automatic
    daily reset — no cron needed. `puuid` is a plain string (not an FK): a player can hit
    the API before a Player row exists, and the counter shouldn't depend on that ordering.
    """
    __tablename__ = "quota_counter"

    puuid:            Mapped[str] = mapped_column(String, primary_key=True)
    period:           Mapped[str] = mapped_column(String, primary_key=True)  # "YYYY-MM-DD" UTC
    matches_analyzed: Mapped[int] = mapped_column(Integer, default=0)
    questions_asked:  Mapped[int] = mapped_column(Integer, default=0)
    updated_at:       Mapped[dt.datetime] = mapped_column(
        DateTime, default=_utcnow, onupdate=_utcnow
    )


class Goal(Base):
    """A single worked leak with a pass/fail metric (VOICE.md §8)."""
    __tablename__ = "goal"

    id:              Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    puuid:           Mapped[str] = mapped_column(ForeignKey("player.puuid"), index=True)
    label:           Mapped[str] = mapped_column(String)
    metric:          Mapped[str] = mapped_column(String, default="")   # pass/fail text
    source_match_id: Mapped[str | None] = mapped_column(String, nullable=True)
    status:          Mapped[str] = mapped_column(String, default="open")  # open|resolved|dropped
    created_at:      Mapped[dt.datetime] = mapped_column(DateTime, default=_utcnow)
    resolved_at:     Mapped[dt.datetime | None] = mapped_column(DateTime, nullable=True)
