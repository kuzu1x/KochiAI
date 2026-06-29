"""A tiny vector store: in-memory records persisted as JSON, pure-Python cosine.

At v0.1 scale (tens of cards) this is all we need - no pgvector / sqlite-vec dependency. The
*interface* (add / search / save / load) is what stays stable; the backend can be swapped for
pgvector later without touching callers. Vectors are stored L2-normalized at embed time, so
cosine similarity is just the dot product.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, asdict
from pathlib import Path

# engine/kb/store.py -> parents[1] == engine/ ; the index is a derived artifact (gitignored).
DEFAULT_INDEX_PATH = Path(__file__).resolve().parents[1] / "kb_index.json"


@dataclass
class Record:
    id: str
    title: str
    text: str
    tags: dict
    vector: list[float]


def index_path() -> Path:
    """Where the index is read/written; overridable via ``KB_INDEX_PATH`` (used in tests)."""
    return Path(os.getenv("KB_INDEX_PATH", str(DEFAULT_INDEX_PATH)))


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def _matches(tags: dict, filters: dict) -> bool:
    """A card passes a filter when its tag equals the wanted value OR the card's tag is
    'any'/None - so a universal (role: any) card still applies to a mid-lane query."""
    for key, want in filters.items():
        have = tags.get(key) or "any"
        if str(have).lower() in {"any", "all"}:
            continue
        if str(have).lower() != str(want).lower():
            return False
    return True


class VectorStore:
    def __init__(self, embedder_name: str = "", dim: int = 0):
        self.embedder_name = embedder_name
        self.dim = dim
        self.records: list[Record] = []

    def add(self, record: Record) -> None:
        self.records.append(record)

    def search(
        self, query_vec: list[float], k: int = 4, filters: dict | None = None
    ) -> list[tuple[float, Record]]:
        active = {kk: vv for kk, vv in (filters or {}).items() if vv}
        hits = [
            (_dot(query_vec, r.vector), r)
            for r in self.records
            if _matches(r.tags, active)
        ]
        hits.sort(key=lambda h: h[0], reverse=True)
        return hits[:k]

    def save(self, path: Path | None = None) -> Path:
        path = path or index_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(
                {"embedder": self.embedder_name, "dim": self.dim,
                 "records": [asdict(r) for r in self.records]},
                indent=2,
            ),
            encoding="utf-8",
        )
        return path

    @classmethod
    def load(cls, path: Path | None = None) -> "VectorStore":
        data = json.loads(Path(path or index_path()).read_text(encoding="utf-8"))
        store = cls(embedder_name=data.get("embedder", ""), dim=data.get("dim", 0))
        store.records = [Record(**r) for r in data.get("records", [])]
        return store
