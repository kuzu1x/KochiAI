# KochiAI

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

The browser calls Next.js `/api/chat`; Next.js proxies to the Python engine at
`KOCHI_ENGINE_URL` (default `http://127.0.0.1:8000`). Riot and LLM keys stay in the
engine only.
