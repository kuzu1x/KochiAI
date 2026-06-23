"""API smoke tests for the coaching engine.

Forces the deterministic local fallback (COACH_DISABLE_LLM) so these run offline
with no LLM keys and no network — they verify the HTTP contract, not the model.
"""
import os

# Must be set before importing the app so provider selection sees it.
os.environ["COACH_DISABLE_LLM"] = "1"

from fastapi.testclient import TestClient  # noqa: E402

from api import app  # noqa: E402
from demo_digest import DEMO_DIGEST  # noqa: E402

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
