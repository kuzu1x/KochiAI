"""Quota limiter tests — the daily question cap is enforced and returns a friendly 429.

Quota is disabled suite-wide in conftest; these tests re-enable it locally with a tiny
cap and a unique puuid so they don't interfere with (or get tripped by) other tests.
"""
import copy

from fastapi.testclient import TestClient

import api
import config
from demo_digest import DEMO_DIGEST

client = TestClient(api.app)


def _digest(puuid: str) -> dict:
    d = copy.deepcopy(DEMO_DIGEST)
    d["puuid"] = puuid
    return d


def test_question_quota_allows_up_to_limit_then_blocks(monkeypatch):
    monkeypatch.setenv("COACH_QUOTA_DISABLED", "0")        # turn the gate ON for this test
    monkeypatch.setattr(config, "QUOTA_QUESTIONS_PER_DAY", 2)

    body = {"digest": _digest("quota-test-block"), "message": "hi", "use_demo_digest": False}

    assert client.post("/coach", json=body).status_code == 200   # 1st: under limit
    assert client.post("/coach", json=body).status_code == 200   # 2nd: hits the limit

    blocked = client.post("/coach", json=body)                   # 3rd: over the limit
    assert blocked.status_code == 429
    assert "limit" in blocked.json()["detail"].lower()


def test_quota_disabled_never_blocks(monkeypatch):
    monkeypatch.setenv("COACH_QUOTA_DISABLED", "1")        # gate OFF
    monkeypatch.setattr(config, "QUOTA_QUESTIONS_PER_DAY", 1)

    body = {"digest": _digest("quota-test-off"), "message": "hi", "use_demo_digest": False}
    for _ in range(3):
        assert client.post("/coach", json=body).status_code == 200
