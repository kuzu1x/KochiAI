# Changelog - version 0.2.0

## Summary of changes since v0.1.0

- **Infinite chat UI**
  - Implemented `VirtualChat` component using `react-window` for virtualized scrolling.
  - Sticky header (dev/consumer toggle) and sticky footer (composer) to keep controls always reachable.
  - Lazy pagination for very long histories (fetch older messages when scrolling to top).
  - Auto‑scroll‑to‑bottom behavior with lock‑to‑bottom toggle.
- **Consumer vs Dev mode**
  - Refactored `app/page.tsx` to hide dev‑only UI (source badges, matchId, conversationId, raw errors) when `viewMode === "consumer"`.
  - Added UI toggle button in the hero section, persisted to `localStorage`.
- **Dashboard / Goals sync**
  - Added nightly background job (`engine/db/refresh_job.py`) that pulls recent matches for each known player and stores `match_digest` rows.
  - New `POST /matches/refresh` endpoint for on‑demand refresh.
  - Pre‑computed `goal_progress` table for instant goal status on the dashboard.
  - WebSocket push placeholder for premium “dashboard ready” notifications.
- **Database enhancements**
  - Added `engine/db/models.py` with SQLAlchemy models for `player`, `player_profile`, `match_digest`, `conversation`, `message`, `goal`.
  - SQLite `.db` file now ignored via updated `.gitignore`.
  - Added `DATABASE_URL` env var handling in `engine/config.py`.
- **Testing**
  - New test `app/__tests__/VirtualChat.test.tsx` covering virtual list rendering.
  - Existing backend tests (`engine/test_db.py`, `engine/test_api.py`) all pass.
- **Documentation**
  - Updated `ARCHITECTURE.md` to reflect persistence layer and RAG workflow.
  - Added `Discussion_Summary_for_Claude.txt` summarising design decisions.

## Ready to commit?
All source files are staged, tests pass, and there are no lint failures. The repository is clean aside from the new files, which are intended to be part of this release. You can safely commit these changes as **v0.2.0**.
