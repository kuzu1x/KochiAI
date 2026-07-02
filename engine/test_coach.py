"""KB-into-coach wiring tests (ENG-001). All offline (conftest sets COACH_DISABLE_LLM=1,
so retrieval uses the deterministic HashingEmbedder; no key, no network)."""
from pathlib import Path

import coach
from demo_digest import DEMO_DIGEST
from kb import ingest as kb_ingest
from kb import retrieval as kb_retrieval
from llm_provider import LLMProvider


class FakeLLMProvider(LLMProvider):
    """Records the system prompt + messages handed to it instead of calling a model."""

    def __init__(self):
        self.system = None
        self.messages = None

    def complete(self, system: str, messages: list[dict]) -> str:
        self.system = system
        self.messages = messages
        return "fake coach reply"


# A card whose text lexically overlaps DEMO_DIGEST's patterns (repeat killer Warwick,
# post-kill deaths, enemy-territory deaths) so it ranks first even on the HashingEmbedder.
CARD_POST_KILL = """---
id: mental-post-kill-deaths
title: Dying seconds after your own kill
dimension: mental
role: any
rank_band: iron-gold
---
Warwick keeps punishing you seconds after your own kill, deep in enemy territory. That
repeat-killer pattern means you're chasing the next play instead of resetting.
"""

CARD_MID_ONLY = """---
id: mid-only
title: Mid-only card
dimension: macro
role: mid
rank_band: iron-gold
---
Mid-lane advice about repeat killer Warwick punishing you after a kill in enemy territory.
"""

CARD_ADC_ONLY = """---
id: adc-only
title: ADC-only card
dimension: macro
role: adc
rank_band: iron-gold
---
ADC-lane advice about repeat killer Warwick punishing you after a kill in enemy territory.
"""

CARD_ANY_ROLE = """---
id: universal-any
title: Universal card
dimension: macro
role: any
rank_band: iron-gold
---
Universal advice about repeat killer Warwick punishing you after a kill in enemy territory.
"""


def _write(folder: Path, name: str, text: str) -> Path:
    path = folder / name
    path.write_text(text, encoding="utf-8")
    return path


def _kb_env(tmp_path, monkeypatch, cards: dict[str, str]):
    content = tmp_path / "kb"
    content.mkdir()
    for name, text in cards.items():
        _write(content, name, text)
    monkeypatch.setenv("KB_CONTENT_DIR", str(content))
    monkeypatch.setenv("KB_INDEX_PATH", str(tmp_path / "kb_index.json"))
    kb_retrieval.reset_cache()
    kb_ingest.build_index()


def test_playbook_block_injected_when_kb_has_matching_card(tmp_path, monkeypatch):
    _kb_env(tmp_path, monkeypatch, {"mental-post-kill-deaths.md": CARD_POST_KILL})

    fake = FakeLLMProvider()
    coach.run_conversation(DEMO_DIGEST, [], "why did I lose?", fake)

    assert "COACH'S PLAYBOOK" in fake.system
    assert "Dying seconds after your own kill" in fake.system

    fake2 = FakeLLMProvider()
    coach.run_session(DEMO_DIGEST, fake2)

    assert "COACH'S PLAYBOOK" in fake2.system
    assert "Dying seconds after your own kill" in fake2.system

    kb_retrieval.reset_cache()


def test_no_index_system_prompt_is_byte_identical_to_pre_retrieval(tmp_path, monkeypatch):
    monkeypatch.setenv("KB_INDEX_PATH", str(tmp_path / "does-not-exist.json"))
    kb_retrieval.reset_cache()

    fake = FakeLLMProvider()
    coach.run_conversation(DEMO_DIGEST, [], "why did I lose?", fake)
    expected_conversation_system = (
        f"{coach.SYSTEM_PROMPT}\n\n"
        f"{coach._context_block(True, 1)}\n\n"
        "--- GROUNDING: THE GAME UNDER REVIEW ---\n"
        "Everything below is the objective digest of the game you are coaching. Reason\n"
        "only over this evidence. Do not invent stats it does not contain.\n\n"
        f"{coach._format_digest(DEMO_DIGEST, 1)}"
    )
    assert fake.system == expected_conversation_system
    assert "PLAYBOOK" not in fake.system

    fake2 = FakeLLMProvider()
    coach.run_session(DEMO_DIGEST, fake2)
    expected_session_system = f"{coach.SYSTEM_PROMPT}\n\n{coach._context_block(True, 1)}"
    assert fake2.system == expected_session_system
    assert "PLAYBOOK" not in fake2.system

    kb_retrieval.reset_cache()


def test_role_mapping_retrieves_mid_and_any_not_adc(tmp_path, monkeypatch):
    _kb_env(tmp_path, monkeypatch, {
        "mid-only.md": CARD_MID_ONLY,
        "adc-only.md": CARD_ADC_ONLY,
        "universal-any.md": CARD_ANY_ROLE,
    })

    # DEMO_DIGEST['player']['role'] == "MIDDLE" -> maps to kb role "mid".
    playbook = coach._playbook_block(DEMO_DIGEST, None)

    assert "Mid-only card" in playbook
    assert "Universal card" in playbook
    assert "ADC-only card" not in playbook

    kb_retrieval.reset_cache()


def test_retrieval_failure_degrades_to_no_playbook(monkeypatch):
    """The KB must never break coaching: an embedder/network failure mid-retrieve
    behaves exactly like an empty index — no playbook, coaching proceeds."""
    def boom(*args, **kwargs):
        raise RuntimeError("embedder exploded")

    monkeypatch.setattr(coach, "kb_retrieve", boom)

    fake = FakeLLMProvider()
    reply = coach.run_conversation(DEMO_DIGEST, [], "why did I lose?", fake)

    assert reply == "fake coach reply"
    assert "PLAYBOOK" not in fake.system


def test_kb_role_mapping_table():
    assert coach._kb_role("TOP") == "top"
    assert coach._kb_role("JUNGLE") == "jungle"
    assert coach._kb_role("MIDDLE") == "mid"
    assert coach._kb_role("BOTTOM") == "adc"
    assert coach._kb_role("UTILITY") == "support"
    assert coach._kb_role("SOMETHING_UNEXPECTED") is None
