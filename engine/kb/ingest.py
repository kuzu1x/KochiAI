"""Build the KB vector index from the authored Markdown cards.

    python -m kb.ingest            # read repo-root kb/, write engine/kb_index.json
    python -m kb.ingest --dry-run  # parse + report, write nothing

Idempotent: it rebuilds the whole index from source each run, so re-ingesting after editing
cards just replaces the store cleanly. The index is a derived artifact (gitignored) - the
Markdown under ``kb/`` is the source of truth.
"""
from __future__ import annotations

import argparse

from kb.cards import content_dir, load_cards
from kb.embeddings import select_embedder
from kb.store import Record, VectorStore, index_path


def build_index(*, dry_run: bool = False) -> VectorStore:
    cards = load_cards()
    embedder = select_embedder()
    store = VectorStore(embedder_name=embedder.name, dim=getattr(embedder, "dim", 0))

    if cards:
        vectors = embedder.embed([c.text for c in cards])
        for card, vec in zip(cards, vectors):
            store.add(Record(id=card.id, title=card.title, text=card.text, tags=card.tags, vector=vec))

    if not dry_run:
        store.save()
    return store


def main() -> None:
    ap = argparse.ArgumentParser(description="Build the KB vector index from kb/ cards.")
    ap.add_argument("--dry-run", action="store_true", help="parse + report, write nothing")
    args = ap.parse_args()

    store = build_index(dry_run=args.dry_run)
    where = "(dry run, not written)" if args.dry_run else str(index_path())
    print(f"KB ingest: {len(store.records)} card(s) from {content_dir()}")
    print(f"  embedder: {store.embedder_name} (dim {store.dim})")
    print(f"  index:    {where}")
    if not store.records:
        print("  NOTE: no cards found yet - write some under kb/ (see kb/README.md).")


if __name__ == "__main__":
    main()
