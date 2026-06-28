"""API smoke tests for the coaching engine.

Runs offline: conftest.py forces the deterministic local fallback (COACH_DISABLE_LLM)
and points the DB at a throwaway SQLite file. These verify the HTTP contract, not the model.
"""
from fastapi.testclient import TestClient

from api import app
from demo_digest import DEMO_DIGEST

client = TestClient(app)


def test_health():
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_coach_demo_digest_uses_local_fallback():
    resp = client.post("/coach", json={"message": "why did I lose?", "use_demo_digest": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["source"] == "local_fallback"
    assert body["match_id"] == DEMO_DIGEST["match_id"]
    assert len(body["reply"]) > 0


def test_coach_explicit_digest():
    resp = client.post("/coach", json={"message": "review this", "digest": DEMO_DIGEST})
    assert resp.status_code == 200
    assert resp.json()["match_id"] == DEMO_DIGEST["match_id"]


def test_coach_ask_with_history():
    resp = client.post(
        "/coach/ask",
        json={
            "message": "so what do I do about it?",
            "use_demo_digest": True,
            "history": [
                {"role": "user", "content": "why did I lose?"},
                {"role": "assistant", "content": "You kept dying after kills."},
            ],
        },
    )
    assert resp.status_code == 200
    assert resp.json()["source"] == "local_fallback"


def test_coach_unknown_match_id_is_404():
    resp = client.post(
        "/coach",
        json={"match_id": "DOES_NOT_EXIST", "use_demo_digest": True},
    )
    assert resp.status_code == 404


def test_coach_no_digest_no_demo_is_400():
    resp = client.post("/coach", json={"message": "hi", "use_demo_digest": False})
    assert resp.status_code == 400


def test_matches_returns_list():
    resp = client.get("/matches")
    assert resp.status_code == 200
    assert isinstance(resp.json()["matches"], list)


def test_ask_rejects_bad_role():
    resp = client.post(
        "/coach/ask",
        json={
            "message": "hi",
            "use_demo_digest": True,
            "history": [{"role": "system", "content": "nope"}],
        },
    )
    assert resp.status_code == 422  # pydantic validation rejects role != user|assistant


def test_coach_returns_conversation_id():
    """An initial /coach call opens a conversation and returns its id."""
    resp = client.post("/coach", json={"message": "review this", "use_demo_digest": True})
    assert resp.status_code == 200
    assert isinstance(resp.json()["conversation_id"], int)


def test_server_side_memory_threads_a_conversation():
    """Passing conversation_id back continues the same server-side thread."""
    first = client.post("/coach", json={"message": "why did I lose?", "use_demo_digest": True})
    cid = first.json()["conversation_id"]

    follow_up = client.post(
        "/coach/ask",
        json={"message": "what's the fix?", "use_demo_digest": True, "conversation_id": cid},
    )
    assert follow_up.status_code == 200
    assert follow_up.json()["conversation_id"] == cid

    # The DB now holds both turns of both exchanges (4 messages) on that one thread.
    from db import repository as repo
    from db.session import SessionLocal
    with SessionLocal() as s:
        assert len(repo.get_history(s, cid)) == 4


def test_get_conversation_returns_persisted_turns():
    first = client.post("/coach", json={"message": "review this", "use_demo_digest": True})
    cid = first.json()["conversation_id"]

    resp = client.get(f"/conversations/{cid}")

    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == cid
    assert body["match_id"] == DEMO_DIGEST["match_id"]
    assert body["messages"][0]["role"] == "user"
    assert body["messages"][0]["content"] == "review this"
    assert body["messages"][1]["role"] == "assistant"
    assert len(body["messages"][1]["content"]) > 0


def test_get_conversation_unknown_id_is_404():
    resp = client.get("/conversations/999999")

    assert resp.status_code == 404
    assert resp.json()["detail"] == "Conversation 999999 was not found."


def test_digest_persisted_to_db():
    """Coaching a game writes the digest through to the cache table."""
    client.post("/coach", json={"message": "review", "use_demo_digest": True})
    from db import repository as repo
    from db.session import SessionLocal
    with SessionLocal() as s:
        assert repo.get_digest(s, DEMO_DIGEST["match_id"]) is not None
