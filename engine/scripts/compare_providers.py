#!/usr/bin/env python3
"""
Run the same digest through Claude and Gemini and print both responses
so we can judge coaching quality side by side.

Usage (from engine/ directory):
    python scripts/compare_providers.py
    python scripts/compare_providers.py LA1_1727862621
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
from providers.gemini_provider import GeminiProvider

FIXTURES_DIR = Path(__file__).parent.parent / "fixtures"


def main() -> None:
    match_id = _resolve_match_id()
    digest_path = FIXTURES_DIR / f"{match_id}_digest.json"

    if not digest_path.exists():
        print(f"Digest not found for {match_id}. Run build_digest.py first.")
        sys.exit(1)

    with open(digest_path, encoding="utf-8") as f:
        digest = json.load(f)

    p = digest["player"]
    header = f"{p['champion']} {p['role']}  {'WIN' if p['win'] else 'LOSS'}  |  match {match_id}"
    print(f"\n{header}")
    print("=" * 64)

    # ── Claude ────────────────────────────────────────────────────────────────
    claude_key = os.getenv("ANTHROPIC_API_KEY", "")
    if claude_key:
        claude_model = os.getenv("COACH_MODEL", "claude-sonnet-4-6")
        try:
            print(f"\n>>> CLAUDE  ({claude_model})\n")
            claude_response = run_session(digest, ClaudeProvider(claude_key, claude_model))
            print(claude_response)
        except Exception as e:
            print(f"Claude error: {e}")
    else:
        print("\nClaude: ANTHROPIC_API_KEY not set — skipping.")

    print("\n" + "=" * 64)

    # ── Gemini ────────────────────────────────────────────────────────────────
    gemini_key = os.getenv("GEMINI_API_KEY", "")
    if gemini_key:
        gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
        try:
            print(f"\n>>> GEMINI  ({gemini_model})\n")
            gemini_response = run_session(digest, GeminiProvider(gemini_key, gemini_model))
            print(gemini_response)
        except Exception as e:
            print(f"Gemini error: {e}")
    else:
        print("\nGemini: GEMINI_API_KEY not set — skipping.")

    print("\n" + "=" * 64)
    print("M1 check: which response would a real player find more useful?")


def _resolve_match_id() -> str:
    if len(sys.argv) > 1:
        return sys.argv[1]
    files = sorted(FIXTURES_DIR.glob("*_digest.json"))
    if not files:
        print("No digest found. Run build_digest.py first.")
        sys.exit(1)
    return files[-1].stem.replace("_digest", "")


if __name__ == "__main__":
    main()
