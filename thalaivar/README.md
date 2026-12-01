# THALAIVAR

THALAIVAR is a local-first AI companion for M2028. It runs on your own machine, talks to your own Ollama model, and gives M2028 a chat panel that can read your full app snapshot and actively operate timers, habits, tasks, checklists, savings goals, notes, medicines, study trackers, theme, and navigation when asked.

It is deliberately boring in the right places: no cloud account, no telemetry, strict allowlisted app actions with confirmation before destructive deletes, and no secrets in the browser.

## What is in this folder

| Path | Purpose |
|---|---|
| `server/` | Zero-dependency Node backend: HTTP API, SSE streaming, SQLite storage, memory, tools, `actions.js` validator, security |
| `prompts/thalaivar.md` | The personality and behaviour prompt |
| `scripts/build-model.js` | Builds the Ollama model from the prompt |
| `test/` | Node test suite for memory, prompt safety and the HTTP server |
| `.env.example` | Every supported environment variable |

The browser side lives at the repo root:

| File | Purpose |
|---|---|
| `thalaivar.js` | Chat panel, history, memory, settings, M2028 context collection |
| `thalaivar.css` | Panel styles, themed with M2028's existing CSS variables |

## Architecture

```text
Browser (GitHub Pages or http://127.0.0.1:8787)
  M2028 app
    + thalaivar.js / thalaivar.css
        |
        | fetch + Server-Sent Events
        v
  THALAIVAR backend (Node, 127.0.0.1:8787 by default)
    + node:sqlite  (conversations, messages, memories, audit log)
    + Ollama       (thalaivar:latest, nomic-embed-text)
```

The backend is the only component that talks to Ollama. The browser never receives provider credentials.

GitHub Pages is HTTPS. Modern browsers treat `http://127.0.0.1` and `http://localhost` as trustworthy origins, so the hosted page can normally call the local backend. If your browser blocks it, or you want to use THALAIVAR away from this machine, use the tunnel or VPS options below.

## Requirements

- Node.js 22.5 or newer (`node:sqlite`, `process.loadEnvFile`)
- Ollama running locally
- Windows PowerShell 5.1 or newer for the optional auto-start scripts
- Models:
  - `qwen2.5:3b` (base for the custom model)
  - `nomic-embed-text` (memory embeddings)

A 4 GB GPU is enough for the 3B Q4 model. The model is tuned within this machine's limits: the personality, app knowledge and safety rules are baked into `thalaivar:latest` through the Ollama Modelfile and `prompts/thalaivar.md`. Weight-level LoRA fine-tuning is intentionally not used because it does not fit safely in 4 GB VRAM; the Modelfile layer gives the behaviour change without risking the base model.

## Quick start

```bash
cd thalaivar
npm start
```

Then open `http://127.0.0.1:8787/`. The backend serves the M2028 app and the API from the same origin, so the default settings work immediately.

You can also open the GitHub Pages app and set the backend URL to `http://127.0.0.1:8787` in THALAIVAR settings.

The THALAIVAR switch in Customize turns the AI on or off. When it is off, the homepage button disappears entirely and no chat or model requests are sent; the preference is remembered per device. Turn it back on from the same Customize switch.

### Auto-start when the laptop is on

The browser cannot start local programs, so Windows starts them at sign-in instead. Install the per-user startup shortcut once:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1
```

At each sign-in the hidden `scripts/start-thalaivar.ps1` watchdog starts and keeps THALAIVAR healthy in the background:

1. Starts `ollama serve` if the Ollama API is not already up.
2. Starts the THALAIVAR backend if `/api/health` is not already healthy.
3. Calls `POST /api/warmup` so `thalaivar:latest` is loaded into memory for 30 minutes.
4. Starts the free Cloudflare quick tunnel and publishes its current URL to the unlisted THALAIVAR GitHub Gist (`ad96bb04ec7472abd05bd6a9d960a585`), so the GitHub Pages app can find it automatically with a single `main` repository branch.
5. Continues monitoring cleanly in the background via sign-in launch, Windows session unlock, and a 5-minute Task Scheduler keepalive check (120-second local check, 3-minute remote tunnel probe, DHCP/network address events, and local `cloudflared` error detection) and automatically heals Ollama, the backend, or the tunnel after laptop boot, sleep/wake, or Wi-Fi reconnects; the frontend also backs off and auto-recovers from offline to `Online` automatically even while the chat panel is closed.

It reads `thalaivar/.env` for the port, model and API token, caps `thalaivar/data/autostart.log` and `thalaivar/data/tunnel.log` at 128 KB, and prunes stale rotated logs older than 2 hours. No administrator rights are needed. To remove it:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1 -Uninstall
```

THALAIVAR only works while this laptop is powered on and you are signed in; the model runs locally, so it cannot answer when the machine is asleep or off.

The Customize on/off choice is stored per browser. It stops chat and model requests from that browser but does not remove the Windows shortcut; run the uninstall command above if you want the backend to stop starting at sign-in.

### Build or rebuild the model

```bash
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
npm run build:model
```

`build:model` does three things:

1. Generates a Modelfile from `prompts/thalaivar.md`.
2. Backs up the existing `thalaivar` model as `thalaivar-base` (first run only).
3. Creates `thalaivar:latest`.

To change the personality, edit `prompts/thalaivar.md` and run `npm run build:model` again. Existing conversations are unaffected.

### Tuning within limits

- `thalaivar:latest` is a custom Ollama model built from `qwen2.5:3b` with a system prompt and inference parameters.
- This is the practical fine-tuning layer for a 4 GB GPU: it changes identity, tone, app knowledge and safety behaviour without training weights.
- `thalaivar-base:latest` is kept as the untouched backup. To compare, run `ollama run thalaivar-base "Who are you?"`.
- If you later move to a larger GPU, a LoRA/QLoRA adapter can be trained separately and layered on top; the backend and frontend do not need to change.

## Configuration

Copy `.env.example` to `thalaivar/.env` and edit it. The server loads that file on startup. Never commit `.env`.

| Variable | Default | Notes |
|---|---|---|
| `THALAIVAR_HOST` | `127.0.0.1` | Non-loopback bind requires a token |
| `THALAIVAR_PORT` | `8787` | |
| `THALAIVAR_API_TOKEN` | empty | Required for any non-loopback bind; optional for signed-in accounts |
| `SUPABASE_URL` | empty | Supabase project URL for automatic account sign-in |
| `SUPABASE_ANON_KEY` | empty | Public Supabase anon key; safe in the browser |
| `THALAIVAR_ALLOWED_EMAILS` | empty | `*` for any signed-in M2028 account, or comma-separated emails |
| `THALAIVAR_ALLOWED_ORIGINS` | GitHub Pages + local dev ports | Comma-separated browser origins |
| `THALAIVAR_SERVE_STATIC` | `1` | Serve the M2028 app from the backend |
| `THALAIVAR_PROVIDER` | `ollama` | `ollama` or `openai` |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Keep Ollama on localhost |
| `OLLAMA_MODEL` | `thalaivar` | |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | |
| `OPENAI_BASE_URL` | empty | Required when provider is `openai` |
| `OPENAI_API_KEY` | empty | Server-side only |
| `OPENAI_MODEL` | empty | Required when provider is `openai` |
| `OPENAI_EMBED_MODEL` | empty | Optional; keyword retrieval is the fallback |
| `THALAIVAR_DB_PATH` | `./data/thalaivar.db` | Local SQLite store for chats, memories and audit log |
| `THALAIVAR_CHAT_RETENTION_DAYS` | `90` | Automatically deletes chats older than this many days |
| `THALAIVAR_MAX_MESSAGE_CHARS` | `8000` | |
| `THALAIVAR_HISTORY_LIMIT` | `20` | Messages sent back to the model |
| `THALAIVAR_MEMORY_LIMIT` | `8` | Memories injected per request; `0` disables |
| `THALAIVAR_MAX_BODY_BYTES` | `262144` | Request body cap |
| `THALAIVAR_REQUEST_TIMEOUT_MS` | `180000` | Chat timeout |
| `THALAIVAR_EMBED_TIMEOUT_MS` | `20000` | Embedding timeout |
| `THALAIVAR_RATE_LIMIT_PER_MIN` | `60` | All API requests per IP |
| `THALAIVAR_CHAT_LIMIT_PER_MIN` | `15` | Chat requests per IP |

Generate a token with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## API

All `/api` routes require `Authorization: Bearer <token>` when authentication is configured. Signed-in M2028 accounts send their Supabase access token automatically; the backend verifies it with Supabase and checks the email against `THALAIVAR_ALLOWED_EMAILS`. Guests or unsigned devices can still use the `THALAIVAR_API_TOKEN` access code from THALAIVAR settings. The browser sends these tokens only to the backend.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Provider/model/embedding status |
| `GET` | `/api/models` | Installed models |
| `POST` | `/api/warmup` | Load the selected model and keep it warm for 30 minutes |
| `POST` | `/api/chat` | Stream a reply as SSE (`meta`, `token`, `done`, `error`) |
| `GET` | `/api/conversations` | Recent conversations |
| `GET` | `/api/conversations/:id` | Conversation + messages |
| `PATCH` | `/api/conversations/:id` | Rename |
| `DELETE` | `/api/conversations/:id` | Delete |
| `GET` | `/api/memories` | List saved memories |
| `POST` | `/api/memories` | Create (deduplicated) |
| `PATCH` | `/api/memories/:id` | Edit |
| `DELETE` | `/api/memories/:id` | Delete |
| `GET` | `/api/tools` | Allowlisted tools |
| `POST` | `/api/tools/:name` | Run a tool; destructive tools need `confirm: true` |
| `GET` | `/api/audit` | Recent audit entries |

Example:

```bash
curl -N http://127.0.0.1:8787/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"Plan my day in three priorities."}'
```

With a token:

```bash
curl -N http://127.0.0.1:8787/api/chat \
  -H "Authorization: Bearer $THALAIVAR_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"What am I neglecting?"}'
```

## Memory and Storage

- Chat history (`conversations` and `messages`), saved memories, and audit entries are stored in the local SQLite database (`thalaivar/data/thalaivar.db` by default).
- Chats inactive for more than 90 days (`THALAIVAR_CHAT_RETENTION_DAYS`) are automatically deleted on server startup and every 6 hours while running; SQLite WAL growth is capped at 1 MB and checkpointed, and old audit entries are trimmed.
- Memories are saved only when you explicitly save them, or when you start a chat message with `remember ...`.
- New memories are checked against existing ones using normalized text and embedding similarity; near-duplicates are rejected.
- Retrieval uses embeddings with a keyword fallback.
- Memories live in the local SQLite database and can be edited or deleted from the Memory tab.
- The chat prompt escapes user data and memory text and wraps it in delimiters so stored content cannot break out and inject instructions.

## Security model

- Binds to `127.0.0.1` by default.
- Refuses to bind to a non-loopback address unless `THALAIVAR_API_TOKEN` is set.
- Bearer token comparison uses SHA-256 and `timingSafeEqual`.
- CORS allowlist for browser origins; unknown origins receive `403`.
- Per-IP rate limits for all API traffic and for chat separately.
- Request body and message size limits.
- The static server exposes an explicit allowlist of M2028 files only. It never serves `.env`, the SQLite database, backend source, or arbitrary paths.
- Tools are allowlisted and read-only except `delete_memory`, which requires explicit confirmation.
- Tool and chat events are written to a local audit log.
- No shell execution, file access, browser control or OS automation tools are registered.

## Deploying the frontend

The frontend is static and deploys with M2028 on GitHub Pages:

1. Commit `thalaivar.js`, `thalaivar.css`, the `index.html` script/style tags, and the `sw.js` asset list/version bump.
2. Push to `main` (GitHub Pages deploys from `main`).
3. Open the app twice so the new service worker cache is installed.

The backend stays on your machine. GitHub Pages publishes the repository contents, so never commit `.env` or the database. Both are in `.gitignore`.

## Remote access

### Option A: Cloudflare Tunnel (recommended)

Run the backend on loopback with a token, then expose it through a tunnel:

```bash
cloudflared tunnel --url http://127.0.0.1:8787
```

In `thalaivar/.env`:

```env
THALAIVAR_HOST=127.0.0.1
THALAIVAR_API_TOKEN=<long random token>
```

Set the tunnel's HTTPS URL and the token in THALAIVAR settings. The browser origin is still `https://aviatcode.github.io`, so the default CORS allowlist keeps working. If you also serve the frontend through the tunnel, add that tunnel origin to `THALAIVAR_ALLOWED_ORIGINS`.

### Option B: VPS with HTTPS

Run the backend on the VPS, keep it behind Caddy/nginx with TLS, set a strong token, and add your frontend origin to `THALAIVAR_ALLOWED_ORIGINS`. Do not expose Ollama itself to the internet.

### Option C: Hosted OpenAI-compatible provider

```env
THALAIVAR_PROVIDER=openai
OPENAI_BASE_URL=https://your-provider.example/v1
OPENAI_API_KEY=<server-side key>
OPENAI_MODEL=<model name>
OPENAI_EMBED_MODEL=<embedding model, optional>
```

The browser still talks only to your backend. If embeddings are unavailable, memory retrieval falls back to keywords.

## Tests

```bash
npm test
npm run check
```

`npm test` runs the memory, prompt-safety and HTTP server suites. `npm run check` syntax-checks every backend file and the frontend module.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Offline` | Make sure the host device is awake and THALAIVAR is running |
| THALAIVAR button is missing | Turn it back on with the Customize switch; nothing is sent while it is off |
| AI does not start after sign-in | Run `scripts/install-autostart.ps1`, then check `data/autostart.log` |
| `AI is not ready` | Wait for startup, or `ollama pull qwen2.5:3b && npm run build:model` |
| `AI is starting` | Start Ollama (`ollama serve`) and check `OLLAMA_URL` |
| `Sign in to connect` / `401` | Sign in to M2028, add your email to `THALAIVAR_ALLOWED_EMAILS`, or use `THALAIVAR_API_TOKEN` as the access code |
| CORS `403` | Add the page origin to `THALAIVAR_ALLOWED_ORIGINS` |
| GitHub Pages cannot reach the backend | Use a tunnel; some browsers block HTTPS-to-HTTP localhost |
| Old frontend still loads | Bump `VERSION` in `sw.js`, redeploy, reopen twice |
| Port already in use | Change `THALAIVAR_PORT`, then update the frontend endpoint |

## Privacy and limitations

- Conversations, memories and audit entries are stored locally in SQLite.
- Context sharing is a per-device toggle in THALAIVAR settings.
- Signed-in sessions connect automatically; the manual access code is kept in `sessionStorage` unless "Remember this access code" is enabled.
- This is a single-user backend. It is not a multi-tenant service.
- The 3B model is fast and private, but it is not a frontier model. Treat its advice as a draft, not an authority.
- THALAIVAR operates only within allowlisted M2028 app actions (with one-tap user confirmation before destructive deletes) and has no shell, OS, or arbitrary script execution tools.
- AI features require the backend and Ollama on this laptop. The rest of M2028 still works offline.
- THALAIVAR answers only while this laptop is on and you are signed in. The startup shortcut warms the model automatically; the Customize switch hides the assistant and stops all requests when you want it off.
