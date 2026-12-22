'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const LOG_PATH = path.join(DATA_DIR, 'presence.log');
const PID_PATH = path.join(DATA_DIR, 'presence.pid');
const START_SCRIPT = path.join(__dirname, 'start-thalaivar.ps1');
const STOP_SCRIPT = path.join(__dirname, 'stop-thalaivar.ps1');
const DEFAULT_CHANNEL = 'm2028-thalaivar-presence';
const LOG_MAX_BYTES = 131072;
const LOG_TAIL_LINES = 200;

let stopping = false;
let ws = null;
let socketOpen = false;
let reconnectTimer = null;
let reconnectDelay = 2000;
let heartbeatTimer = null;
let lastMessageAt = 0;
let joinRef = 0;
let currentJoinRef = '';
let watcherTracked = false;
let desiredActive = false;
let stackState = 'unknown';
let opRunning = false;
let manageQueued = false;
let retryTimer = null;
let retryNotBefore = 0;
let stopTimer = null;
let staleTimer = null;
let healTimer = null;

const sitePresence = new Map();

function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
      return;
    } catch {
      /* fall back to the parser below */
    }
  }
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

function envInt(name, fallback, min, max) {
  const raw = String(process.env[name] || '').trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) return fallback;
  return value;
}

function timestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function trimLog() {
  try {
    if (!fs.existsSync(LOG_PATH)) return;
    if (fs.statSync(LOG_PATH).size <= LOG_MAX_BYTES) return;
    const tail = fs.readFileSync(LOG_PATH, 'utf8').split(/\r?\n/).slice(-LOG_TAIL_LINES);
    fs.writeFileSync(LOG_PATH, tail.join('\r\n') + '\r\n');
  } catch {
    /* logging must never crash the watcher */
  }
}

function log(message) {
  const line = `[${timestamp()}] ${message}`;
  console.log(line);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    trimLog();
    fs.appendFileSync(LOG_PATH, line + '\r\n');
  } catch {
    /* ignore */
  }
}

function readTrimmed(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8').trim();
  } catch {
    return '';
  }
}

function acquireLock() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const existing = readTrimmed(PID_PATH);
  if (/^\d+$/.test(existing) && Number(existing) !== process.pid) {
    try {
      process.kill(Number(existing), 0);
      console.log(`THALAIVAR presence watcher is already running (PID ${existing}).`);
      process.exit(0);
    } catch {
      /* stale lock */
    }
  }
  fs.writeFileSync(PID_PATH, String(process.pid), 'ascii');
}

function releaseLock() {
  try {
    if (readTrimmed(PID_PATH) === String(process.pid)) fs.unlinkSync(PID_PATH);
  } catch {
    /* ignore */
  }
}

function socketUrl(supabaseUrl, supabaseKey) {
  const base = supabaseUrl.replace(/\/+$/, '').replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
  return `${base}/realtime/v1/websocket?apikey=${encodeURIComponent(supabaseKey)}&vsn=1.0.0`;
}

function siteRefs(entry) {
  const metas = entry && Array.isArray(entry.metas) ? entry.metas : [];
  const refs = [];
  for (const meta of metas) {
    if (!meta || meta.role !== 'site') continue;
    refs.push(String(meta.phx_ref || meta.phx_refs || 'site'));
  }
  return refs;
}

function addPresence(key, entry) {
  const refs = siteRefs(entry);
  if (!refs.length) return;
  let set = sitePresence.get(key);
  if (!set) {
    set = new Set();
    sitePresence.set(key, set);
  }
  for (const ref of refs) set.add(ref);
}

function removePresence(key, entry) {
  const set = sitePresence.get(key);
  if (!set) return;
  const refs = siteRefs(entry);
  if (refs.length) {
    for (const ref of refs) set.delete(ref);
  } else {
    set.clear();
  }
  if (!set.size) sitePresence.delete(key);
}

function presenceActive() {
  return sitePresence.size > 0;
}

function needsManage() {
  if (desiredActive) return presenceActive() && stackState !== 'up';
  return stackState !== 'down';
}

function clearStopTimer() {
  if (!stopTimer) return;
  clearTimeout(stopTimer);
  stopTimer = null;
}

function clearStaleTimer() {
  if (!staleTimer) return;
  clearTimeout(staleTimer);
  staleTimer = null;
}

function scheduleStop() {
  if (stopTimer) return;
  const graceSeconds = Math.round(GRACE_MS / 1000);
  log(`No website presence. Waiting ${graceSeconds}s in case the tab comes back.`);
  stopTimer = setTimeout(() => {
    stopTimer = null;
    if (presenceActive()) return;
    desiredActive = false;
    log('Website is still closed. Turning THALAIVAR off.');
    scheduleManage();
  }, GRACE_MS);
}

function evaluate(source) {
  const active = presenceActive();
  if (active) {
    clearStopTimer();
    if (!desiredActive) {
      desiredActive = true;
      log(`Website presence detected (${source}). Turning THALAIVAR on.`);
      scheduleManage();
    }
    return;
  }
  if (desiredActive || stackState !== 'down') {
    scheduleStop();
  }
}

function resetPresenceState() {
  sitePresence.clear();
}

function startStaleTimer() {
  if (staleTimer || !STALE_MS) return;
  const seconds = Math.round(STALE_MS / 1000);
  staleTimer = setTimeout(() => {
    staleTimer = null;
    if (socketOpen) return;
    log(`Presence connection has been down for ${seconds}s. Turning THALAIVAR off.`);
    if (presenceActive()) return;
    desiredActive = false;
    scheduleManage();
  }, STALE_MS);
}

function scheduleReconnect() {
  if (stopping || reconnectTimer) return;
  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * 2, 60000);
  log(`Reconnecting to presence in ${Math.round(delay / 1000)}s.`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

function stopHeartbeat() {
  if (!heartbeatTimer) return;
  clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (!socketOpen || !ws) return;
    if (Date.now() - lastMessageAt > 75000) {
      log('Presence connection went quiet. Reconnecting.');
      closeSocket();
      return;
    }
    try {
      ws.send(JSON.stringify({
        topic: 'phoenix',
        event: 'heartbeat',
        payload: {},
        ref: `hb-${Date.now()}`,
      }));
    } catch {
      closeSocket();
    }
  }, 25000);
}

function trackWatcher() {
  if (!socketOpen || !ws || watcherTracked) return;
  try {
    ws.send(JSON.stringify({
      topic: `realtime:${CHANNEL}`,
      event: 'presence',
      payload: {
        type: 'presence',
        event: 'track',
        payload: { role: 'watcher', at: Date.now() },
      },
      ref: null,
      join_ref: currentJoinRef,
    }));
    watcherTracked = true;
  } catch { /* reconnect will retry */ }
}

function closeSocket() {
  const socket = ws;
  ws = null;
  socketOpen = false;
  watcherTracked = false;
  stopHeartbeat();
  if (socket) {
    try { socket.close(); } catch { /* ignore */ }
  }
  startStaleTimer();
  scheduleReconnect();
}

function handleMessage(message) {
  lastMessageAt = Date.now();
  if (!message || typeof message !== 'object') return;

  if (message.event === 'phx_reply' && message.ref === currentJoinRef) {
    const status = message.payload && message.payload.status;
    if (status === 'ok') {
      reconnectDelay = 2000;
      log('Connected to the M2028 presence channel.');
      setTimeout(trackWatcher, 100);
    } else {
      log(`Presence join failed: ${JSON.stringify(message.payload || {}).slice(0, 300)}`);
      closeSocket();
    }
    return;
  }

  if (message.event === 'presence_state') {
    resetPresenceState();
    const payload = message.payload && typeof message.payload === 'object' ? message.payload : {};
    for (const [key, entry] of Object.entries(payload)) addPresence(key, entry);
    log(`Presence state: ${sitePresence.size} website client(s).`);
    clearStaleTimer();
    evaluate('initial presence');
    return;
  }

  if (message.event === 'presence_diff') {
    const payload = message.payload && typeof message.payload === 'object' ? message.payload : {};
    if (payload.joins && typeof payload.joins === 'object') {
      for (const [key, entry] of Object.entries(payload.joins)) addPresence(key, entry);
    }
    if (payload.leaves && typeof payload.leaves === 'object') {
      for (const [key, entry] of Object.entries(payload.leaves)) removePresence(key, entry);
    }
    log(`Presence change: ${sitePresence.size} website client(s).`);
    clearStaleTimer();
    evaluate('presence change');
    return;
  }

  if (message.event === 'phx_error') {
    log('Presence channel reported an error. Reconnecting.');
    closeSocket();
  }
}

function connect() {
  if (stopping) return;
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    log('SUPABASE_URL and SUPABASE_ANON_KEY are required for website-presence detection.');
    process.exit(1);
  }
  if (typeof WebSocket !== 'function') {
    log('This Node.js version does not provide WebSocket. Use Node.js 22.5 or newer.');
    process.exit(1);
  }
  log('Connecting to the M2028 presence channel...');
  let socket;
  try {
    socket = new WebSocket(socketUrl(SUPABASE_URL, SUPABASE_KEY));
  } catch (error) {
    log(`Could not open the presence connection: ${error && error.message ? error.message : error}`);
    scheduleReconnect();
    return;
  }
  ws = socket;
  socketOpen = false;
  socket.onopen = () => {
    if (ws !== socket) return;
    socketOpen = true;
    watcherTracked = false;
    lastMessageAt = Date.now();
    joinRef += 1;
    currentJoinRef = String(joinRef);
    try {
      socket.send(JSON.stringify({
        topic: `realtime:${CHANNEL}`,
        event: 'phx_join',
        payload: {
          config: {
            presence: { key: `thalaivar-watcher-${process.pid}` },
            broadcast: { self: false },
            postgres_changes: [],
          },
        },
        ref: currentJoinRef,
        join_ref: currentJoinRef,
      }));
    } catch (error) {
      log(`Could not join the presence channel: ${error && error.message ? error.message : error}`);
      closeSocket();
      return;
    }
    startHeartbeat();
  };
  socket.onmessage = (event) => {
    if (ws !== socket) return;
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    handleMessage(message);
  };
  socket.onerror = () => {
    if (ws !== socket) return;
  };
  socket.onclose = (event) => {
    if (ws !== socket) return;
    socketOpen = false;
    watcherTracked = false;
    ws = null;
    stopHeartbeat();
    if (stopping) return;
    log(`Presence connection closed${event && event.code ? ` (${event.code})` : ''}.`);
    startStaleTimer();
    scheduleReconnect();
  };
}

function scheduleManage() {
  if (manageQueued) return;
  manageQueued = true;
  setImmediate(() => {
    manageQueued = false;
    manage().catch((error) => {
      log(`Manage error: ${error && error.stack ? error.stack : error}`);
    });
  });
}

function scheduleRetry() {
  if (retryTimer || !retryMs) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    retryNotBefore = 0;
    scheduleManage();
  }, retryMs);
}

function killTree(pid) {
  if (!pid) return;
  try {
    const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    killer.on('error', () => {});
  } catch {
    /* ignore */
  }
}

function runPowerShell(scriptPath, extraArgs, timeoutMs, label) {
  return new Promise((resolve) => {
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      scriptPath,
      ...extraArgs,
    ];
    let child;
    try {
      child = spawn('powershell.exe', args, {
        cwd: ROOT,
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
    } catch (error) {
      log(`Could not run ${label}: ${error && error.message ? error.message : error}`);
      resolve(false);
      return;
    }

    let stderr = '';
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      log(`${label} took too long and was stopped.`);
      killTree(child.pid);
      resolve(false);
    }, timeoutMs);

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString();
    });
    child.on('error', (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      log(`Could not run ${label}: ${error && error.message ? error.message : error}`);
      resolve(false);
    });
    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve(true);
        return;
      }
      const detail = stderr.trim();
      log(`${label} exited with code ${code}${detail ? `: ${detail.slice(0, 500)}` : ''}`);
      resolve(false);
    });
  });
}

async function manage() {
  if (opRunning || Date.now() < retryNotBefore) return;
  opRunning = true;
  try {
    if (desiredActive && presenceActive() && stackState !== 'up') {
      log('Starting THALAIVAR (Ollama, backend and tunnel)...');
      const ok = await runPowerShell(START_SCRIPT, ['-Warm'], startTimeoutMs, 'start-thalaivar.ps1');
      if (ok) {
        stackState = 'up';
        retryNotBefore = 0;
        log('THALAIVAR is running.');
      } else {
        stackState = 'unknown';
        retryNotBefore = Date.now() + retryMs;
        log(`THALAIVAR did not start; retrying in ${Math.round(retryMs / 1000)}s.`);
        scheduleRetry();
      }
    } else if (!desiredActive && stackState !== 'down') {
      log('No website is open. Shutting THALAIVAR down...');
      const ok = await runPowerShell(STOP_SCRIPT, [], stopTimeoutMs, 'stop-thalaivar.ps1');
      if (ok) {
        stackState = 'down';
        retryNotBefore = 0;
        log('THALAIVAR is fully off.');
      } else {
        stackState = 'unknown';
        retryNotBefore = Date.now() + retryMs;
        log(`THALAIVAR did not stop cleanly; retrying in ${Math.round(retryMs / 1000)}s.`);
        scheduleRetry();
      }
    }
  } finally {
    opRunning = false;
    if (needsManage() && Date.now() >= retryNotBefore) {
      scheduleManage();
    }
  }
}

async function heal() {
  if (!desiredActive || !presenceActive() || stopTimer || opRunning || Date.now() < retryNotBefore) return;
  opRunning = true;
  try {
    const warm = stackState !== 'up';
    const ok = await runPowerShell(
      START_SCRIPT,
      warm ? ['-Warm'] : [],
      startTimeoutMs,
      'start-thalaivar.ps1'
    );
    if (ok) {
      stackState = 'up';
      retryNotBefore = 0;
    } else {
      stackState = 'unknown';
      retryNotBefore = Date.now() + retryMs;
      log('THALAIVAR health check failed; it will be retried.');
      scheduleRetry();
    }
  } finally {
    opRunning = false;
    if (needsManage() && Date.now() >= retryNotBefore) {
      scheduleManage();
    }
  }
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  log(`Presence watcher stopping (${signal}).`);
  clearInterval(healTimer);
  clearTimeout(stopTimer);
  clearTimeout(staleTimer);
  clearTimeout(reconnectTimer);
  clearTimeout(retryTimer);
  stopHeartbeat();
  try { ws && ws.close(); } catch { /* ignore */ }
  releaseLock();
  setTimeout(() => process.exit(0), 150).unref();
}

loadEnv();

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = String(process.env.SUPABASE_ANON_KEY || '').trim();
const CHANNEL = String(process.env.THALAIVAR_PRESENCE_CHANNEL || DEFAULT_CHANNEL).trim() || DEFAULT_CHANNEL;
const GRACE_MS = envInt('THALAIVAR_PRESENCE_GRACE_SECONDS', 90, 0, 3600) * 1000;
const STALE_MS = envInt('THALAIVAR_PRESENCE_STALE_SECONDS', 600, 60, 86400) * 1000;
const healMs = envInt('THALAIVAR_PRESENCE_HEALTH_SECONDS', 60, 20, 3600) * 1000;
const retryMs = envInt('THALAIVAR_PRESENCE_RETRY_SECONDS', 30, 5, 3600) * 1000;
const AUTOSTART = envInt('THALAIVAR_PRESENCE_AUTOSTART', 1, 0, 1) === 1;
const startTimeoutMs = 5 * 60 * 1000;
const stopTimeoutMs = 2 * 60 * 1000;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('THALAIVAR presence watcher needs SUPABASE_URL and SUPABASE_ANON_KEY in thalaivar/.env.');
  process.exit(1);
}

// When auto-start is off, the watcher must never bring THALAIVAR up on its own.
// This keeps the app's "THALAIVAR is off" switch authoritative for the account.
if (!AUTOSTART) {
  console.error('THALAIVAR auto-start is disabled (THALAIVAR_PRESENCE_AUTOSTART=0). Not activating.');
  process.exit(0);
}

acquireLock();
log(`THALAIVAR presence watcher started (channel: ${CHANNEL}, grace: ${Math.round(GRACE_MS / 1000)}s).`);
evaluate('startup');

healTimer = setInterval(() => {
  heal().catch((error) => {
    log(`Health check error: ${error && error.stack ? error.stack : error}`);
  });
}, healMs);
if (healTimer.unref) healTimer.unref();

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (error) => {
  log(`Uncaught error: ${error && error.stack ? error.stack : error}`);
  process.exit(1);
});
process.on('unhandledRejection', (error) => {
  log(`Unhandled rejection: ${error && error.stack ? error.stack : error}`);
});

connect();
