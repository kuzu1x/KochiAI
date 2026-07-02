"""Query the KB index. This is the interface the coach will call.

    from kb.retrieval import retrieve
    cards = retrieve("greedy after kills", dimension="mental", role="mid", rank_band="iron-gold")

The persisted index + matching embedder are loaded lazily and cached. A missing or empty index
returns ``[]`` - so wiring this into the coach is safe before any cards exist (the coach simply
behaves as it does today). ``reset_cache()`` exists for tests.
"""
from __future__ import annotations

import logging
from functools import lru_cache

from kb.embeddings import Embedder, select_embedder
from kb.store import VectorStore

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def _load() -> tuple[VectorStore | None, Embedder, bool]:
    embedder = select_embedder()
    try:
        store = VectorStore.load()
    except FileNotFoundError:
        return None, embedder, False
    mismatch = bool(store.embedder_name) and store.embedder_name != embedder.name
    if mismatch:
        logger.warning(
            "KB index was built with %r but %r is active - re-run `python -m kb.ingest`.",
            store.embedder_name, embedder.name,
        )
    return store, embedder, mismatch


def retrieve(
    query: str, *, dimension: str | None = None, role: str | None = None,
    rank_band: str | None = None, k: int = 4,
) -> list[dict]:
    """Top-k KB cards for a query, narrowed by the diagnosed leak's tags. Empty index,
    missing index, or an index/query embedder mismatch -> [] (mismatched vectors - e.g.
    hashing-256 vs gemini-768 - would otherwise zip-truncate into meaningless similarity)."""
    store, embedder, mismatch = _load()
    if store is None or not store.records or mismatch:
        return []
    [query_vec] = embedder.embed([query])
    hits = store.search(
        query_vec, k=k, filters={"dimension": dimension, "role": role, "rank_band": rank_band},
    )
    return [
        {"id": r.id, "title": r.title, "text": r.text, "tags": r.tags, "score": round(score, 4)}
        for score, r in hits
    ]


def reset_cache() -> None:
    """Drop the cached index/embedder (call after re-ingesting, or between tests)."""
    _load.cache_clear()
