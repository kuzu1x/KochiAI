"""KB subsystem tests - parse, ingest, retrieve. All offline (conftest sets
COACH_DISABLE_LLM=1, so the deterministic HashingEmbedder is used; no key, no network)."""
from pathlib import Path

import pytest

from kb import ingest as kb_ingest
from kb import retrieval as kb_retrieval
from kb.cards import load_card, load_cards
from kb.embeddings import HashingEmbedder

CARD_MENTAL = """---
id: mental-overstay
title: Overstaying after a kill
dimension: mental
role: any
rank_band: iron-gold
---
You get a kill and chase the next play, greedy, deep with no vision, and die seconds later.
"""

CARD_ECON = """---
id: economy-recall
title: Recall on a good wave
dimension: economy
role: any
rank_band: iron-gold
---
Crashing the wave then recalling keeps your gold working instead of leaving minions to rot.
"""


def _write(folder: Path, name: str, text: str) -> Path:
    path = folder / name
    path.write_text(text, encoding="utf-8")
    return path


def test_parse_card(tmp_path):
    card = load_card(_write(tmp_path, "mental-overstay.md", CARD_MENTAL))
    assert card.id == "mental-overstay"
    assert card.title == "Overstaying after a kill"
    assert card.tags["dimension"] == "mental"
    assert card.tags["role"] == "any"
    assert "greedy" in card.body
    assert card.text.startswith("Overstaying after a kill")


def test_load_cards_skips_readme_and_template(tmp_path):
    _write(tmp_path, "mental-overstay.md", CARD_MENTAL)
    _write(tmp_path, "README.md", "# not a card")
    _write(tmp_path, "_template.md", "---\nid: t\n---\nbody")
    assert [c.id for c in load_cards(tmp_path)] == ["mental-overstay"]


@pytest.fixture
def kb_env(tmp_path, monkeypatch):
    content = tmp_path / "kb"
    content.mkdir()
    _write(content, "mental-overstay.md", CARD_MENTAL)
    _write(content, "economy-recall.md", CARD_ECON)
    monkeypatch.setenv("KB_CONTENT_DIR", str(content))
    monkeypatch.setenv("KB_INDEX_PATH", str(tmp_path / "kb_index.json"))
    kb_retrieval.reset_cache()
    yield
    kb_retrieval.reset_cache()


def test_ingest_then_retrieve_ranks_relevant_card_first(kb_env):
    store = kb_ingest.build_index()
    assert len(store.records) == 2

    hits = kb_retrieval.retrieve("greedy overstaying after a kill, chasing deep with no vision")
    assert hits, "expected retrieval hits"
    assert hits[0]["id"] == "mental-overstay"


def test_retrieve_filters_by_dimension(kb_env):
    kb_ingest.build_index()
    hits = kb_retrieval.retrieve("gold waves and recall timing", dimension="economy")
    assert {h["id"] for h in hits} == {"economy-recall"}


def test_retrieve_missing_index_returns_empty(tmp_path, monkeypatch):
    monkeypatch.setenv("KB_INDEX_PATH", str(tmp_path / "does-not-exist.json"))
    kb_retrieval.reset_cache()
    assert kb_retrieval.retrieve("anything at all") == []


def test_retrieve_embedder_mismatch_hard_skips(kb_env, monkeypatch, caplog):
    """An index built with one embedder queried under another must return no hits, not
    zip-truncated garbage similarity (e.g. hashing-256 vectors vs a gemini-768 query)."""
    store = kb_ingest.build_index()
    assert store.embedder_name == "hashing-v1"

    mismatched = HashingEmbedder()
    mismatched.name = "some-other-embedder"
    monkeypatch.setattr("kb.retrieval.select_embedder", lambda: mismatched)
    kb_retrieval.reset_cache()

    with caplog.at_level("WARNING"):
        hits = kb_retrieval.retrieve("greedy overstaying after a kill, chasing deep with no vision")
    assert hits == []
    assert "some-other-embedder" in caplog.text
