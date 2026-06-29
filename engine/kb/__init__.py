"""KB subsystem: turn authored Markdown cards into a queryable vector index the coach
retrieves from.

Two things share the name "kb" — keep them straight:
  - this package (``engine/kb/``)   = the CODE  (parse, embed, store, retrieve).
  - the repo-root ``kb/`` folder     = the CONTENT (Markdown cards, the source of truth).

The index is a *derived* artifact, rebuildable from the content at any time:
    python -m kb.ingest          # read repo-root kb/, write engine/kb_index.json
    from kb.retrieval import retrieve

See ``../kb/README.md`` (authoring) and ``KNOWLEDGE_BASE.md`` (strategy).
"""
from kb.cards import KBCard, load_cards
from kb.retrieval import retrieve

__all__ = ["KBCard", "load_cards", "retrieve"]
