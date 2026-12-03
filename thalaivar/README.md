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
        |  Supabase Realtime presence while a site tab is open
        v
  Windows presence watcher (scripts/presence-watcher.js, tiny and always on)
        |  starts/stops the stack
        v
  THALAIVAR backend (Node, 127.0.0.1:8787 by default)
    + node:sqlite  (conversations, messages, memories, audit log)
    + Ollama       (thalaivar:latest, nomic-embed-text)
```

The backend is the only component that talks to Ollama. The browser never receives provider credentials. The watcher is the only process that stays running all the time; Ollama, the backend, and cloudflared are stopped when the site closes.

`thalaivar.js` talks to the backend with fetch + Server-Sent Events in the same diagram (arrow omitted for clarity).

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

### Start only while the website is open

The browser cannot start local programs by itself, so one tiny windowless watcher stays running and watches for the M2028 website. Everything heavy starts only while a site tab is open:

1. `thalaivar.js` publishes a `role: "site"` presence on a Supabase Realtime channel while the app is open (foreground or background), the THALAIVAR switch is on, and you are signed in (or an access code is set). It stops publishing when the tab is closed or navigated away.
2. The watcher (`scripts/presence-watcher.js`, launched hidden by `scripts/presence-hidden.vbs`) starts `start-thalaivar.ps1 -Warm` when the first tab appears: starts `ollama serve` if needed, the backend, warms `thalaivar:latest`, and starts/publishes the Cloudflare tunnel.
3. When the last tab closes or navigates away, the watcher waits `THALAIVAR_PRESENCE_GRACE_SECONDS` (90 seconds by default) and then runs `stop-thalaivar.ps1`: unloads the model, stops the backend, cloudflared, and Ollama (including the tray app), freeing RAM and GPU.
4. While a tab is open, it re-checks and heals the stack every `THALAIVAR_PRESENCE_HEALTH_SECONDS` (60 seconds). If the presence connection has been unreachable for `THALAIVAR_PRESENCE_STALE_SECONDS` (10 minutes), it shuts down as a fail-safe.

Install or refresh the watcher once:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1
```

No administrator rights are needed. The installer registers the `THALAIVAR AI` Task Scheduler task (sign-in, unlock, and a once-a-minute keep-alive) plus a Startup shortcut as a fallback. The watcher holds a PID lock so duplicate launches exit immediately. Ollama, the backend, and cloudflared are started through hidden processes, so nothing flashes a console window.

The tunnel part works exactly as before: the free Cloudflare quick tunnel URL is published to the unlisted THALAIVAR GitHub Gist (`ad96bb04ec7472abd05bd6a9d960a585`) and the GitHub Pages app discovers it automatically. A dead, revoked, or unpublished tunnel is recreated; probe failures must happen twice in a row, restarts are spaced at least 90 seconds apart, and `429 Too Many Requests` pauses new quick tunnels for 10 minutes.

The watcher reads `thalaivar/.env`; its own log is `data/presence.log`, and the stack logs are `data/autostart.log` and `data/tunnel.log` (capped at 128 KB, with stale rotated logs pruned). To remove the autostart task and shortcut:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1 -Uninstall
```

The presence channel is public like the Supabase anon key: it only carries `{ role, at, version }` and starts/stops the local stack. It never carries chats, memories, or credentials, and the backend API still requires authentication.

### Start it manually

To start the stack without the website (for debugging), run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\Acer\Projects\M2028\thalaivar\scripts\start-thalaivar.ps1 -Warm
```

The watcher still enforces the presence rule: if no site tab is open, it will shut the stack down again after the grace period. To keep it running, open the M2028 site (or uninstall autostart). To stop everything immediately:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\Acer\Projects\M2028\thalaivar\scripts\stop-thalaivar.ps1
```

Then open `http://127.0.0.1:8787/` on the laptop, or open the GitHub Pages app and press **Test connection** in THALAIVAR settings. Watch `data/presence.log` to see presence detection and start/stop decisions, and `data/autostart.log` / `data/tunnel.log` for the stack itself.

A plain-text copy of these manual steps is in `C:\Users\Acer\Projects\M2028\THALAIVAR-MANUAL-START.txt`.

THALAIVAR only works while this laptop is powered on and you are signed in; the model runs locally, so it cannot answer while the machine is shut down or hibernated. If the laptop is in Modern Standby with the lid closed, Windows suspends background apps. Also, the site must be open on some device; closing the last tab intentionally frees the laptop.

The Customize on/off choice is stored per browser. Turning THALAIVAR off stops presence tracking, so the watcher shuts the stack down; turning it back on (or signing in / saving an access code) publishes presence again and wakes it. To remove the watcher entirely, run the uninstall command above.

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
| `THALAIVAR_PRESENCE_CHANNEL` | `m2028-thalaivar-presence` | Supabase Realtime channel; must match `PRESENCE_CHANNEL` in `thalaivar.js` |
| `THALAIVAR_PRESENCE_GRACE_SECONDS` | `90` | Wait after the last site tab disappears before shutting down |
| `THALAIVAR_PRESENCE_STALE_SECONDS` | `600` | Fail-safe shutdown if presence is unreachable this long |
| `THALAIVAR_PRESENCE_HEALTH_SECONDS` | `60` | How often to re-check and heal the stack while a tab is open |
| `THALAIVAR_PRESENCE_RETRY_SECONDS` | `30` | Retry delay after a failed start or stop |
| `THALAIVAR_STOP_OLLAMA` | `1` | Stop Ollama and its tray app when the site closes; `0` keeps Ollama running |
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

The presence-based start/stop feature lives in the deployed frontend: until the updated `thalaivar.js` reaches the browser cache, the site publishes no presence and the watcher keeps THALAIVAR off. The backend stays on your machine. GitHub Pages publishes the repository contents, so never commit `.env` or the database. Both are in `.gitignore`.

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

The free quick tunnel is self-healing but its URL changes whenever Cloudflare revokes it. For a URL that never changes, create a named Cloudflare tunnel in the Cloudflare dashboard (or `cloudflared tunnel create thalaivar`), point its public hostname at `http://127.0.0.1:8787`, and add these two lines to `thalaivar/.env`:

```env
THALAIVAR_TUNNEL_TOKEN=<tunnel token from the Cloudflare dashboard>
THALAIVAR_TUNNEL_URL=https://thalaivar.example.com
```

`start-tunnel.ps1` then runs the named tunnel instead of creating a new quick tunnel, and the stable URL is still published to the Gist. Enter that URL once in THALAIVAR settings on each device.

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

`npm test` runs the memory, prompt-safety and HTTP server suites. `npm run check` syntax-checks every backend file, the presence watcher, and the frontend module.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Offline` | Make sure the host device is awake, a site tab is open, and THALAIVAR is signed in or has an access code; check `data/presence.log` and `data/autostart.log` |
| THALAIVAR button is missing | Turn it back on with the Customize switch; nothing is sent while it is off |
| AI does not start when I open the site | Run `scripts/install-autostart.ps1`; confirm the site is running the updated frontend (redeploy / reopen twice), the switch is on, and you are signed in or have an access code; check `data/presence.log` |
| AI stays on after closing the site | It waits `THALAIVAR_PRESENCE_GRACE_SECONDS` (90s); check whether another tab or device is still open. Set the grace to `0` for immediate shutdown |
| AI shuts down while I am using it | The presence connection may have dropped, or the last M2028 tab was closed or navigated away. Check `data/presence.log` and keep a tab open; raise `THALAIVAR_PRESENCE_GRACE_SECONDS` if you need longer recovery time |
| `AI is not ready` | Wait for startup, or `ollama pull qwen2.5:3b && npm run build:model` |
| `AI is starting` | Wait for the watcher to finish starting Ollama; check `data/autostart.log` and `OLLAMA_URL` |
| `Sign in to connect` / `401` | Sign in to M2028, add your email to `THALAIVAR_ALLOWED_EMAILS`, or use `THALAIVAR_API_TOKEN` as the access code |
| CORS `403` | Add the page origin to `THALAIVAR_ALLOWED_ORIGINS` |
| GitHub Pages cannot reach the backend | Use a tunnel; some browsers block HTTPS-to-HTTP localhost |
| Old frontend still loads | Bump `VERSION` in `sw.js`, redeploy, reopen twice |
| Port already in use | Change `THALAIVAR_PORT`, then update the frontend endpoint |
| A console window flashes after sign-in | Re-run `scripts/install-autostart.ps1`; the task must use `wscript.exe` with `presence-hidden.vbs`, not `powershell.exe` directly |
| Ollama stays off but I want it always on | Set `THALAIVAR_STOP_OLLAMA=0` in `thalaivar/.env` |

## Privacy and limitations

- Conversations, memories and audit entries are stored locally in SQLite.
- Context sharing is a per-device toggle in THALAIVAR settings.
- Signed-in sessions connect automatically; the manual access code is kept in `sessionStorage` unless "Remember this access code" is enabled.
- This is a single-user backend. It is not a multi-tenant service.
- The 3B model is fast and private, but it is not a frontier model. Treat its advice as a draft, not an authority.
- THALAIVAR operates only within allowlisted M2028 app actions (with one-tap user confirmation before destructive deletes) and has no shell, OS, or arbitrary script execution tools.
- AI features require the backend and Ollama on this laptop. The rest of M2028 still works offline.
- THALAIVAR answers only while this laptop is on, you are signed in, and an M2028 tab is open. The presence watcher starts the model and backend when the site opens and stops them (including Ollama) about 90 seconds after the last tab closes. The Customize switch hides the assistant, stops all requests, and tells the watcher to shut the stack down.
