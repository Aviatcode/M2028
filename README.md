# M2028

**A local-first study and life dashboard that feels like an app, not a website.**

M2028 is a single-page PWA for focus, notes, drawing, study planning and everyday tracking. It installs on phones and desktops, works offline, and keeps your data on your device. Add the browser extension for screen-time limits, or turn on THALAIVAR for a private AI companion that runs on your own machine.

**[Open the live app](https://aviatcode.github.io/M2028/)**

---

## The best of M2028

### THALAIVAR, an AI that can actually use the app

An optional, self-hosted AI companion powered by Ollama. THALAIVAR can start a Pomodoro, tick habits, edit notes, manage savings goals, and switch tabs or themes through a strict allowlist — with a one-tap confirmation before anything destructive. Conversations and memories stay in local SQLite, and the browser never receives model credentials.

[THALAIVAR setup guide](thalaivar/README.md)

### A Pomodoro that follows you

Start a focus session on the site, in the extension, or on another device and it stays in sync. Notifications count down the final stretch, a silent audio track keeps phones alive in the background, and opening the app during an active session lands you straight on Pomodoro.

### Notes and Draw, connected

Local-first notes with folders, labels, photos and file attachments. On iPhone, **Share → M2028** sends links, text and photos into Notes. Drawing something? **Draw → Save to Notes** creates a note with a JPG preview and the editable drawing attached — open it again with **Edit in Draw**.

### A whiteboard with real pen support

An Excalidraw-style canvas that fits every theme. Pressure-sensitive strokes, palm rejection, finger-scroll mode and eraser-end support make it feel native on a tablet. Paste or drop images, text, links, SVG, code and files; export as JPG, PDF or PNG; or send the whole thing to Notes.

### Screen time that actually blocks

The companion browser extension tracks active usage, enforces daily limits, detects adult sites, and turns blocked pages into UPSC study redirects. The timer survives Chrome shutting down its background worker, so a seven-minute limit fires after seven minutes — not twenty.

### A year recap worth watching

A Wrapped-style story with your study streaks, achievements and month-by-month progress, complete with music and swipe navigation. It appears on its own on December 25.

### Themes with a soul

**Dark**, **White**, **Girl** and **Journal**. Journal turns the whole interface into hand-drawn paper — wobbly pen outlines, washi tape, pencil-offset shadows and a wavy rule under every title. Stickers, custom colours, wallpapers and the matching browser-extension theme are all included.

### Navigation that feels native

The Solid 2 tab shell and floating island navigation make switching pages feel instant. One swipe changes exactly one tab on phones and trackpads, each device family keeps its own widget layout, and a built-in update banner appears when a new build is ready.

### Local-first, cloud-optional

The app runs offline, stores data on-device, and only syncs what you choose through optional Supabase cloud sync. Notes and drawings stay local. No analytics, no telemetry, no account required to start.

---

**Also inside:** UPSC books and AI courses, timetable and calendar, a two-year roadmap, money, body and period tracking, habits, reminders, countdowns, and a fully customisable home dashboard.

## Quick start

### Use the hosted app

Open **[aviatcode.github.io/M2028](https://aviatcode.github.io/M2028/)** and install it from your browser's **Install app** / **Add to Home Screen** option.

### Run it locally

There is no build step.

```bash
git clone https://github.com/Aviatcode/M2028.git
cd M2028
python -m http.server 8080
```

Then open `http://localhost:8080`.

### Add the browser extension

The installer supports **Brave**, **Chrome** and **Edge**. It downloads the extension and copies its folder path to your clipboard.

```powershell
# Windows PowerShell
& ([scriptblock]::Create((irm 'https://aviatcode.github.io/M2028/install.ps1'))) brave
```

```bash
# macOS / Linux
curl -fsSL https://aviatcode.github.io/M2028/install.sh | bash -s -- brave
```

Finish the one-time install from your browser's extensions page: enable **Developer mode**, choose **Load unpacked**, and paste the copied folder path.

### Set up THALAIVAR

```bash
cd thalaivar
npm start
```

Requires Node.js 22.5+, Ollama, and the models listed in the [THALAIVAR guide](thalaivar/README.md).

## Built with

Vanilla HTML, CSS and JavaScript, a service-worker PWA, a Manifest V3 browser extension, optional Supabase sync, and a zero-dependency Node + Ollama + SQLite backend for THALAIVAR. No framework and no build step for the main app.

## Privacy

M2028 is local-first by design. Your dashboard, notes and drawings live on your device; cloud sync is optional and selective. THALAIVAR runs on your machine and keeps its memory in local SQLite. There is no telemetry.
