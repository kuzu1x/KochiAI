# KochiAI

[![CI](https://github.com/kuzu1x/KochiAI/actions/workflows/ci.yml/badge.svg)](https://github.com/kuzu1x/KochiAI/actions/workflows/ci.yml)

The personal AI esports coach.

## Local prototype

Install web dependencies:

```bash
npm install
```

Install engine dependencies from the `engine` folder:

```bash
pip install -r requirements.txt
```

Copy `engine/.env.example` to `engine/.env` and add server-side keys when you want real
Riot or LLM calls. The UI still runs without keys by using a sanitized demo digest and
local fallback.

Run both services, opening one command window for the engine and one for the web app:

```bat
scripts\start-kochi-full.cmd
```

Or run them separately in two terminals:

```bat
scripts\start-kochi-engine.cmd
scripts\start-kochi-dev.cmd
```

Open `http://127.0.0.1:3000`.

When you are done, stop everything with:

```bat
scripts\stop-kochi.cmd
```

Closing a server window does **not** reliably kill it on Windows — both `next dev` and
`uvicorn --reload` run the real server in a child process that survives as a windowless
orphan, holding its port and growing in memory (this is what makes the PC slow over
time). `stop-kochi.cmd` tree-kills whatever holds ports 3000/8000 and sweeps any
node/python process running from this project, so avoid running it while a test run is
in flight. `start-kochi-full.cmd --restart` does a stop-then-start in one go.

The browser calls Next.js `/api/chat`; Next.js proxies to the Python engine at
`KOCHI_ENGINE_URL` (default `http://127.0.0.1:8000`). Riot and LLM keys stay in the
engine only.

Prototype flows available in the UI:

- Demo review: uses the sanitized demo Match Digest.
- Cached review: lists cached digests from the engine and keeps follow-up questions grounded
  to the selected `match_id`.
- Riot ID review: sends `gameName#tagLine`, region, and ranked-game index through the
  server-side engine so Riot calls and keys never reach the browser.

If Riot, match ID lookup, the cache, or the LLM provider fails, the chat shows the engine
error instead of hiding it behind a canned answer.
