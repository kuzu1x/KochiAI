#!/usr/bin/env python3
"""
Task 3 — Coaching loop, no UI.

Loads a match digest, feeds it to the coach (LLM), and prints the diagnosis.
This is the M1 validation moment.

Usage (from engine/ directory):
    python scripts/run_coaching_session.py
    python scripts/run_coaching_session.py LA1_1727862621
"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from dotenv import load_dotenv
load_dotenv(encoding="utf-8")

from coach import run_session
from providers.claude_provider import ClaudeProvider

FIXTURES_DIR = Path(__file__).parent.parent / "fixtures"


def main() -> None:
    match_id = _resolve_match_id()
    digest_path = FIXTURES_DIR / f"{match_id}_digest.json"

    if not digest_path.exists():
        print(f"Digest not found for {match_id}. Run scripts/build_digest.py first.")
        sys.exit(1)

    with open(digest_path, encoding="utf-8") as f:
        digest = json.load(f)

    api_key = os.getenv("ANTHROPIC_API_KEY", "")
    if not api_key:
        print("ANTHROPIC_API_KEY not set. Add it to engine/.env and retry.")
        sys.exit(1)

    model = os.getenv("COACH_MODEL", "claude-sonnet-4-6")
    llm   = ClaudeProvider(api_key=api_key, model=model)

    p = digest["player"]
    print(f"\nCoaching session: {p['champion']} {p['role']}  {'WIN' if p['win'] else 'LOSS'}")
    print(f"Model: {model}")
    print("=" * 64)
    print()

    response = run_session(digest, llm)

    print(response)
    print()
    print("=" * 64)
    print("M1 check: was that sharper and more specific than a general chatbot?")


def _resolve_match_id() -> str:
    if len(sys.argv) > 1:
        return sys.argv[1]
    files = sorted(FIXTURES_DIR.glob("*_digest.json"))
    if not files:
        print("No digest found. Run scripts/build_digest.py first.")
        sys.exit(1)
    return files[-1].stem.replace("_digest", "")


if __name__ == "__main__":
    main()
