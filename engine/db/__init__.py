"""Persistence layer (SQLAlchemy).

One schema behind a DATABASE_URL: SQLite for local/beta, Postgres for production
(same models, swap the URL). JSON columns keep digests + profile ML-ready (Phase 4).
See ARCHITECTURE.md §7.
"""
