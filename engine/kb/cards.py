"""Parse authored Markdown cards into ``KBCard`` records.

A card is simple frontmatter (``--- key: value ... ---``) + a Markdown body. The parser is
deliberately dependency-free: the frontmatter is flat ``key: value`` lines (no nested YAML),
which is all the card template uses. Trailing ``# ...`` guidance comments on enum-ish keys are
stripped (so a card copied from the template still parses if the author left a comment in).
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path

# repo-root kb/ by default:  engine/kb/cards.py -> parents[2] == repo root
DEFAULT_CONTENT_DIR = Path(__file__).resolve().parents[2] / "kb"

_SKIP = {"readme.md", "_template.md"}
_TAG_KEYS = ("layer", "dimension", "role", "rank_band", "volatility", "patch", "source")
_COMMENT = re.compile(r"\s+#.*$")          # trailing "   # guidance" comment
_FREEFORM = {"source", "title"}            # never strip "#" from these (URLs, prose)


@dataclass
class KBCard:
    id: str
    title: str
    body: str
    tags: dict      # layer, dimension, role, rank_band, volatility, patch, source
    path: str

    @property
    def text(self) -> str:
        """What we embed / retrieve on: the title plus the body."""
        return f"{self.title}\n\n{self.body}".strip()


def content_dir() -> Path:
    """The folder holding the cards; overridable via ``KB_CONTENT_DIR`` (used in tests)."""
    return Path(os.getenv("KB_CONTENT_DIR", str(DEFAULT_CONTENT_DIR)))


def _parse_frontmatter(raw: str) -> tuple[dict, str]:
    """Return (frontmatter dict, body). Tolerant of a missing frontmatter block."""
    stripped = raw.lstrip()
    if stripped.startswith("---"):
        rest = stripped[3:]
        end = rest.find("\n---")
        if end != -1:
            block, body = rest[:end], rest[end + 4:]
            fm: dict = {}
            for line in block.splitlines():
                if ":" not in line or not line.strip():
                    continue
                key, _, val = line.partition(":")
                key, val = key.strip(), val.strip()
                if key not in _FREEFORM:
                    val = _COMMENT.sub("", val).strip()
                val = val.strip().strip('"').strip("'")
                fm[key] = None if val.lower() in {"null", "none", ""} else val
            return fm, body.lstrip("\n").strip()
    return {}, raw.strip()


def load_card(path: Path) -> KBCard:
    fm, body = _parse_frontmatter(path.read_text(encoding="utf-8"))
    card_id = fm.get("id") or path.stem
    return KBCard(
        id=card_id,
        title=fm.get("title") or card_id,
        body=body,
        tags={k: fm.get(k) for k in _TAG_KEYS},
        path=str(path),
    )


def load_cards(directory: Path | None = None) -> list[KBCard]:
    """Load every card under the content dir, skipping README/_template and ``_``-prefixed files."""
    directory = Path(directory) if directory else content_dir()
    if not directory.exists():
        return []
    return [
        load_card(p)
        for p in sorted(directory.rglob("*.md"))
        if p.name.lower() not in _SKIP and not p.name.startswith("_")
    ]
