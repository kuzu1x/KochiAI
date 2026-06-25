"""Persistence round-trip tests on a throwaway SQLite file (no Postgres needed)."""
import os
import tempfile
from pathlib import Path

# Point the DB at a temp file before importing the session module.
_TMP_DB = Path(tempfile.gettempdir()) / "kochi_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB}"

from db import repository as repo          # noqa: E402
from db.session import SessionLocal, init_db, engine  # noqa: E402
from demo_digest import DEMO_DIGEST         # noqa: E402

PUUID = "demo-player"


def setup_module(_module):
    init_db()


def teardown_module(_module):
    engine.dispose()
    if _TMP_DB.exists():
        _TMP_DB.unlink()


def test_player_and_profile_created_together():
    with SessionLocal() as s:
        repo.upsert_player(s, PUUID, "Alvarez", "stbc", "la1")
        s.commit()
    with SessionLocal() as s:
        profile = repo.get_profile(s, PUUID)
        assert profile is not None
        assert profile.absorption_level == 1


def test_digest_cache_roundtrip_and_idempotent():
    with SessionLocal() as s:
        repo.upsert_player(s, DEMO_DIGEST["puuid"], "demo", "demo")
        repo.save_digest(s, DEMO_DIGEST)
        repo.save_digest(s, DEMO_DIGEST)  # second save must not duplicate
        s.commit()
    with SessionLocal() as s:
        got = repo.get_digest(s, DEMO_DIGEST["match_id"])
        assert got["player"]["champion"] == "Yone"
        assert len(repo.list_digests(s, DEMO_DIGEST["puuid"])) == 1


def test_profile_update_merges_json():
    with SessionLocal() as s:
        repo.upsert_player(s, PUUID)
        repo.update_profile(s, PUUID, leak_profile={"mental": 70})
        repo.update_profile(s, PUUID, leak_profile={"economy": 40},
                            notebook={"tilts_when": "camped by jungler"})
        s.commit()
    with SessionLocal() as s:
        p = repo.get_profile(s, PUUID)
        assert p.leak_profile == {"mental": 70, "economy": 40}
        assert p.notebook["tilts_when"] == "camped by jungler"


def test_conversation_history_replay():
    with SessionLocal() as s:
        repo.upsert_player(s, PUUID)
        convo = repo.start_conversation(s, PUUID, match_id=DEMO_DIGEST["match_id"])
        repo.add_message(s, convo.id, "user", "why did I lose?")
        repo.add_message(s, convo.id, "assistant", "post-kill greed.")
        s.commit()
        cid = convo.id
    with SessionLocal() as s:
        history = repo.get_history(s, cid)
        assert history == [
            {"role": "user", "content": "why did I lose?"},
            {"role": "assistant", "content": "post-kill greed."},
        ]


def test_goal_lifecycle():
    with SessionLocal() as s:
        repo.upsert_player(s, PUUID)
        g = repo.add_goal(s, PUUID, "zero post-kill deaths", "die within 15s of a kill = fail")
        s.commit()
        gid = g.id
    with SessionLocal() as s:
        assert len(repo.open_goals(s, PUUID)) == 1
        repo.resolve_goal(s, gid)
        s.commit()
    with SessionLocal() as s:
        assert len(repo.open_goals(s, PUUID)) == 0
