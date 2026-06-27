"""Pytest setup — runs before any test module imports.

Points the engine at a single throwaway SQLite DB and forces the deterministic
local fallback, so the whole suite runs offline, with no keys, no network, and
no collision between test files over the DB engine singleton.
"""
import os
import tempfile
from pathlib import Path

os.environ["COACH_DISABLE_LLM"] = "1"
# Quota off by default so the suite isn't gated; the quota test re-enables it locally.
os.environ["COACH_QUOTA_DISABLED"] = "1"

_TEST_DB = Path(tempfile.gettempdir()) / "kochi_pytest.db"
if _TEST_DB.exists():
    _TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB}"
