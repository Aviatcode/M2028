/* THALAIVAR — personal AI companion for M2028.
 * Classic-script IIFE so it can be loaded with defer on GitHub Pages.
 * No build step, no secrets, no automatic dangerous actions.
 */
(function () {
  'use strict';

  if (window.M2028Assistant) return;

  const VERSION = '1.0.0';
  const TUNNEL_GIST_OWNER = 'Aviatcode';
  const TUNNEL_GIST_ID = 'ad96bb04ec7472abd05bd6a9d960a585';
  const TUNNEL_FILE = 'thalaivar-tunnel.json';
  const LS = {
    endpoint: 'thalaivar_endpoint',
    token: 'thalaivar_token',
    model: 'thalaivar_model',
    shareContext: 'thalaivar_share_context',
    conversation: 'thalaivar_conversation',
    enabled: 'thalaivar_enabled',
    panelPos: 'thalaivar_panel_pos',
  };

  const QUICK_ACTIONS = [
    {
      label: 'Summarise my progress',
      prompt: 'Summarise my M2028 progress this week. Give me the wins, the risks, and one next step.',
    },
    {
      label: 'Plan my day',
      prompt: 'Plan the rest of my day realistically using my tasks, habits, and focus sessions. Keep it to three priorities.',
    },
    {
      label: 'What am I neglecting?',
      prompt: 'What am I neglecting? Look at overdue tasks, habit gaps, stale projects, and focus trends. Be honest but useful.',
    },
    {
      label: 'Weekly review',
      prompt: 'Give me a concise weekly review with real numbers from my snapshot and one honest piece of advice.',
    },
  ];

  const state = {
    endpoint: '',
    token: '',
    model: '',
    enabled: true,
    shareContext: true,
    conversationId: null,
    messages: [],
    memories: [],
    models: [],
    streaming: false,
    abort: null,
    activeAssistant: null,
    view: 'chat',
  };

  let dom = null;
  let healthTimer = null;
  let offlineRetryTimer = null;
  let offlineAttempt = 0;
  let healthCheckingPromise = null;
  let warmupPromise = null;
  let generation = 0;
  let warmedUp = false;
  let authWatched = false;
  let lastAccountToken = '';
  let lastApiDiscoveryAt = 0;
  let discoveringPromise = null;
  let lastHealthOk = false;

  const OFFLINE_BACKOFF_MS = [3000, 5000, 8000, 12000, 15000];
  const PRESENCE_CHANNEL = 'm2028-thalaivar-presence';
  const PRESENCE_KEY = (() => {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch { /* fall through */ }
    return 'site-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  })();

  let presenceChannel = null;
  let presenceSubscribed = false;
  let presenceStarting = null;
  let presenceRetryTimer = null;
  let presenceHeartbeatTimer = null;

  function lsGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function lsSet(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { /* storage unavailable */ }
  }

  function ssGet(key) {
    try { return sessionStorage.getItem(key); } catch { return null; }
  }

  function ssSet(key, value) {
    try {
      if (value == null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch { /* storage unavailable */ }
  }

  function readJsonLS(suffix, fallback) {
    const raw = lsGet('m_' + suffix);
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch {
      return fallback;
    }
  }

  function localDate(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function cleanName(value) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function accountName() {
    try {
      const user = typeof _user !== 'undefined' ? _user : null;
      if (!user) return '';
      const metadata = user.user_metadata && typeof user.user_metadata === 'object'
        ? user.user_metadata
        : {};
      const candidates = [
        metadata.full_name,
        metadata.name,
        metadata.display_name,
        metadata.preferred_name,
        metadata.user_name,
        metadata.given_name,
      ];
      for (const candidate of candidates) {
        const name = cleanName(candidate);
        if (name) return name;
      }
      const email = cleanName(user.email);
      if (!email) return '';
      const local = email.split('@')[0].split('+')[0];
      const words = local.split(/[._\-\s]+/).filter(Boolean);
      if (!words.length) return '';
      return cleanName(words
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' '));
    } catch {
      return '';
    }
  }

  function addressName() {
    return accountName() || 'Thalaivar';
  }

  function parseStoredSession(raw) {
    try {
      const session = JSON.parse(raw || 'null');
      const current = session && (session.access_token ? session : session.currentSession);
      return (current && current.access_token) ? current : null;
    } catch { return null; }
  }

  function readStoredSession() {
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
        const current = parseStoredSession(localStorage.getItem(key));
        if (current) return current;
      }
    } catch { /* no saved session */ }
    // The main app keeps a last-good copy of the session so a rejected token refresh
    // can never end the account session; presence/chat should use the same copy.
    try {
      const backup = parseStoredSession(localStorage.getItem('m2028_session_backup'));
      if (backup) return backup;
    } catch { /* ignore */ }
    return null;
  }

  function isTokenExpired(token, session) {
    const parts = String(token || '').split('.');
    if (parts.length === 3) {
      try {
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(b64));
        if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
          return payload.exp * 1000 <= Date.now() + 15000;
        }
      } catch { /* ignore malformed JWT */ }
    }
    if (session && typeof session.expires_at === 'number' && Number.isFinite(session.expires_at)) {
      return session.expires_at * 1000 <= Date.now() + 15000;
    }
    return false;
  }

  function hasAccountSessionHint() {
    return Boolean(
      (typeof _user !== 'undefined' && _user)
      || readStoredSession()
      || lsGet('m_hadSession') === 'true'
    );
  }

  async function ensureSupaReady(timeoutMs = 3500) {
    if (typeof supa !== 'undefined' && supa && supa.auth) return true;
    try {
      if (typeof loadSupa === 'function') {
        await Promise.race([
          Promise.resolve(loadSupa()).catch(() => false),
          new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs)),
        ]);
      }
    } catch { /* ignore */ }
    return Boolean(typeof supa !== 'undefined' && supa && supa.auth);
  }

  function presenceCredentialed() {
    return Boolean(state.enabled && (lastAccountToken || state.token));
  }

  async function ensurePresenceClient() {
    const ready = () => typeof supa !== 'undefined' && supa && typeof supa.channel === 'function';
    if (ready()) return supa;
    await ensureSupaReady(3500);
    return ready() ? supa : null;
  }

  function trackPresence() {
    if (!presenceChannel || !presenceSubscribed) return;
    if (!presenceCredentialed()) return;
    try {
      Promise.resolve(presenceChannel.track({
        role: 'site',
        at: Date.now(),
        version: VERSION,
      })).catch(() => {});
    } catch { /* channel is not joinable right now */ }
  }

  function untrackPresence() {
    if (!presenceChannel || !presenceSubscribed) return;
    try {
      Promise.resolve(presenceChannel.untrack()).catch(() => {});
    } catch { /* channel already gone */ }
  }

  function disposePresenceChannel() {
    const channel = presenceChannel;
    presenceChannel = null;
    presenceSubscribed = false;
    if (!channel) return;
    try {
      if (typeof supa !== 'undefined' && supa && typeof supa.removeChannel === 'function') {
        Promise.resolve(supa.removeChannel(channel)).catch(() => {});
      } else {
        channel.unsubscribe();
      }
    } catch { /* ignore */ }
  }

  function clearPresenceRetry() {
    if (!presenceRetryTimer) return;
    clearTimeout(presenceRetryTimer);
    presenceRetryTimer = null;
  }

  function ensurePresenceRetry() {
    if (presenceRetryTimer) return;
    if (!presenceCredentialed()) return;
    presenceRetryTimer = setTimeout(() => {
      presenceRetryTimer = null;
      syncPresenceTracking();
    }, 12000);
  }

  function ensurePresenceHeartbeat() {
    if (presenceHeartbeatTimer) return;
    presenceHeartbeatTimer = setInterval(() => {
      if (!presenceCredentialed()) {
        stopPresenceTracking();
        return;
      }
      if (presenceChannel && presenceSubscribed) {
        trackPresence();
      } else if (!presenceChannel) {
        syncPresenceTracking();
      }
    }, 30000);
  }

  function startPresenceTracking() {
    if (presenceStarting) return presenceStarting;
    if (!presenceCredentialed()) return Promise.resolve();
    presenceStarting = (async () => {
      const client = await ensurePresenceClient();
      if (!client) {
        ensurePresenceRetry();
        return;
      }
      if (presenceChannel) {
        if (presenceSubscribed) trackPresence();
        return;
      }
      if (!presenceCredentialed()) return;
      const channel = client.channel(PRESENCE_CHANNEL, {
        config: { presence: { key: PRESENCE_KEY } },
      });
      presenceChannel = channel;
      presenceSubscribed = false;
      channel.subscribe((status) => {
        if (presenceChannel !== channel) return;
        if (status === 'SUBSCRIBED') {
          presenceSubscribed = true;
          clearPresenceRetry();
          trackPresence();
          ensurePresenceHeartbeat();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          presenceSubscribed = false;
          disposePresenceChannel();
          ensurePresenceRetry();
        }
      });
    })().finally(() => {
      presenceStarting = null;
    });
    return presenceStarting;
  }

  function stopPresenceTracking() {
    clearPresenceRetry();
    if (presenceHeartbeatTimer) {
      clearInterval(presenceHeartbeatTimer);
      presenceHeartbeatTimer = null;
    }
    untrackPresence();
    disposePresenceChannel();
  }

  function syncPresenceTracking() {
    if (!presenceCredentialed()) {
      stopPresenceTracking();
      return;
    }
    if (presenceChannel && presenceSubscribed) {
      trackPresence();
      return;
    }
    startPresenceTracking();
  }

  async function accountAccessToken(options = {}) {
    const forceRefresh = Boolean(options && options.forceRefresh);
    const stored = readStoredSession();
    const needSupa = forceRefresh || (
      hasAccountSessionHint() && (!stored || !stored.access_token || isTokenExpired(stored.access_token, stored))
    );
    if (needSupa) {
      await ensureSupaReady(3500);
    }
    try {
      if (typeof supa !== 'undefined' && supa && supa.auth) {
        if (forceRefresh && typeof supa.auth.refreshSession === 'function') {
          const refreshed = await supa.auth.refreshSession().catch(() => null);
          const freshToken = refreshed && refreshed.data && refreshed.data.session && refreshed.data.session.access_token;
          if (freshToken) return freshToken;
        }
        if (typeof supa.auth.getSession === 'function') {
          const result = await supa.auth.getSession();
          const session = result && result.data && result.data.session;
          const token = session && session.access_token;
          if (token) {
            if (isTokenExpired(token, session) && session.refresh_token && typeof supa.auth.refreshSession === 'function') {
              const refreshed = await supa.auth.refreshSession().catch(() => null);
              const freshToken = refreshed && refreshed.data && refreshed.data.session && refreshed.data.session.access_token;
              if (freshToken) return freshToken;
            }
            return token;
          }
        }
      }
    } catch { /* fall back to the saved session */ }
    if (stored && stored.access_token && !stored.refresh_token) {
      return stored.access_token;
    }
    const latest = readStoredSession();
    return latest && latest.access_token ? latest.access_token : '';
  }

  function defaultEndpoint() {
    const local = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    if (local && location.port === '8787') return location.origin;
    return 'http://127.0.0.1:8787';
  }

  function tunnelRepoInfo() {
    if (!/\.github\.io$/i.test(location.hostname)) return null;
    const owner = location.hostname.split('.')[0];
    const repo = location.pathname.split('/').filter(Boolean)[0];
    if (!owner || !repo) return null;
    return { owner, repo };
  }

  function tunnelDiscoveryUrl() {
    const info = tunnelRepoInfo();
    return info && TUNNEL_GIST_ID
      ? `https://gist.githubusercontent.com/${TUNNEL_GIST_OWNER}/${TUNNEL_GIST_ID}/raw/${TUNNEL_FILE}`
      : '';
  }

  function apiDiscoveryUrl() {
    const info = tunnelRepoInfo();
    return info && TUNNEL_GIST_ID
      ? `https://api.github.com/gists/${TUNNEL_GIST_ID}`
      : '';
  }

  function isTemporaryTunnel(value) {
    try {
      return /\.trycloudflare\.com$/i.test(new URL(value).hostname);
    } catch {
      return false;
    }
  }

  function applyDiscoveredEndpoint(discovered, stored) {
    if (!discovered || !isTemporaryTunnel(discovered) || discovered === stored) return false;
    state.endpoint = discovered;
    lsSet(LS.endpoint, discovered);
    if (dom && dom.endpoint) dom.endpoint.value = discovered;
    return true;
  }

  function extractDiscoveryUrl(data) {
    if (!data || typeof data !== 'object') return '';
    if (typeof data.url === 'string') return normalizeEndpoint(data.url);
    const file = data.files && data.files[TUNNEL_FILE];
    if (file && typeof file.content === 'string') {
      try {
        const parsed = JSON.parse(file.content);
        return normalizeEndpoint(parsed && parsed.url);
      } catch {
        return '';
      }
    }
    return '';
  }

  async function fetchDiscoveryJson(url, headers) {
    try {
      const response = await fetch(url, { headers: headers || {}, cache: 'no-store' });
      if (!response.ok) return '';
      const data = await response.json();
      return extractDiscoveryUrl(data);
    } catch {
      return '';
    }
  }

  async function discoverEndpoint({ allowApiFallback = false } = {}) {
    if (discoveringPromise) return discoveringPromise;
    discoveringPromise = (async () => {
      const discovery = tunnelDiscoveryUrl();
      if (!discovery) return false;
      const saved = normalizeEndpoint(lsGet(LS.endpoint));
      if (saved && !isTemporaryTunnel(saved)) return false;
      const current = saved || normalizeEndpoint(state.endpoint);

      if (allowApiFallback && Date.now() - lastApiDiscoveryAt > 10000) {
        const apiUrl = apiDiscoveryUrl();
        if (apiUrl) {
          lastApiDiscoveryAt = Date.now();
          const freshUrl = await fetchDiscoveryJson(apiUrl, { Accept: 'application/vnd.github+json' });
          if (applyDiscoveredEndpoint(freshUrl, current)) return true;
        }
      }

      const rawUrl = await fetchDiscoveryJson(discovery + '?t=' + Date.now());
      if (applyDiscoveredEndpoint(rawUrl, current)) return true;

      return false;
    })();
    try {
      return await discoveringPromise;
    } finally {
      discoveringPromise = null;
    }
  }

  function normalizeEndpoint(value) {
    let raw = String(value || '').trim();
    if (!raw) return '';
    if (!/^https?:\/\//i.test(raw)) raw = 'http://' + raw;
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      return '';
    }
    if (!/^https?:$/.test(parsed.protocol)) return '';
    if (parsed.username || parsed.password) return '';
    return (parsed.origin + parsed.pathname).replace(/\/+$/, '');
  }

  function endpoint() {
    return normalizeEndpoint(state.endpoint);
  }

  function makeError(message, code) {
    const error = new Error(message);
    error.code = code;
    return error;
  }

  async function authHeaders(extra, overrideToken) {
    const headers = Object.assign({}, extra || {});
    const token = overrideToken !== undefined
      ? overrideToken
      : (await accountAccessToken() || state.token);
    if (token) headers.Authorization = 'Bearer ' + token;
    return headers;
  }

  async function authFetch(url, options = {}) {
    const accountToken = await accountAccessToken();
    const primaryToken = accountToken || state.token;
    const baseHeaders = options.headers || {};
    let response = await fetch(url, {
      ...options,
      headers: await authHeaders(baseHeaders, primaryToken),
    });
    if (response.status === 401 && hasAccountSessionHint()) {
      const refreshedToken = await accountAccessToken({ forceRefresh: true });
      if (refreshedToken && refreshedToken !== primaryToken) {
        lastAccountToken = refreshedToken;
        response = await fetch(url, {
          ...options,
          headers: await authHeaders(baseHeaders, refreshedToken),
        });
      }
    }
    if (response.status === 401 && accountToken && state.token && state.token !== accountToken) {
      return fetch(url, {
        ...options,
        headers: await authHeaders(baseHeaders, state.token),
      });
    }
    return response;
  }

  async function apiFetch(path, options = {}) {
    const base = endpoint();
    if (!base) throw makeError('THALAIVAR is not connected on this device yet.', 'no_endpoint');
    const headers = Object.assign({}, options.headers || {});
    if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    let response;
    try {
      response = await authFetch(base + path, {
        ...options,
        headers,
        cache: 'no-store',
      });
    } catch {
      throw makeError('THALAIVAR is offline right now. Please try again in a moment.', 'unreachable');
    }

    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = null; }
    }

    if (!response.ok) {
      const error = makeError(
        (data && data.error) || `Request failed (${response.status}).`,
        (data && data.code) || 'http_error'
      );
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function friendlyError(error) {
    if (!error) return 'THALAIVAR had a problem. Please try again.';
    if (error.code === 'unreachable' || error.code === 'no_endpoint') return error.message;
    if (error.status === 401) return 'Sign in to M2028 on this device, or use the access code in Settings.';
    if (error.status === 429) return 'THALAIVAR is busy. Please try again in a moment.';
    if (error.code === 'model_missing') return 'THALAIVAR\'s AI is not ready yet. Please try again shortly.';
    if (error.status && error.status < 500) {
      return error.message || 'THALAIVAR had a problem. Please try again.';
    }
    return 'THALAIVAR had a problem. Please try again.';
  }

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value == null || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'html') node.innerHTML = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else if (key === 'value') node.value = value;
        else if (key === 'checked') node.checked = Boolean(value);
        else if (key === 'hidden') node.hidden = Boolean(value);
        else if (key.startsWith('on') && typeof value === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), value);
        } else {
          node.setAttribute(key, value === true ? '' : String(value));
        }
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child == null || child === false) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
    memory: '<path d="M9.5 4a3 3 0 0 1 5 0 3 3 0 0 1 4 4 3 3 0 0 1 0 5 3 3 0 0 1-4 4 3 3 0 0 1-5 0 3 3 0 0 1-4-4 3 3 0 0 1 0-5 3 3 0 0 1 4-4Z"/><path d="M12 8v8M9 10h6M9 14h6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-4v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3v-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V3h4v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.1v4h-.1a1.7 1.7 0 0 0-1.6 1Z"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    send: '<path d="M4 12l16-8-6 16-3-7-7-1Z"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="1"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
    power: '<path d="M12 3v9"/><path d="M6.6 6.6a8 8 0 1 0 10.8 0"/>',
  };

  function icon(name, size = 18) {
    const span = document.createElement('span');
    span.className = 'tv-icon';
    span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
    return span;
  }

  function iconButton(name, label, onClick) {
    const button = el('button', {
      class: 'tv-iconbtn',
      type: 'button',
      'aria-label': label,
      title: label,
    }, icon(name));
    button.addEventListener('click', onClick);
    return button;
  }

  function smallButton(label, onClick) {
    const button = el('button', { class: 'tv-mini', type: 'button', text: label });
    button.addEventListener('click', onClick);
    return button;
  }

  function field(label, input) {
    return el('label', { class: 'tv-field' }, el('span', { text: label }), input);
  }

  function setStatus(kind, text) {
    if (!dom) return;
    dom.status.className = 'tv-status tv-status-' + kind;
    dom.statusText.textContent = text;
  }

  function setSettingsStatus(text, kind = '') {
    if (!dom) return;
    dom.settingsStatus.textContent = text;
    dom.settingsStatus.className = 'tv-settings-status' + (kind ? ' tv-' + kind : '');
  }

  function toast(message) {
    if (!dom) return;
    const node = el('div', { class: 'tv-toast', role: 'status', text: message });
    dom.panel.append(node);
    setTimeout(() => node.remove(), 1800);
  }

  function updatePrivacy() {
    if (!dom) return;
    dom.privacy.textContent = state.shareContext
      ? 'M2028 context sharing is on · memories stay private on your server'
      : 'Context sharing is off · THALAIVAR sees only this chat';
  }

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[character]));
  }

  function stripActionTagsClient(value) {
    return String(value || '')
      .replace(/<thalaivar_actions>[\s\S]*?<\/thalaivar_actions>/gi, '')
      .replace(/<thalaivar_actions[\s\S]*$/gi, '');
  }

  function stripMarkdownNoise(value) {
    return stripActionTagsClient(value)
      .replace(/^\s*#+\s*/gm, '')
      .replace(/[ \t]+#+\s*$/gm, '')
      .replace(/#{2,}/g, '')
      .replace(/^\s*(?:\*{3,}|-{3,}|_{3,}|={3,}|~{3,})\s*$/gm, '')
      .replace(/^\s*\*\s+/gm, '- ')
      .replace(/\*{2,}/g, '')
      .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
      .replace(/(^|\s)\*+(?=\s|$)/g, '$1')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n');
  }

  function polishReply(value) {
    const raw = stripActionTagsClient(String(value || '')).replace(/\r\n/g, '\n').replace(/[\u0000\u0001]/g, '');
    const blocks = [];
    let working = raw.replace(/```[\s\S]*?```/g, (match) => {
      const token = `\u0000B${blocks.length}\u0000`;
      blocks.push(match);
      return token;
    });
    const inline = [];
    working = working.replace(/`([^`\n]+)`/g, (_match, code) => {
      const token = `\u0001I${inline.length}\u0001`;
      inline.push(code);
      return token;
    });
    working = stripMarkdownNoise(working).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)');
    working = working.replace(/\u0001I(\d+)\u0001/g, (_m, i) => inline[Number(i)] || '');
    return working.replace(/\u0000B(\d+)\u0000/g, (_m, i) => blocks[Number(i)] || '').trim();
  }

  function renderMarkdown(value) {
    const raw = stripActionTagsClient(String(value || '')).replace(/\r\n/g, '\n').replace(/[\u0000\u0001]/g, '');
    const blocks = [];
    let working = raw.replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, (_match, code) => {
      const token = `\u0000B${blocks.length}\u0000`;
      blocks.push(`<pre class="tv-pre"><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`);
      return token;
    });

    working = escapeHtml(working);

    const inline = [];
    working = working.replace(/`([^`\n]+)`/g, (_match, code) => {
      const token = `\u0001I${inline.length}\u0001`;
      inline.push(`<code class="tv-code">${code}</code>`);
      return token;
    });

    working = stripMarkdownNoise(working);
    working = working.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );

    const lines = working.split('\n');
    const out = [];
    let list = null;
    let paragraph = [];

    const closeList = () => {
      if (list) {
        out.push(`</${list}>`);
        list = null;
      }
    };
    const flushParagraph = () => {
      if (!paragraph.length) return;
      out.push(`<p>${paragraph.join('<br>')}</p>`);
      paragraph = [];
    };

    for (const line of lines) {
      if (!line.trim()) {
        closeList();
        flushParagraph();
        continue;
      }

      const bullet = line.match(/^\s*[-*]\s+(.+)$/);
      if (bullet) {
        flushParagraph();
        if (list !== 'ul') {
          closeList();
          out.push('<ul>');
          list = 'ul';
        }
        out.push(`<li>${bullet[1]}</li>`);
        continue;
      }

      const numbered = line.match(/^\s*\d+\.\s+(.+)$/);
      if (numbered) {
        flushParagraph();
        if (list !== 'ol') {
          closeList();
          out.push('<ol>');
          list = 'ol';
        }
        out.push(`<li>${numbered[1]}</li>`);
        continue;
      }

      closeList();
      if (/^<h4>/.test(line) || /^\u0000B\d+\u0000$/.test(line)) {
        flushParagraph();
        out.push(line);
        continue;
      }
      paragraph.push(line);
    }

    closeList();
    flushParagraph();

    let html = out.join('');
    html = html.replace(/\u0000B(\d+)\u0000/g, (_match, index) => blocks[Number(index)] || '');
    html = html.replace(/\u0001I(\d+)\u0001/g, (_match, index) => inline[Number(index)] || '');
    return html;
  }

  function formatDate(value) {
    const date = new Date(Number(value));
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function scrollToBottom(force = false) {
    if (!dom) return;
    const node = dom.messages;
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 120;
    if (force || nearBottom) node.scrollTop = node.scrollHeight;
  }

  function updateQuick() {
    if (!dom) return;
    dom.quick.hidden = !state.enabled || state.messages.length > 0 || state.streaming;
  }

  function renderEmpty() {
    if (!dom) return;
    dom.messages.replaceChildren(
      el('div', { class: 'tv-empty' },
        el('span', { class: 'tv-orb tv-orb-lg' }),
        el('h3', { text: `At your service, ${addressName()}.` }),
        el('p', { text: 'Ask about your tasks, notes, drawings, screen time, habits, focus, or anything in M2028. THALAIVAR only sees data you choose to share.' })
      )
    );
    updateQuick();
  }

  function addMessage(message) {
    const wrap = el('div', { class: 'tv-msg tv-' + (message.role === 'user' ? 'u' : 'a') });
    if (message.role === 'assistant') {
      wrap.append(el('div', { class: 'tv-msg-role', text: 'THALAIVAR' }));
    }
    const body = el('div', { class: 'tv-msg-body' });
    if (message.role === 'assistant') {
      body.innerHTML = renderMarkdown(message.content || '');
      if (message.streaming) body.classList.add('tv-streaming');
    } else {
      body.textContent = message.content;
    }
    wrap.append(body);

    const actionBox = el('div', { class: 'tv-act-list', hidden: true });
    if (message.role === 'assistant') {
      wrap.append(actionBox);
    }

    const actions = el('div', { class: 'tv-msg-actions' });
    if (message.role === 'user') {
      actions.append(smallButton('Remember', () => rememberUserText(message.content)));
    } else if (!message.streaming && message.content) {
      actions.append(smallButton('Copy', () => copyText(polishReply(message.content))));
    }
    if (actions.childNodes.length) wrap.append(actions);

    dom.messages.append(wrap);
    const nodeRef = { wrap, body, actionBox, actions };
    if (message.role === 'assistant' && Array.isArray(message.actionItems) && message.actionItems.length) {
      renderMessageActions(nodeRef, message);
    }
    return nodeRef;
  }

  function addSystemError(message) {
    if (!dom) return;
    const wrap = el('div', { class: 'tv-msg tv-a tv-error' },
      el('div', { class: 'tv-msg-role', text: 'THALAIVAR' }),
      el('div', { class: 'tv-msg-body', text: message })
    );
    dom.messages.append(wrap);
    scrollToBottom(true);
  }

  function showTyping(node) {
    removeTyping(node);
    node.typing = el('span', {
      class: 'tv-typing',
      'aria-label': 'THALAIVAR is thinking',
    }, el('i'), el('i'), el('i'));
    node.body.append(node.typing);
  }

  function removeTyping(node) {
    if (node && node.typing) {
      node.typing.remove();
      node.typing = null;
    }
  }

  function finalizeAssistant(assistant, node, stopped = false) {
    if (!assistant || !node || assistant.finalized) return;
    assistant.finalized = true;
    removeTyping(node);
    assistant.streaming = false;
    node.body.classList.remove('tv-streaming');

    const hasActions = Array.isArray(assistant.actionItems) && assistant.actionItems.length > 0;
    if (!assistant.content && !hasActions) {
      const index = state.messages.indexOf(assistant);
      if (index >= 0) state.messages.splice(index, 1);
      node.wrap.remove();
      return;
    }

    node.body.innerHTML = renderMarkdown(assistant.content);
    if (stopped) node.body.append(el('span', { class: 'tv-stopped', text: ' (stopped)' }));
    if (hasActions) renderMessageActions(node, assistant);
    if (assistant.content) {
      node.actions.replaceChildren(smallButton('Copy', () => copyText(polishReply(assistant.content))));
      if (!node.actions.isConnected) node.wrap.append(node.actions);
    } else {
      node.actions.replaceChildren();
    }
    scrollToBottom();
  }

  function copyText(value) {
    const text = String(value || '');
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast('Copied.')).catch(() => toast('Could not copy.'));
      return;
    }
    const area = el('textarea', { class: 'tv-copyarea' });
    area.value = text;
    document.body.append(area);
    area.select();
    try {
      document.execCommand('copy');
      toast('Copied.');
    } catch {
      toast('Could not copy.');
    }
    area.remove();
  }

  function readAnyLS(key, fallback) {
    try {
      const raw = lsGet(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch {
      return fallback;
    }
  }

  function clipText(value, maxLen = 140) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
  }

  async function readNotesSnapshot() {
    let notes = [];
    let folders = [];
    let labels = [];
    try {
      if (typeof M2028Notes !== 'undefined' && M2028Notes && M2028Notes.state && Array.isArray(M2028Notes.state.notes) && M2028Notes.state.notes.length) {
        notes = M2028Notes.state.notes;
        folders = M2028Notes.state.folders || [];
        labels = M2028Notes.state.labels || [];
      } else if (typeof indexedDB !== 'undefined') {
        let shouldOpen = true;
        if (typeof indexedDB.databases === 'function') {
          const list = await Promise.race([
            indexedDB.databases(),
            new Promise((resolve) => setTimeout(() => resolve(null), 500)),
          ]);
          if (Array.isArray(list)) shouldOpen = list.some((entry) => entry && entry.name === 'm2028_notes');
        }
        if (shouldOpen) {
          const loaded = await Promise.race([
            new Promise((resolve) => {
              const req = indexedDB.open('m2028_notes', 1);
              req.onupgradeneeded = () => {
                const db = req.result;
                ['notes', 'folders', 'labels', 'blobs'].forEach((s) => {
                  if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
                });
                if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
              };
              req.onerror = () => resolve(null);
              req.onsuccess = () => {
                const db = req.result;
                try {
                  const names = ['notes', 'folders', 'labels'].filter((s) => db.objectStoreNames.contains(s));
                  if (!names.length) { db.close(); resolve(null); return; }
                  const tx = db.transaction(names, 'readonly');
                  const out = { notes: [], folders: [], labels: [] };
                  names.forEach((s) => {
                    const q = tx.objectStore(s).getAll();
                    q.onsuccess = () => { out[s] = Array.isArray(q.result) ? q.result : []; };
                  });
                  tx.oncomplete = () => { db.close(); resolve(out); };
                  tx.onerror = () => { db.close(); resolve(null); };
                } catch {
                  try { db.close(); } catch {}
                  resolve(null);
                }
              };
            }),
            new Promise((resolve) => setTimeout(() => resolve(null), 900)),
          ]);
          if (loaded) {
            notes = loaded.notes || [];
            folders = loaded.folders || [];
            labels = loaded.labels || [];
          }
        }
      }
    } catch { /* optional */ }

    const folderMap = Object.create(null);
    for (const f of folders) {
      if (f && f.id) folderMap[f.id] = clipText(f.name, 40);
    }
    const labelMap = Object.create(null);
    for (const l of labels) {
      if (l && l.id) labelMap[l.id] = clipText(l.name, 30);
    }

    const active = notes.filter((n) => n && !n.trashed && !n.archived);
    const archivedCount = notes.filter((n) => n && !n.trashed && n.archived).length;
    const sorted = active.slice().sort((a, b) => (Boolean(b.pinned) - Boolean(a.pinned)) || ((b.updated || 0) - (a.updated || 0)));

    const scratchpad = clipText(readJsonLS('hubNotes', '') || lsGet('ext_m2028_scratchpad') || '', 260);
    if (!notes.length && !scratchpad) return null;

    const summary = {
      activeCount: active.length,
      archivedCount,
      folders: folders.map((f) => clipText(f && f.name, 40)).filter(Boolean).slice(0, 12),
      recent: sorted.slice(0, 6).map((n) => {
        const entry = {
          id: clipText(n.id, 60),
          title: clipText(n.title, 80) || 'Untitled',
          folder: n.folderId === 'inbox' ? 'Inbox' : (folderMap[n.folderId] || 'Inbox'),
          listStyle: n.listStyle || 'none',
          pinned: Boolean(n.pinned),
          starred: Boolean(n.starred),
        };
        const body = clipText(n.body, 120);
        if (body) entry.body = body;
        if (Array.isArray(n.items) && n.items.length) {
          entry.checklist = n.items.slice(0, 6).map((item) => ({
            text: clipText(item && item.text, 80),
            done: Boolean(item && (item.done || item.checked)),
          }));
        }
        if (Array.isArray(n.labels) && n.labels.length) {
          entry.labels = n.labels.map((id) => labelMap[id] || id).filter(Boolean).slice(0, 5);
        }
        if (n.reminder) entry.reminder = String(n.reminder).slice(0, 40);
        if (n.m2028draw) entry.hasDrawing = true;
        return entry;
      }),
    };
    if (scratchpad) summary.scratchpad = scratchpad;
    return summary;
  }

  function collectDrawSnapshot() {
    let scene = null;
    try {
      if (typeof M2028Draw !== 'undefined' && M2028Draw && M2028Draw.state && Array.isArray(M2028Draw.state.els) && (M2028Draw.state.els.length || document.getElementById('dr-cv'))) {
        scene = M2028Draw.state;
      }
    } catch { /* fallback to localStorage */ }
    if (!scene) scene = readAnyLS('m2028_draw_v1', null);
    if (!scene || !Array.isArray(scene.els)) return null;

    const els = scene.els.filter(Boolean);
    const lib = readAnyLS('m2028_draw_lib_v1', []);
    if (!els.length && (!Array.isArray(lib) || !lib.length) && !scene.noteId) return null;

    const byType = Object.create(null);
    const byId = Object.create(null);
    const texts = [];
    for (const elItem of els) {
      const t = String(elItem.type || 'shape');
      byType[t] = (byType[t] || 0) + 1;
      if (elItem.id) byId[elItem.id] = elItem;
      const label = clipText(elItem.text || elItem.label || '', 140);
      if (label && texts.length < 18) {
        texts.push({ type: t, text: label });
      }
    }

    const connections = [];
    for (const elItem of els) {
      if (elItem.type !== 'arrow' || connections.length >= 12) continue;
      const startEl = elItem.startBinding && byId[elItem.startBinding.id];
      const endEl = elItem.endBinding && byId[elItem.endBinding.id];
      const from = startEl ? (clipText(startEl.text || startEl.label, 50) || startEl.type) : '';
      const to = endEl ? (clipText(endEl.text || endEl.label, 50) || endEl.type) : '';
      if (from || to) connections.push((from || '?') + ' -> ' + (to || '?'));
    }

    return {
      elementCount: els.length,
      types: byType,
      texts,
      connections,
      linkedNoteId: scene.noteId || null,
      libraryCount: Array.isArray(lib) ? lib.length : 0,
    };
  }

  function collectScreenTimeSnapshot(today) {
    const devices = readJsonLS('screenTimeDevices', {});
    const localDays = readAnyLS('m2028_time_stats', {});
    const extDays = (typeof window !== 'undefined' && window.__stExtDays) || null;
    const allDays = Object.assign({}, localDays || {}, extDays || {});

    const domains = Object.create(null);
    const deviceSummary = [];
    let todaySeconds = 0;
    let yesterdaySeconds = 0;
    let weekSeconds = 0;
    const yDate = localDate(new Date(Date.now() - 86400000));
    const weekSet = new Set(Array.from({ length: 7 }, (_, i) => localDate(new Date(Date.now() - i * 86400000))));

    const devEntries = Object.entries(devices && typeof devices === 'object' ? devices : {})
      .filter(([, d]) => d && !d.rm);

    for (const [, dev] of devEntries) {
      const tSec = dev.date === today ? Number(dev.totalSeconds || 0) : 0;
      todaySeconds += tSec;
      const label = clipText(dev.nm || dev.name || 'Device', 40);
      if (tSec > 0 || dev.date === today) {
        deviceSummary.push({ name: label, todayMinutes: Math.round(tSec / 60) });
      }
      if (dev.date === today && dev.domains) {
        for (const [domKey, info] of Object.entries(dev.domains)) {
          if (!info) continue;
          const prev = domains[domKey] || { seconds: 0, category: info.category || 'other', title: info.title || domKey };
          prev.seconds += Number(info.seconds || 0);
          if (info.category) prev.category = info.category;
          domains[domKey] = prev;
        }
      }
      if (dev.date === yDate) yesterdaySeconds += Number(dev.totalSeconds || 0);
      if (weekSet.has(dev.date)) weekSeconds += Number(dev.totalSeconds || 0);
      if (dev.days && typeof dev.days === 'object') {
        for (const [dayKey, dayInfo] of Object.entries(dev.days)) {
          if (!dayInfo || dayKey === dev.date) continue;
          const sec = Number(dayInfo.t || dayInfo.totalSeconds || 0);
          if (dayKey === today) todaySeconds += sec;
          if (dayKey === yDate) yesterdaySeconds += sec;
          if (weekSet.has(dayKey)) weekSeconds += sec;
        }
      }
    }

    if (!devEntries.length && allDays && typeof allDays === 'object') {
      const todayRec = allDays[today];
      if (todayRec) {
        todaySeconds = Number(todayRec.totalSeconds || todayRec.t || 0);
        const doms = todayRec.domains || todayRec.d || {};
        for (const [domKey, info] of Object.entries(doms)) {
          if (!info) continue;
          domains[domKey] = {
            seconds: Number(info.seconds || 0),
            category: info.category || 'other',
            title: info.title || domKey,
          };
        }
      }
      if (allDays[yDate]) yesterdaySeconds = Number(allDays[yDate].totalSeconds || allDays[yDate].t || 0);
      for (const dayKey of weekSet) {
        if (allDays[dayKey]) weekSeconds += Number(allDays[dayKey].totalSeconds || allDays[dayKey].t || 0);
      }
    }

    if (!todaySeconds && !yesterdaySeconds && !weekSeconds && !deviceSummary.length) return null;

    let productiveSec = 0;
    let distractingSec = 0;
    const topSitesToday = Object.entries(domains)
      .sort((a, b) => b[1].seconds - a[1].seconds)
      .map(([site, info]) => {
        const cat = String(info.category || 'other').toLowerCase();
        if (cat === 'productive') productiveSec += info.seconds;
        else if (cat === 'distracting' || cat === 'waste') distractingSec += info.seconds;
        return {
          site: clipText(site, 60),
          minutes: Math.round(info.seconds / 60),
          category: cat,
        };
      })
      .filter((item) => item.minutes > 0)
      .slice(0, 10);

    return {
      todayMinutes: Math.round(todaySeconds / 60),
      yesterdayMinutes: Math.round(yesterdaySeconds / 60),
      weekMinutes: Math.round(weekSeconds / 60),
      productiveMinutesToday: Math.round(productiveSec / 60),
      distractingMinutesToday: Math.round(distractingSec / 60),
      devices: deviceSummary.slice(0, 5),
      topSitesToday,
    };
  }

  async function collectContext() {
    const context = {
      today: localDate(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'local',
    };

    try {
      const tasks = typeof getTasks === 'function' ? getTasks() : readJsonLS('tasks', []);
      const list = Array.isArray(tasks) ? tasks : [];
      const pending = list.filter((task) => task && !task.done);
      context.tasks = {
        total: list.length,
        pendingCount: pending.length,
        dueTodayCount: pending.filter((task) => task.date === context.today).length,
        overdueCount: pending.filter((task) => task.date && task.date < context.today).length,
        completedToday: list.filter((task) => task && task.done && task.date === context.today).length,
        pending: pending.slice(0, 12).map((task) => ({
          id: clipText(task.id, 60),
          text: clipText(task.text, 100),
          date: task.date || null,
          time: task.time || null,
          overdue: Boolean(task.date && task.date < context.today),
        })),
      };
    } catch { /* optional context */ }

    try {
      const habits = typeof getHabs === 'function' ? getHabs() : readJsonLS('habs', []);
      const history = readJsonLS('hd', {});
      const todayMap = history[context.today] || {};
      const list = Array.isArray(habits) ? habits : [];
      let checked = 0;
      let slots = 0;
      for (let offset = 0; offset < 7; offset += 1) {
        const day = localDate(new Date(Date.now() - offset * 86400000));
        const map = history[day] || {};
        checked += Object.keys(map).filter((id) => map[id]).length;
        slots += list.length;
      }
      context.habits = {
        total: list.length,
        doneToday: list.filter((habit) => todayMap[habit.id]).length,
        completionRate7d: slots ? Math.min(100, Math.round((checked / slots) * 100)) : 0,
        items: list.slice(0, 14).map((habit) => ({
          id: clipText(habit.id, 60),
          label: clipText(habit.label, 60),
          days: clipText(habit.days || 'daily', 30),
          doneToday: Boolean(todayMap[habit.id]),
        })),
      };
    } catch { /* optional context */ }

    try {
      const counts = readJsonLS('pd', {});
      let sessions7d = 0;
      for (let offset = 0; offset < 7; offset += 1) {
        const day = localDate(new Date(Date.now() - offset * 86400000));
        sessions7d += Number(counts[day] || 0) || 0;
      }
      const shard = readJsonLS('pomh_' + context.today.slice(0, 7), []);
      const todaySessions = Array.isArray(shard)
        ? shard.filter((session) => session && session.d === context.today)
        : [];
      const focusSecondsToday = todaySessions.reduce(
        (sum, session) => sum + (Number(session.dur) || 0),
        0
      );
      const pomBridge = (typeof window !== 'undefined' && window.M2028Pom && typeof window.M2028Pom.getState === 'function')
        ? window.M2028Pom.getState()
        : null;
      const pomLive = readJsonLS('pomLive', null);
      const subjects = readJsonLS('pomSubjects', null);
      const bestStreak = readJsonLS('bestSt', null);
      context.pomodoro = {
        sessionsToday: Number(counts[context.today] || 0) || 0,
        sessions7d,
        focusMinutesToday: Math.round(focusSecondsToday / 60),
        bestStreak: typeof bestStreak === 'number' ? bestStreak : undefined,
        subjects: Array.isArray(subjects) ? subjects.map((s) => clipText(s && (s.name || s.t || s.n || s), 40)).filter(Boolean).slice(0, 10) : undefined,
        timer: pomBridge ? {
          running: Boolean(pomBridge.run),
          mode: pomBridge.mode,
          remainingMinutes: Math.max(0, Math.round((Number(pomBridge.remainingSec) || 0) / 60)),
          focusMinutes: pomBridge.focusMinutes,
          breakMinutes: pomBridge.breakMinutes,
          longBreakMinutes: pomBridge.longBreakMinutes,
          currentSession: pomBridge.cur,
          totalSessions: pomBridge.total,
          subject: pomBridge.subject || null,
          sound: pomBridge.sound,
        } : undefined,
        activeTimer: pomBridge && pomBridge.run
          ? { mode: pomBridge.mode, subject: pomBridge.subject || null }
          : (pomLive && pomLive.run ? { mode: pomLive.mode, subject: pomLive.sub || null } : undefined),
      };
    } catch { /* optional context */ }

    try {
      if (typeof window !== 'undefined' && window.M2028Hub && typeof window.M2028Hub.getState === 'function') {
        const hs = window.M2028Hub.getState();
        context.hub = {
          timerRunning: Boolean(hs.timerRun),
          timerRemainingSec: Number(hs.timerRemainingSec) || 0,
          stopwatchRunning: Boolean(hs.swRun),
        };
      }
    } catch { /* optional context */ }

    try {
      if (typeof window !== 'undefined' && window.M2028Money && typeof window.M2028Money.getState === 'function') {
        const ms = window.M2028Money.getState();
        context.money = {
          currency: ms.cur || '₹',
          shape: ms.shape || 'circle',
          categories: Array.isArray(ms.categories) ? ms.categories.slice(0, 14) : undefined,
          monthIncome: ms.monthIncome || 0,
          monthExpense: ms.monthExpense || 0,
          goals: Array.isArray(ms.goals) ? ms.goals.slice(0, 8).map((g) => ({
            id: clipText(g.id, 60),
            name: clipText(g.name, 60),
            target: g.target,
            saved: g.saved,
            pct: g.pct,
            pinned: Boolean(g.pinned),
          })) : [],
          budgets: ms.budgets && typeof ms.budgets === 'object' ? ms.budgets : undefined,
          recentTx: Array.isArray(ms.recentTx) ? ms.recentTx.slice(-5).map((tx) => ({
            id: clipText(tx.id, 40),
            date: tx.d,
            type: tx.t === 'i' ? 'income' : 'expense',
            amount: tx.a,
            category: clipText(tx.c, 30),
            note: tx.n ? clipText(tx.n, 50) : undefined,
          })) : undefined,
          recurring: Array.isArray(ms.recurring) && ms.recurring.length
            ? ms.recurring.slice(0, 8).map((r) => ({ id: r.id, type: r.type, amount: r.amount, category: r.category, note: clipText(r.note, 40), day: r.day }))
            : undefined,
        };
      }
    } catch { /* optional context */ }

    try {
      const screenTime = collectScreenTimeSnapshot(context.today);
      if (screenTime) context.screenTime = screenTime;
    } catch { /* optional context */ }

    try {
      const block = (typeof window !== 'undefined' && window.m2028BlockState && (window.m2028BlockState.blocklist || window.m2028BlockState.limits))
        ? window.m2028BlockState
        : readJsonLS('blockState', null);
      if (block && ((block.blocklist && block.blocklist.length) || (block.limits && block.limits.length))) {
        context.blockedSites = {
          blocklist: (block.blocklist || []).slice(0, 15).map((d) => clipText(d, 60)),
          limits: (block.limits || []).slice(0, 10),
          locked: Boolean(block.lock),
        };
      }
    } catch { /* optional context */ }

    try {
      const notes = await readNotesSnapshot();
      if (notes) context.notes = notes;
    } catch { /* optional context */ }

    try {
      const draw = collectDrawSnapshot();
      if (draw) context.draw = draw;
    } catch { /* optional context */ }

    try {
      const meds = readJsonLS('meds', []);
      const medLog = readJsonLS('medLog', {});
      const medState = (typeof window !== 'undefined' && window.M2028Meds && typeof window.M2028Meds.getState === 'function')
        ? window.M2028Meds.getState(context.today)
        : null;
      if (Array.isArray(meds) && meds.length) {
        const takenToday = medState
          ? medState.dosesToday.filter((d) => d.taken).length
          : Object.keys(medLog || {}).filter((k) => k.endsWith('@' + context.today) || k.includes(context.today)).length;
        context.medicines = {
          total: meds.length,
          takenTodayCount: takenToday,
          items: meds.slice(0, 8).map((m) => ({
            name: clipText(m.name, 60),
            dose: clipText(m.dose || m.dosage || '', 40) || undefined,
            stock: typeof m.stock === 'number' ? m.stock : undefined,
            times: Array.isArray(m.times) ? m.times.slice(0, 5) : undefined,
          })),
          dosesToday: medState && Array.isArray(medState.dosesToday)
            ? medState.dosesToday.slice(0, 12).map((d) => ({
                name: clipText(d.name, 50),
                dose: clipText(d.dose || '', 30) || undefined,
                time: d.time,
                taken: Boolean(d.taken),
              }))
            : undefined,
        };
      }
    } catch { /* optional context */ }

    try {
      const bfLog = readJsonLS('bfLog', []);
      const ml = readJsonLS('ml', []);
      const miles = readJsonLS('miles', []);
      if ((Array.isArray(bfLog) && bfLog.length) || (Array.isArray(ml) && ml.length)) {
        const latestBf = Array.isArray(bfLog) && bfLog.length ? bfLog[bfLog.length - 1] : null;
        const latestMl = Array.isArray(ml) && ml.length ? ml[ml.length - 1] : null;
        context.body = {
          latestBodyFat: latestBf ? { date: latestBf.date, value: latestBf.val } : null,
          latestMeasurement: latestMl ? { date: latestMl.date, weight: latestMl.wt, waist: latestMl.w, neck: latestMl.n } : null,
          milestones: Array.isArray(miles) ? miles.slice(0, 5).map((m) => ({ value: m.v, when: m.w, label: clipText(m.l, 50) })) : undefined,
        };
      }
    } catch { /* optional context */ }

    try {
      const scheds = readJsonLS('scheds', null);
      if (scheds && typeof scheds === 'object' && Object.keys(scheds).length) {
        const tracks = {};
        for (const [track, entries] of Object.entries(scheds).slice(0, 6)) {
          if (Array.isArray(entries) && entries.length) {
            tracks[track] = entries.slice(0, 6).map((item) => ({
              time: clipText(item.t, 30),
              subject: clipText(item.s, 60),
            }));
          }
        }
        if (Object.keys(tracks).length) context.timetable = tracks;
      }
    } catch { /* optional context */ }

    try {
      const us = readJsonLS('us', {});
      const customBooks = readJsonLS('customBooks', []);
      const usEntries = us && typeof us === 'object' ? Object.entries(us) : [];
      const allBooks = (typeof BOOKS !== 'undefined' && BOOKS ? Object.values(BOOKS).flat() : [])
        .concat(Array.isArray(customBooks) ? customBooks : []);
      if (usEntries.length || allBooks.length) {
        let done = 0;
        let reading = 0;
        for (const [, val] of usEntries) {
          if (String(val).startsWith('done')) done += 1;
          else if (String(val) && val !== 'p') reading += 1;
        }
        const activeOrSample = allBooks
          .filter((b) => b && b.id)
          .sort((a, b) => ((us[a.id] && us[a.id] !== 'p') ? 0 : 1) - ((us[b.id] && us[b.id] !== 'p') ? 0 : 1))
          .slice(0, 10)
          .map((b) => ({
            id: b.id,
            title: clipText(b.t || b.title || b.n, 60),
            status: us[b.id] || 'p',
            chapters: Array.isArray(b.chs) ? b.chs.length : 0,
          }));
        context.upscBooks = {
          title: clipText(readJsonLS('upscTitle', ''), 60) || undefined,
          trackedCount: usEntries.length,
          doneCount: done,
          readingCount: reading,
          books: activeOrSample.length ? activeOrSample : undefined,
          customBooks: Array.isArray(customBooks) ? customBooks.slice(0, 6).map((b) => clipText(b.title || b.t, 60)) : undefined,
        };
      }
    } catch { /* optional context */ }

    try {
      const courses = typeof getAiCourses === 'function' ? getAiCourses() : readJsonLS('aic', []);
      const status = readJsonLS('as', {});
      const list = Array.isArray(courses) ? courses : [];
      const active = list.filter((course) => status[course.id] === 'active');
      context.courses = {
        total: list.length,
        active: active.length,
        completed: list.filter((course) => status[course.id] === 'done').length,
        top: active.slice(0, 5).map((course) => clipText(course.t, 90)),
        items: list.slice(0, 10).map((course) => ({
          id: course.id,
          title: clipText(course.t, 70),
          status: status[course.id] || course.st || 'pending',
        })),
      };
    } catch { /* optional context */ }

    try {
      const projects = typeof getMyProj === 'function' ? getMyProj() : readJsonLS('myProj', []);
      const list = Array.isArray(projects) ? projects : [];
      context.projects = {
        total: list.length,
        recent: list.slice(0, 6).map((project) => ({
          name: clipText(project.name || project.t || project.title, 70),
          status: project.status || 'Planned',
          diff: project.diff || undefined,
        })),
      };
    } catch { /* optional context */ }

    try {
      const phases = typeof getPhases === 'function' ? getPhases() : readJsonLS('phases', []);
      const list = Array.isArray(phases) ? phases : [];
      context.roadmap = {
        heading: clipText(readJsonLS('roadHead', ''), 80) || undefined,
        phaseCount: list.length,
        top: list.slice(0, 5).map((phase) => clipText(phase.t || phase.title, 90)),
      };
    } catch { /* optional context */ }

    try {
      const plans = readJsonLS('plans', {});
      const highlights = readJsonLS('hl', {});
      const widgets = readJsonLS('customWidgets', []);
      const enabledWidgets = Array.isArray(widgets)
        ? widgets.filter((w) => w && w.enabled !== false)
        : [];
      const checklists = enabledWidgets
        .filter((w) => w.type === 'checklist')
        .slice(0, 6)
        .map((w) => ({
          id: clipText(w.id, 60),
          title: clipText(w.title, 60),
          items: Array.isArray(w.items)
            ? w.items.slice(0, 12).map((it) => ({
                id: clipText(it.id, 60),
                text: clipText(it.text, 80),
                done: Boolean(it.done),
                indent: Number(it.indent) || 0,
              }))
            : [],
        }));
      const countdowns = enabledWidgets
        .filter((w) => w.type === 'countdown')
        .slice(0, 6)
        .map((w) => ({
          id: clipText(w.id, 60),
          title: clipText(w.title, 60),
          date: w.date || undefined,
        }));
      const widgetList = enabledWidgets.slice(0, 6).map((w) => ({
        id: clipText(w.id, 60),
        type: w.type,
        title: clipText(w.title, 60),
        date: w.date || undefined,
        note: w.note ? clipText(w.note, 100) : undefined,
      }));
      context.plans = {
        today: clipText(plans[context.today], 240),
        highlight: clipText(highlights[context.today], 140),
        checklists: checklists.length ? checklists : undefined,
        countdowns: countdowns.length ? countdowns : undefined,
        widgets: widgetList.length ? widgetList : undefined,
      };
    } catch { /* optional context */ }

    try {
      const period = readJsonLS('period', null);
      if (period && period.days && Object.keys(period.days).length) {
        const recentDays = Object.keys(period.days).sort().slice(-5).map((d) => ({
          date: d,
          period: Boolean(period.days[d].p),
          flow: period.days[d].flow || undefined,
          symptoms: Array.isArray(period.days[d].sym) ? period.days[d].sym.slice(0, 6) : undefined,
          note: period.days[d].note ? clipText(period.days[d].note, 100) : undefined,
        }));
        context.period = {
          cycleLength: period.cycle || 28,
          periodLength: period.plen || 5,
          recentDays,
        };
      }
    } catch { /* optional context */ }

    try {
      const activeVw = document.querySelector('.vw.on');
      const dashCfg = typeof getDashCfg === 'function' ? getDashCfg() : readJsonLS('dashCfg', {});
      context.app = {
        theme: readJsonLS('theme', 'dark'),
        activeView: activeVw ? activeVw.id.replace(/^v-/, '') : undefined,
        dashboardWidgets: typeof DASH_WIDGETS !== 'undefined' && Array.isArray(DASH_WIDGETS)
          ? DASH_WIDGETS.map((w) => ({
              id: w.id,
              visible: (w.id === 'meds' || w.id === 'goal') ? dashCfg[w.id] === true : dashCfg[w.id] !== false,
            }))
          : undefined,
      };
    } catch { /* optional context */ }

    return context;
  }

  function resolveActionDate(value) {
    if (value === null || value === undefined || value === '') return null;
    const raw = String(value).trim();
    const low = raw.toLowerCase();
    if (/^\d{4}-\d{2}-\d{2}$/.test(low)) return low;
    if (low === 'today') return localDate();
    if (low === 'tomorrow') return localDate(new Date(Date.now() + 86400000));
    if (low === 'yesterday') return localDate(new Date(Date.now() - 86400000));
    const inDays = low.match(/^(?:in\s+)?\+?(\d{1,4})\s*(?:d|day|days)$/);
    if (inDays) return localDate(new Date(Date.now() + Number(inDays[1]) * 86400000));
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return localDate(new Date(parsed));
    return null;
  }

  function matchByQuery(list, { id, query }, labelField) {
    const arr = Array.isArray(list) ? list.filter(Boolean) : [];
    if (id) {
      const exactId = arr.find((item) => String(item.id || '') === String(id));
      if (exactId) return exactId;
    }
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    const getText = (item) => String(item[labelField] || item.title || item.name || item.label || item.text || item.t || '').trim().toLowerCase();
    return arr.find((item) => getText(item) === q)
      || arr.find((item) => getText(item).startsWith(q))
      || arr.find((item) => getText(item).includes(q))
      || null;
  }

  function getAppStoreGo(key, fallback) {
    if (typeof S !== 'undefined' && S && typeof S.go === 'function') return S.go(key, fallback);
    return readJsonLS(key, fallback);
  }

  function setAppStoreVal(key, val) {
    if (typeof S !== 'undefined' && S && typeof S.s === 'function') S.s(key, val);
    else lsSet('m_' + key, JSON.stringify(val));
  }

  function safeTodayKey() {
    return typeof TK === 'function' ? TK() : localDate();
  }

  function refreshHabitsUI() {
    try { if (typeof renderHabits === 'function') renderHabits(); } catch { /* noop */ }
    try { if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
    try { if (typeof renderCal === 'function') renderCal(); } catch { /* noop */ }
  }

  function registerCustomWidgetOnDash(widgetId) {
    try {
      const cfg = typeof getDashCfg === 'function' ? getDashCfg() : getAppStoreGo('dashCfg', {});
      if (typeof _dashPutLast === 'function') _dashPutLast(cfg, 'cw:' + widgetId);
      setAppStoreVal('dashCfg', cfg);
      if (typeof applyDashCfg === 'function') applyDashCfg();
      if (typeof renderDash === 'function') renderDash();
    } catch { /* noop */ }
  }

  function findChecklistAndItem(p) {
    const cw = getAppStoreGo('customWidgets', []);
    const checklists = Array.isArray(cw) ? cw.filter((w) => w && w.type === 'checklist') : [];
    let widget = (p.listId || p.listTitle)
      ? matchByQuery(checklists, { id: p.listId, query: p.listTitle }, 'title')
      : (checklists.length === 1 ? checklists[0] : null);

    let item = null;
    if (widget && Array.isArray(widget.items) && (p.itemId || p.itemText)) {
      item = matchByQuery(widget.items, { id: p.itemId, query: p.itemText }, 'text');
    } else if (!widget && (p.itemId || p.itemText)) {
      for (const candidate of checklists) {
        const found = matchByQuery(candidate.items, { id: p.itemId, query: p.itemText }, 'text');
        if (found) {
          widget = candidate;
          item = found;
          break;
        }
      }
    }
    return { cw, checklists, widget, item };
  }

  async function executeM2028Action(action) {
    if (!action || !action.type) return { ok: false, message: 'Invalid action.' };
    const type = String(action.type);
    const p = (action.params && typeof action.params === 'object') ? action.params : {};

    try {
      switch (type) {
        case 'start_pomodoro': {
          if (!window.M2028Pom) return { ok: false, message: 'Pomodoro module unavailable.' };
          const st = window.M2028Pom.start(p);
          const mins = Math.max(1, Math.round((st.phaseLengthSec || 0) / 60));
          return { ok: true, message: `Pomodoro started: ${mins}m ${st.mode}${st.subject ? ' (' + st.subject + ')' : ''}.` };
        }
        case 'pause_pomodoro': {
          if (!window.M2028Pom) return { ok: false, message: 'Pomodoro module unavailable.' };
          window.M2028Pom.pause();
          return { ok: true, message: 'Pomodoro paused.' };
        }
        case 'resume_pomodoro': {
          if (!window.M2028Pom) return { ok: false, message: 'Pomodoro module unavailable.' };
          window.M2028Pom.resume();
          return { ok: true, message: 'Pomodoro resumed.' };
        }
        case 'stop_pomodoro': {
          if (!window.M2028Pom) return { ok: false, message: 'Pomodoro module unavailable.' };
          window.M2028Pom.stop();
          return { ok: true, message: 'Pomodoro reset.' };
        }
        case 'edit_pomodoro': {
          if (!window.M2028Pom) return { ok: false, message: 'Pomodoro module unavailable.' };
          const st = window.M2028Pom.edit(p);
          return { ok: true, message: `Pomodoro updated (${st.focusMinutes}m focus / ${st.breakMinutes}m break).` };
        }
        case 'add_pomodoro_subject': {
          if (!window.M2028Pom) return { ok: false, message: 'Pomodoro module unavailable.' };
          const list = window.M2028Pom.addSubject(p.name);
          if (!list) return { ok: false, message: 'Could not add subject.' };
          return { ok: true, message: `Pomodoro subject "${list.n || p.name}" ready.` };
        }
        case 'delete_pomodoro_subject': {
          if (!window.M2028Pom || typeof window.M2028Pom.deleteSubject !== 'function') {
            return { ok: false, message: 'Pomodoro module unavailable.' };
          }
          const removed = window.M2028Pom.deleteSubject(p.name || p.id);
          if (!removed) return { ok: false, message: `Pomodoro subject "${p.name || p.id}" not found.` };
          return { ok: true, message: `Deleted Pomodoro subject "${removed.n}".` };
        }
        case 'control_nsdr': {
          if (!window.M2028Pom || typeof window.M2028Pom.nsdr !== 'function') {
            return { ok: false, message: 'NSDR player unavailable.' };
          }
          const res = window.M2028Pom.nsdr(p.action || 'toggle');
          if (!res || !res.ok) return { ok: false, message: 'NSDR player unavailable.' };
          return { ok: true, message: `Susurrus NSDR ${p.action === 'restart' ? 'restarted' : (res.playing ? 'playing' : 'paused')}.` };
        }

        case 'start_countdown_timer': {
          if (!window.M2028Hub || typeof window.M2028Hub.timerStart !== 'function') {
            return { ok: false, message: 'Countdown timer unavailable.' };
          }
          const st = window.M2028Hub.timerStart(p);
          const mins = Math.floor((st.timerRemainingSec || 0) / 60);
          const secs = (st.timerRemainingSec || 0) % 60;
          const label = secs ? `${mins}m ${secs}s` : `${mins}m`;
          return { ok: true, message: `Started ${label} countdown timer.` };
        }
        case 'control_countdown_timer': {
          if (!window.M2028Hub) return { ok: false, message: 'Countdown timer unavailable.' };
          const act = p.action || 'pause';
          if (act === 'pause') window.M2028Hub.timerPause();
          else if (act === 'resume') window.M2028Hub.timerResume(p);
          else if (act === 'reset') window.M2028Hub.timerReset();
          else window.M2028Hub.timerStart(p);
          return { ok: true, message: `Countdown timer ${act === 'reset' ? 'reset' : act === 'pause' ? 'paused' : 'running'}.` };
        }
        case 'control_stopwatch': {
          if (!window.M2028Hub) return { ok: false, message: 'Stopwatch unavailable.' };
          const act = p.action || 'start';
          if (act === 'pause') window.M2028Hub.swPause();
          else if (act === 'lap') window.M2028Hub.swLap();
          else if (act === 'reset') window.M2028Hub.swReset();
          else window.M2028Hub.swStart(p);
          return { ok: true, message: `Stopwatch ${act}.` };
        }
        case 'set_hub_notes': {
          if (!window.M2028Hub || typeof window.M2028Hub.setNotes !== 'function') {
            return { ok: false, message: 'Hub quick notes unavailable.' };
          }
          window.M2028Hub.setNotes(p);
          return { ok: true, message: 'Updated Hub scratchpad notes.' };
        }

        case 'create_savings_goal': {
          if (!window.M2028Money) return { ok: false, message: 'Savings module unavailable.' };
          const created = window.M2028Money.createGoal(p);
          if (!created) return { ok: false, message: 'Could not create savings goal.' };
          return { ok: true, message: `Created savings goal "${created.name}" (${created.saved}/${created.target}).` };
        }
        case 'update_savings_goal': {
          if (!window.M2028Money) return { ok: false, message: 'Savings module unavailable.' };
          const updated = window.M2028Money.updateGoal(p);
          if (!updated) return { ok: false, message: 'Savings goal not found.' };
          return { ok: true, message: `Updated "${updated.name}": ${updated.saved}/${updated.target}.` };
        }
        case 'delete_savings_goal': {
          if (!window.M2028Money) return { ok: false, message: 'Savings module unavailable.' };
          const deleted = window.M2028Money.deleteGoal(p);
          if (!deleted) return { ok: false, message: 'Savings goal not found.' };
          return { ok: true, message: `Deleted savings goal "${deleted.name}".` };
        }
        case 'add_money_transaction': {
          if (!window.M2028Money) return { ok: false, message: 'Money module unavailable.' };
          const tx = window.M2028Money.addTx({ ...p, date: resolveActionDate(p.date) || undefined });
          if (!tx) return { ok: false, message: 'Could not log transaction.' };
          return { ok: true, message: `Logged ${tx.t === 'i' ? 'income' : 'expense'} ${tx.a} (${tx.c}).` };
        }
        case 'delete_money_transaction': {
          if (!window.M2028Money || typeof window.M2028Money.deleteTx !== 'function') {
            return { ok: false, message: 'Money module unavailable.' };
          }
          const removed = window.M2028Money.deleteTx({ ...p, date: p.date ? (resolveActionDate(p.date) || undefined) : undefined });
          if (!removed) return { ok: false, message: 'Matching transaction not found.' };
          return { ok: true, message: `Deleted ${removed.t === 'i' ? 'income' : 'expense'} transaction ${removed.a} (${removed.n || removed.c}).` };
        }
        case 'set_budget': {
          if (!window.M2028Money) return { ok: false, message: 'Money module unavailable.' };
          const b = window.M2028Money.setBudget(p);
          if (!b) return { ok: false, message: 'Could not set budget.' };
          return { ok: true, message: `Budget for ${b.category} set to ${b.amount}.` };
        }
        case 'manage_recurring_transaction': {
          if (!window.M2028Money) return { ok: false, message: 'Money module unavailable.' };
          if (p.action === 'delete') {
            const removed = window.M2028Money.deleteRecurring(p);
            if (!removed) return { ok: false, message: 'Recurring transaction not found.' };
            return { ok: true, message: `Removed recurring transaction "${removed.n || removed.c}".` };
          }
          const rec = window.M2028Money.addRecurring(p);
          if (!rec) return { ok: false, message: 'Could not add recurring transaction.' };
          return { ok: true, message: `Added recurring ${rec.t === 'i' ? 'income' : 'expense'} ${rec.a} (${rec.n || rec.c}) on day ${rec.day}.` };
        }
        case 'set_money_settings': {
          if (!window.M2028Money) return { ok: false, message: 'Money module unavailable.' };
          const bits = [];
          if (p.currency && window.M2028Money.setCurrency) {
            window.M2028Money.setCurrency(p.currency);
            bits.push(`currency ${p.currency}`);
          }
          if (p.goalShape && window.M2028Money.setShape) {
            window.M2028Money.setShape(p.goalShape);
            bits.push(`goal view ${p.goalShape}`);
          }
          if (p.addCategory && window.M2028Money.addCategory) {
            const cat = window.M2028Money.addCategory(p.addCategory);
            if (cat) bits.push(`added category "${cat}"`);
          }
          return bits.length ? { ok: true, message: `Updated Money (${bits.join(', ')}).` } : { ok: false, message: 'No Money settings updated.' };
        }

        case 'tick_habit': {
          const habits = typeof getHabs === 'function' ? getHabs() : getAppStoreGo('habs', []);
          const hab = matchByQuery(habits, { id: p.id, query: p.label }, 'label');
          if (!hab) return { ok: false, message: `Habit "${p.label || p.id}" not found.` };
          const today = safeTodayKey();
          const dayKey = (p.date && resolveActionDate(p.date)) || today;
          const hd = { ...getAppStoreGo('hd', {}) };
          const dayMap = { ...(hd[dayKey] || {}) };
          const current = Boolean(dayMap[hab.id]);
          const desired = p.done === undefined ? !current : Boolean(p.done);
          if (current !== desired) {
            dayMap[hab.id] = desired;
            hd[dayKey] = dayMap;
            setAppStoreVal('hd', hd);
            refreshHabitsUI();
            if (desired && dayKey === today && typeof checkStreakMilestone === 'function') {
              try { checkStreakMilestone(); } catch { /* noop */ }
            }
          }
          return { ok: true, message: `${desired ? 'Ticked' : 'Unchecked'} habit "${hab.label}"${dayKey !== today ? ` (${dayKey})` : ''}.` };
        }
        case 'add_habit': {
          const habits = typeof getHabs === 'function' ? [...getHabs()] : [...getAppStoreGo('habs', [])];
          const existing = matchByQuery(habits, { query: p.label }, 'label');
          if (existing && existing.label.toLowerCase() === String(p.label).toLowerCase()) {
            return { ok: true, message: `Habit "${existing.label}" already exists.` };
          }
          const newHab = { id: 'h' + Date.now(), label: p.label, days: p.days || 'daily' };
          if (p.time) newHab.time = p.time;
          habits.push(newHab);
          setAppStoreVal('habs', habits);
          refreshHabitsUI();
          try { if (p.time && window.m2028SyncReminders) window.m2028SyncReminders(); } catch { /* noop */ }
          return { ok: true, message: `Added habit "${p.label}".` };
        }
        case 'edit_habit': {
          const habits = typeof getHabs === 'function' ? [...getHabs()] : [...getAppStoreGo('habs', [])];
          const hab = matchByQuery(habits, { id: p.id, query: p.label }, 'label');
          if (!hab) return { ok: false, message: `Habit "${p.label || p.id}" not found.` };
          if (p.newLabel) hab.label = p.newLabel;
          if (p.days) hab.days = p.days;
          if (p.time === null) delete hab.time;
          else if (p.time) hab.time = p.time;
          setAppStoreVal('habs', habits);
          refreshHabitsUI();
          try { if (p.time !== undefined && window.m2028SyncReminders) window.m2028SyncReminders(); } catch { /* noop */ }
          return { ok: true, message: `Updated habit "${hab.label}".` };
        }
        case 'mark_all_habits_today': {
          const today = safeTodayKey();
          const hd = { ...getAppStoreGo('hd', {}) };
          const dayMap = { ...(hd[today] || {}) };
          const list = typeof getTHabs === 'function'
            ? getTHabs()
            : (typeof getHabs === 'function' ? getHabs() : getAppStoreGo('habs', []));
          list.forEach((h) => { if (h && h.id) dayMap[h.id] = true; });
          hd[today] = dayMap;
          setAppStoreVal('hd', hd);
          refreshHabitsUI();
          return { ok: true, message: 'Marked all scheduled habits done today.' };
        }
        case 'delete_habit': {
          const habits = typeof getHabs === 'function' ? [...getHabs()] : [...getAppStoreGo('habs', [])];
          const hab = matchByQuery(habits, { id: p.id, query: p.label }, 'label');
          if (!hab) return { ok: false, message: `Habit "${p.label || p.id}" not found.` };
          setAppStoreVal('habs', habits.filter((x) => x.id !== hab.id));
          refreshHabitsUI();
          return { ok: true, message: `Deleted habit "${hab.label}".` };
        }
        case 'reset_today_habits': {
          if (typeof resetToday === 'function') resetToday();
          return { ok: true, message: "Reset today's habits." };
        }

        case 'add_task': {
          const list = typeof getTasks === 'function' ? [...getTasks()] : [...getAppStoreGo('tasks', [])];
          const dateVal = resolveActionDate(p.date);
          const item = {
            id: String(Date.now()) + Math.floor(Math.random() * 100),
            text: p.text,
            date: dateVal,
            time: dateVal && p.time ? p.time : null,
            done: false,
            created: new Date().toISOString(),
          };
          list.unshift(item);
          if (typeof saveTasks === 'function') saveTasks(list);
          else setAppStoreVal('tasks', list);
          try { if (typeof renderTasks === 'function') renderTasks(); } catch { /* noop */ }
          return { ok: true, message: `Added task "${item.text}"${item.date ? ' (' + item.date + ')' : ''}.` };
        }
        case 'toggle_task': {
          const list = typeof getTasks === 'function' ? [...getTasks()] : [...getAppStoreGo('tasks', [])];
          const ordered = p.done === false
            ? list.slice().sort((a, b) => Number(Boolean(b.done)) - Number(Boolean(a.done)))
            : list.slice().sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)));
          const task = matchByQuery(ordered, { id: p.id, query: p.text }, 'text');
          if (!task) return { ok: false, message: `Task "${p.text || p.id}" not found.` };
          const desired = p.done === undefined ? !task.done : Boolean(p.done);
          if (Boolean(task.done) !== desired) {
            if (typeof togTask === 'function') togTask(task.id);
            else {
              task.done = desired;
              setAppStoreVal('tasks', list);
              try { if (typeof renderTasks === 'function') renderTasks(); } catch { /* noop */ }
            }
          }
          return { ok: true, message: `${desired ? 'Completed' : 'Reopened'} task "${task.text}".` };
        }
        case 'edit_task': {
          const list = typeof getTasks === 'function' ? [...getTasks()] : [...getAppStoreGo('tasks', [])];
          const task = matchByQuery(list, { id: p.id, query: p.text }, 'text');
          if (!task) return { ok: false, message: `Task "${p.text || p.id}" not found.` };
          if (p.newText) task.text = p.newText;
          if (p.date === null) {
            task.date = null;
            task.time = null;
          } else if (p.date !== undefined) {
            task.date = resolveActionDate(p.date);
          }
          if (p.time === null) task.time = null;
          else if (p.time !== undefined) task.time = task.date ? p.time : null;
          if (p.done !== undefined) task.done = Boolean(p.done);
          if (typeof saveTasks === 'function') saveTasks(list);
          else setAppStoreVal('tasks', list);
          try { if (typeof renderTasks === 'function') renderTasks(); } catch { /* noop */ }
          return { ok: true, message: `Updated task "${task.text}".` };
        }
        case 'delete_task': {
          const list = typeof getTasks === 'function' ? getTasks() : getAppStoreGo('tasks', []);
          const task = matchByQuery(list, { id: p.id, query: p.text }, 'text');
          if (!task) return { ok: false, message: `Task "${p.text || p.id}" not found.` };
          if (typeof deleteTaskInline === 'function') deleteTaskInline(task.id);
          else setAppStoreVal('tasks', list.filter((x) => x.id !== task.id));
          return { ok: true, message: `Deleted task "${task.text}".` };
        }
        case 'clear_done_tasks': {
          if (typeof clearDone === 'function') clearDone();
          return { ok: true, message: 'Cleared completed tasks.' };
        }

        case 'create_list': {
          const cw = [...getAppStoreGo('customWidgets', [])];
          const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          const mkItem = (it) => {
            if (typeof newChecklistItem === 'function') {
              const obj = newChecklistItem(it.text, it.indent || 0);
              obj.done = Boolean(it.done);
              return obj;
            }
            return {
              id: 'ci' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
              text: it.text,
              done: Boolean(it.done),
              indent: it.indent || 0,
            };
          };
          cw.push({
            id,
            type: 'checklist',
            title: p.title,
            items: Array.isArray(p.items) ? p.items.map(mkItem) : [],
            enabled: true,
          });
          setAppStoreVal('customWidgets', cw);
          registerCustomWidgetOnDash(id);
          return { ok: true, message: `Created checklist "${p.title}".` };
        }
        case 'add_list_item': {
          const { cw, widget } = findChecklistAndItem(p);
          if (!widget) return { ok: false, message: `Checklist "${p.listTitle || p.listId || 'target'}" not found.` };
          widget.items = Array.isArray(widget.items) ? widget.items : [];
          widget.enabled = true;
          const item = typeof newChecklistItem === 'function'
            ? newChecklistItem(p.text, p.indent || 0)
            : { id: 'ci' + Date.now().toString(36), text: p.text, done: false, indent: p.indent || 0 };
          widget.items.push(item);
          if (typeof saveAndRerenderChecklist === 'function') saveAndRerenderChecklist(cw, widget.id);
          else {
            setAppStoreVal('customWidgets', cw);
            try { if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          }
          return { ok: true, message: `Added "${p.text}" to "${widget.title}".` };
        }
        case 'toggle_list_item': {
          const { cw, widget, item } = findChecklistAndItem(p);
          if (!widget || !item) return { ok: false, message: `Checklist item "${p.itemText || p.itemId}" not found.` };
          const desired = p.done === undefined ? !item.done : Boolean(p.done);
          if (Boolean(item.done) !== desired) {
            if (typeof toggleChecklistItem === 'function') {
              toggleChecklistItem(widget.id, item.id);
            } else {
              item.done = desired;
              setAppStoreVal('customWidgets', cw);
              try { if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
            }
          }
          return { ok: true, message: `${desired ? 'Checked' : 'Unchecked'} "${item.text}".` };
        }
        case 'edit_list_item': {
          const { cw, widget, item } = findChecklistAndItem(p);
          if (!widget || !item) return { ok: false, message: `Checklist item "${p.itemText || p.itemId}" not found.` };
          item.text = p.newText;
          if (typeof saveAndRerenderChecklist === 'function') saveAndRerenderChecklist(cw, widget.id);
          else setAppStoreVal('customWidgets', cw);
          return { ok: true, message: `Updated checklist item to "${item.text}".` };
        }
        case 'delete_list_item': {
          const { cw, widget, item } = findChecklistAndItem(p);
          if (!widget || !item) return { ok: false, message: `Checklist item "${p.itemText || p.itemId}" not found.` };
          widget.items = widget.items.filter((x) => x.id !== item.id);
          if (typeof saveAndRerenderChecklist === 'function') saveAndRerenderChecklist(cw, widget.id);
          else setAppStoreVal('customWidgets', cw);
          return { ok: true, message: `Removed "${item.text}" from "${widget.title}".` };
        }
        case 'delete_list': {
          const { cw, widget } = findChecklistAndItem(p);
          if (!widget) return { ok: false, message: `Checklist "${p.listTitle || p.listId}" not found.` };
          setAppStoreVal('customWidgets', cw.filter((w) => w.id !== widget.id));
          try {
            if (typeof applyDashCfg === 'function') applyDashCfg();
            if (typeof renderDash === 'function') renderDash();
          } catch { /* noop */ }
          return { ok: true, message: `Deleted checklist "${widget.title}".` };
        }
        case 'create_countdown': {
          const cw = [...getAppStoreGo('customWidgets', [])];
          const dateVal = resolveActionDate(p.date);
          if (!dateVal) return { ok: false, message: 'Invalid countdown date.' };
          const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          const widget = { id, type: 'countdown', title: p.title, date: dateVal, enabled: true };
          if (p.tab && p.tab !== 'dash') widget.tab = p.tab;
          cw.push(widget);
          setAppStoreVal('customWidgets', cw);
          registerCustomWidgetOnDash(id);
          return { ok: true, message: `Added countdown "${p.title}" (${dateVal}).` };
        }
        case 'update_countdown': {
          const cw = [...getAppStoreGo('customWidgets', [])];
          const countdowns = cw.filter((w) => w && w.type === 'countdown');
          const hit = (p.id || p.title)
            ? matchByQuery(countdowns, { id: p.id, query: p.title }, 'title')
            : (countdowns.length === 1 ? countdowns[0] : null);
          if (!hit) return { ok: false, message: `Countdown "${p.title || p.id || ''}" not found.` };
          if (p.newTitle) hit.title = p.newTitle;
          if (p.date) {
            const dateVal = resolveActionDate(p.date);
            if (!dateVal) return { ok: false, message: 'Invalid countdown date.' };
            hit.date = dateVal;
          }
          hit.enabled = true;
          setAppStoreVal('customWidgets', cw);
          try { if (typeof applyDashCfg === 'function') applyDashCfg(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Updated countdown "${hit.title}" (${hit.date}).` };
        }
        case 'delete_countdown': {
          const cw = [...getAppStoreGo('customWidgets', [])];
          const countdowns = cw.filter((w) => w && w.type === 'countdown');
          const hit = (p.id || p.title)
            ? matchByQuery(countdowns, { id: p.id, query: p.title }, 'title')
            : (countdowns.length === 1 ? countdowns[0] : null);
          if (!hit) return { ok: false, message: `Countdown "${p.title || p.id || ''}" not found.` };
          setAppStoreVal('customWidgets', cw.filter((w) => w && w.id !== hit.id));
          try { if (typeof applyDashCfg === 'function') applyDashCfg(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Deleted countdown "${hit.title}".` };
        }
        case 'save_dashboard_note': {
          const cw = [...getAppStoreGo('customWidgets', [])];
          const noteWidgets = cw.filter((w) => w && w.type === 'note');
          const existing = (p.id || p.title) ? matchByQuery(noteWidgets, { id: p.id, query: p.title }, 'title') : null;
          if (existing) {
            if (p.newTitle) existing.title = p.newTitle;
            if (p.note !== undefined) {
              existing.note = p.append && existing.note ? (existing.note + '\n' + p.note) : p.note;
            }
            existing.enabled = true;
            setAppStoreVal('customWidgets', cw);
            try { if (typeof applyDashCfg === 'function') applyDashCfg(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
            return { ok: true, message: `Updated dashboard note "${existing.title}".` };
          }
          const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          const widget = { id, type: 'note', title: p.title || 'Quick Note', note: p.note || '', enabled: true };
          if (p.tab && p.tab !== 'dash') widget.tab = p.tab;
          cw.push(widget);
          setAppStoreVal('customWidgets', cw);
          registerCustomWidgetOnDash(id);
          return { ok: true, message: `Created dashboard note "${widget.title}".` };
        }
        case 'create_links_widget': {
          const cw = [...getAppStoreGo('customWidgets', [])];
          const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          const links = (p.links || []).map((l) => ({
            id: 'lk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            label: l.label,
            ...(l.url ? { url: l.url } : { tab: l.tab }),
            ...(l.freq ? { freq: l.freq } : {}),
          }));
          const widget = { id, type: 'links', title: p.title, links, enabled: true };
          if (p.tab && p.tab !== 'dash') widget.tab = p.tab;
          cw.push(widget);
          setAppStoreVal('customWidgets', cw);
          registerCustomWidgetOnDash(id);
          return { ok: true, message: `Created links card "${p.title}" (${links.length} buttons).` };
        }
        case 'delete_dashboard_widget': {
          const cw = [...getAppStoreGo('customWidgets', [])];
          const hit = matchByQuery(cw, { id: p.id, query: p.title }, 'title');
          if (!hit) return { ok: false, message: `Dashboard widget "${p.title || p.id || ''}" not found.` };
          setAppStoreVal('customWidgets', cw.filter((w) => w && w.id !== hit.id));
          try { if (typeof applyDashCfg === 'function') applyDashCfg(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Removed widget "${hit.title}".` };
        }
        case 'set_today_plan': {
          const today = safeTodayKey();
          if (p.plan !== undefined) {
            const plans = { ...getAppStoreGo('plans', {}) };
            const cur = String(plans[today] || '').trim();
            plans[today] = p.appendPlan && cur ? (cur + '\n' + p.plan) : p.plan;
            setAppStoreVal('plans', plans);
          }
          if (p.highlight !== undefined) {
            const hl = { ...getAppStoreGo('hl', {}) };
            hl[today] = p.highlight;
            setAppStoreVal('hl', hl);
          }
          try { if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: "Updated today's plan." };
        }
        case 'toggle_dashboard_widget': {
          const cfg = typeof getDashCfg === 'function' ? { ...getDashCfg() } : { ...getAppStoreGo('dashCfg', {}) };
          const id = String(p.widgetId);
          const defaultOn = id !== 'meds' && id !== 'goal';
          const current = defaultOn ? cfg[id] !== false : cfg[id] === true;
          const next = p.visible === undefined ? !current : Boolean(p.visible);
          cfg[id] = next;
          if (id.startsWith('cw:')) {
            const cwId = id.slice(3);
            const cw = [...getAppStoreGo('customWidgets', [])];
            const found = cw.find((w) => w && w.id === cwId);
            if (found) {
              found.enabled = next;
              setAppStoreVal('customWidgets', cw);
            }
          }
          setAppStoreVal('dashCfg', cfg);
          try {
            if (typeof applyDashCfg === 'function') applyDashCfg();
            if (typeof renderDash === 'function') renderDash();
          } catch { /* noop */ }
          return { ok: true, message: `${next ? 'Shown' : 'Hidden'} widget "${id}".` };
        }

        case 'create_note': {
          if (!window.M2028Notes || typeof window.M2028Notes.createNote !== 'function') {
            return { ok: false, message: 'Notes module unavailable.' };
          }
          const created = await window.M2028Notes.createNote(p);
          return { ok: true, message: `Created note "${created.title || 'Untitled'}".` };
        }
        case 'update_note': {
          if (!window.M2028Notes || typeof window.M2028Notes.updateNote !== 'function') {
            return { ok: false, message: 'Notes module unavailable.' };
          }
          const updated = await window.M2028Notes.updateNote(p);
          if (!updated) return { ok: false, message: 'Note not found.' };
          return { ok: true, message: `Updated note "${updated.title || 'Untitled'}".` };
        }
        case 'delete_note': {
          if (!window.M2028Notes || typeof window.M2028Notes.deleteNote !== 'function') {
            return { ok: false, message: 'Notes module unavailable.' };
          }
          const trashed = await window.M2028Notes.deleteNote(p);
          if (!trashed) return { ok: false, message: 'Note not found.' };
          return { ok: true, message: `Moved note "${trashed.title || 'Untitled'}" to trash.` };
        }

        case 'take_medicine': {
          if (!window.M2028Meds) return { ok: false, message: 'Medicines module unavailable.' };
          const res = window.M2028Meds.take({
            ...p,
            date: p.date ? (resolveActionDate(p.date) || undefined) : undefined,
          });
          if (!res) return { ok: false, message: `Medicine dose "${p.name || 'today'}" not found.` };
          return { ok: true, message: `${res.taken ? 'Marked' : 'Unmarked'} "${res.name}" (${res.time}).` };
        }
        case 'add_medicine': {
          if (!window.M2028Meds) return { ok: false, message: 'Medicines module unavailable.' };
          const added = window.M2028Meds.add({
            ...p,
            until: p.until ? (resolveActionDate(p.until) || undefined) : undefined,
          });
          if (!added) return { ok: false, message: 'Could not add medicine.' };
          return { ok: true, message: `Added medicine "${added.name}".` };
        }
        case 'restock_medicine': {
          if (!window.M2028Meds) return { ok: false, message: 'Medicines module unavailable.' };
          const med = window.M2028Meds.restock(p);
          if (!med) return { ok: false, message: `Medicine "${p.name}" not found.` };
          return { ok: true, message: `Restocked "${med.name}" (stock ${med.stock}).` };
        }
        case 'delete_medicine': {
          if (!window.M2028Meds) return { ok: false, message: 'Medicines module unavailable.' };
          const removed = window.M2028Meds.remove(p);
          if (!removed) return { ok: false, message: `Medicine "${p.name}" not found.` };
          return { ok: true, message: `Removed medicine "${removed.name}".` };
        }
        case 'edit_medicine': {
          if (!window.M2028Meds || typeof window.M2028Meds.edit !== 'function') {
            return { ok: false, message: 'Medicines module unavailable.' };
          }
          const updated = window.M2028Meds.edit({
            ...p,
            until: p.until ? (resolveActionDate(p.until) || undefined) : undefined,
          });
          if (!updated) return { ok: false, message: `Medicine "${p.name || p.id}" not found.` };
          return { ok: true, message: `Updated medicine "${updated.name}".` };
        }

        case 'set_course_status': {
          const courses = typeof getAiCourses === 'function' ? [...getAiCourses()] : [...getAppStoreGo('aic', [])];
          const course = matchByQuery(courses, { id: p.id, query: p.title }, 't');
          if (!course) return { ok: false, message: `Course "${p.title || p.id}" not found.` };
          if (p.progress !== undefined) {
            course.pr = p.progress;
            if (typeof saveAiCourses === 'function') saveAiCourses(courses);
            else setAppStoreVal('aic', courses);
          }
          if (typeof setAi === 'function') {
            setAi(course.id, p.status);
          } else {
            const st = getAppStoreGo('as', {});
            st[course.id] = p.status;
            setAppStoreVal('as', st);
          }
          return { ok: true, message: `Set "${course.t}" to ${p.status}${p.progress !== undefined ? ` (${p.progress}%)` : ''}.` };
        }
        case 'add_course': {
          const courses = typeof getAiCourses === 'function' ? [...getAiCourses()] : [...getAppStoreGo('aic', [])];
          const existing = matchByQuery(courses, { query: p.title }, 't');
          if (existing && existing.t.toLowerCase() === String(p.title).toLowerCase()) {
            return { ok: true, message: `Course "${existing.t}" already exists.` };
          }
          const num = String(courses.length + 1).padStart(2, '0');
          const course = {
            id: 'c' + Date.now(),
            n: num,
            t: p.title,
            w: p.when || '',
            c: p.duration || '',
            link: p.link || '',
            pr: p.progress || 0,
            nt: p.notes || '',
            st: p.status || 'pending',
          };
          courses.push(course);
          if (typeof saveAiCourses === 'function') saveAiCourses(courses);
          else setAppStoreVal('aic', courses);
          if (course.st !== 'pending') {
            const st = getAppStoreGo('as', {});
            st[course.id] = course.st;
            setAppStoreVal('as', st);
          }
          try { if (typeof renderAi === 'function') renderAi(); } catch { /* noop */ }
          return { ok: true, message: `Added course "${course.t}".` };
        }
        case 'edit_course': {
          const courses = typeof getAiCourses === 'function' ? [...getAiCourses()] : [...getAppStoreGo('aic', [])];
          const course = matchByQuery(courses, { id: p.id, query: p.title }, 't');
          if (!course) return { ok: false, message: `Course "${p.title || p.id}" not found.` };
          if (p.newTitle) course.t = p.newTitle;
          if (p.when !== undefined) course.w = p.when;
          if (p.duration !== undefined) course.c = p.duration;
          if (p.link !== undefined) course.link = p.link;
          if (p.notes !== undefined) course.nt = p.notes;
          if (p.progress !== undefined) course.pr = p.progress;
          if (typeof saveAiCourses === 'function') saveAiCourses(courses);
          else setAppStoreVal('aic', courses);
          if (p.status) {
            if (typeof setAi === 'function') setAi(course.id, p.status);
            else { const st = getAppStoreGo('as', {}); st[course.id] = p.status; setAppStoreVal('as', st); }
          } else {
            try { if (typeof renderAi === 'function') renderAi(); } catch { /* noop */ }
          }
          return { ok: true, message: `Updated course "${course.t}".` };
        }
        case 'delete_course': {
          const courses = typeof getAiCourses === 'function' ? [...getAiCourses()] : [...getAppStoreGo('aic', [])];
          const course = matchByQuery(courses, { id: p.id, query: p.title }, 't');
          if (!course) return { ok: false, message: `Course "${p.title || p.id}" not found.` };
          const next = courses.filter((x) => x.id !== course.id);
          if (typeof saveAiCourses === 'function') saveAiCourses(next);
          else setAppStoreVal('aic', next);
          try { if (typeof renderAi === 'function') renderAi(); } catch { /* noop */ }
          return { ok: true, message: `Deleted course "${course.t}".` };
        }

        case 'toggle_book_chapter': {
          const builtIn = (typeof BOOKS !== 'undefined' && BOOKS) ? Object.values(BOOKS).flat() : [];
          const custom = getAppStoreGo('customBooks', []);
          const allBooks = builtIn.concat(Array.isArray(custom) ? custom : []);
          const book = matchByQuery(allBooks, { id: p.bookId, query: p.bookTitle }, 't');
          if (!book) return { ok: false, message: `Book "${p.bookTitle || p.bookId}" not found.` };

          const us = getAppStoreGo('us', {});
          const stRaw = us[book.id] || 'p';
          const revInfo = typeof getRevState === 'function' ? getRevState(stRaw) : { rev: 0, reading: false, done: false };
          if (p.nextRevision) {
            const nextRev = (revInfo.rev || 1) + 1;
            if (typeof setBook === 'function') setBook(book.id, 'r' + nextRev);
            else {
              us[book.id] = 'r' + nextRev;
              setAppStoreVal('us', us);
              try { if (typeof renderUpsc === 'function') renderUpsc(); if (typeof renderCustomBooks === 'function') renderCustomBooks(); } catch { /* noop */ }
            }
            return { ok: true, message: `Started revision ${nextRev} of "${book.t || book.title}".` };
          }
          if (p.chapter === undefined || p.chapter === null || p.chapter === '') {
            let targetSt = 'r';
            if (p.status === 'pending' || p.done === false) targetSt = 'p';
            else if (p.status === 'done' || p.done === true) targetSt = revInfo.rev > 1 ? ('done' + revInfo.rev) : 'done';
            else if (p.status === 'reading') targetSt = revInfo.rev > 1 ? ('r' + revInfo.rev) : 'r';
            else targetSt = revInfo.done ? 'done' : (revInfo.reading ? 'done' : 'r');
            if (typeof setBook === 'function') {
              setBook(book.id, targetSt);
            } else {
              us[book.id] = targetSt;
              setAppStoreVal('us', us);
              try { if (typeof renderUpsc === 'function') renderUpsc(); if (typeof renderCustomBooks === 'function') renderCustomBooks(); } catch { /* noop */ }
            }
            return { ok: true, message: `Updated book "${book.t || book.title}" (${targetSt}).` };
          }

          const chapters = Array.isArray(book.chs) ? book.chs : [];
          if (!chapters.length) return { ok: false, message: 'That book has no chapter list.' };
          let idx = -1;
          if (typeof p.chapter === 'number') {
            idx = p.chapter - 1;
          } else {
            const q = String(p.chapter).trim().toLowerCase();
            const numMatch = q.match(/\d+/);
            idx = chapters.findIndex((c) => String(c).toLowerCase().includes(q));
            if (idx < 0 && numMatch) idx = Number(numMatch[0]) - 1;
          }
          if (idx < 0 || idx >= chapters.length) return { ok: false, message: `Chapter "${p.chapter}" not found in "${book.t || book.title}".` };
          const r = revInfo.rev > 0 ? revInfo.rev : 1;
          const chKey = book.id + '_r' + r;
          const chMap = getAppStoreGo('ch_' + chKey, {});
          const current = Boolean(chMap[idx]);
          const desired = p.done === undefined ? !current : Boolean(p.done);
          if (current !== desired) {
            if (typeof togCh === 'function') {
              togCh(book.id, chKey, idx, chapters.length);
            } else {
              chMap[idx] = desired;
              setAppStoreVal('ch_' + chKey, chMap);
              try { if (typeof renderUpsc === 'function') renderUpsc(); if (typeof renderCustomBooks === 'function') renderCustomBooks(); } catch { /* noop */ }
            }
          }
          return { ok: true, message: `${desired ? 'Checked' : 'Unchecked'} "${chapters[idx]}".` };
        }
        case 'add_book': {
          const custom = [...getAppStoreGo('customBooks', [])];
          const book = {
            id: 'cb' + Date.now(),
            title: p.title,
            author: p.author || '',
            subject: p.subject || 'My Books',
            notes: p.notes || '',
            chs: Array.isArray(p.chapters) ? p.chapters : [],
          };
          custom.push(book);
          setAppStoreVal('customBooks', custom);
          try { if (typeof renderCustomBooks === 'function') renderCustomBooks(); } catch { /* noop */ }
          return { ok: true, message: `Added book "${book.title}".` };
        }
        case 'delete_book': {
          const custom = [...getAppStoreGo('customBooks', [])];
          const hitCustom = matchByQuery(custom, { id: p.bookId, query: p.bookTitle }, 'title');
          if (hitCustom) {
            setAppStoreVal('customBooks', custom.filter((b) => b.id !== hitCustom.id));
            const us = getAppStoreGo('us', {});
            delete us[hitCustom.id];
            setAppStoreVal('us', us);
            try { if (typeof renderCustomBooks === 'function') renderCustomBooks(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
            return { ok: true, message: `Deleted book "${hitCustom.title}".` };
          }
          const builtIn = (typeof BOOKS !== 'undefined' && BOOKS) ? Object.values(BOOKS).flat() : [];
          const hitBuilt = matchByQuery(builtIn, { id: p.bookId, query: p.bookTitle }, 't');
          if (!hitBuilt) return { ok: false, message: `Book "${p.bookTitle || p.bookId}" not found.` };
          const hidden = new Set(getAppStoreGo('upscHidden', []));
          hidden.add(hitBuilt.id);
          setAppStoreVal('upscHidden', [...hidden]);
          try { if (typeof renderUpsc === 'function') renderUpsc(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Hidden book "${hitBuilt.t}".` };
        }
        case 'edit_upsc_title': {
          setAppStoreVal('upscTitle', p.title);
          try {
            const el = document.getElementById('upscPageTitle');
            if (el) el.textContent = p.title;
          } catch { /* noop */ }
          return { ok: true, message: `Updated books page title to "${p.title}".` };
        }

        case 'update_project': {
          const list = typeof getMyProj === 'function' ? [...getMyProj()] : [...getAppStoreGo('myProj', [])];
          let proj = matchByQuery(list, { query: p.name }, 'name');
          if (!proj) {
            if (!p.createIfMissing) return { ok: false, message: `Project "${p.name}" not found.` };
            proj = {
              id: 'p' + Date.now(),
              name: p.name,
              desc: p.desc || '',
              tech: p.tech || '',
              start: safeTodayKey(),
              target: resolveActionDate(p.target) || '',
              status: p.status || 'Planned',
              diff: p.diff || 'Medium',
              log: [],
            };
            list.push(proj);
          } else {
            if (p.status) proj.status = p.status;
            if (p.desc) proj.desc = p.desc;
            if (p.tech) proj.tech = p.tech;
            if (p.target) proj.target = resolveActionDate(p.target) || proj.target;
            if (p.diff) proj.diff = p.diff;
          }
          if (p.log) {
            if (!Array.isArray(proj.log)) proj.log = Array.isArray(proj.logs) ? proj.logs : [];
            delete proj.logs;
            proj.log.push({ id: 'l' + Date.now(), date: safeTodayKey(), text: p.log });
          }
          if (typeof saveMyProj === 'function') saveMyProj(list);
          else setAppStoreVal('myProj', list);
          try { if (typeof renderMyProj === 'function') renderMyProj(); } catch { /* noop */ }
          try { if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Updated project "${proj.name}".` };
        }
        case 'delete_project': {
          const list = typeof getMyProj === 'function' ? [...getMyProj()] : [...getAppStoreGo('myProj', [])];
          const proj = matchByQuery(list, { id: p.id, query: p.name }, 'name');
          if (!proj) return { ok: false, message: `Project "${p.name || p.id}" not found.` };
          const next = list.filter((x) => x.id !== proj.id);
          if (typeof saveMyProj === 'function') saveMyProj(next);
          else setAppStoreVal('myProj', next);
          try { if (typeof renderMyProj === 'function') renderMyProj(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Deleted project "${proj.name}".` };
        }

        case 'add_roadmap_phase': {
          const phases = typeof getPhases === 'function' ? [...getPhases()] : [...getAppStoreGo('phases', [])];
          phases.push({
            t: p.title,
            d: p.dates || '',
            c: p.color || 'var(--ai)',
            items: Array.isArray(p.items) ? p.items : [],
          });
          if (typeof savePhases === 'function') savePhases(phases);
          else setAppStoreVal('phases', phases);
          try { if (typeof renderRoad === 'function') renderRoad(); } catch { /* noop */ }
          return { ok: true, message: `Added roadmap phase "${p.title}".` };
        }
        case 'update_roadmap_phase': {
          const phases = typeof getPhases === 'function' ? [...getPhases()] : [...getAppStoreGo('phases', [])];
          const phase = matchByQuery(phases, { query: p.title }, 't');
          if (!phase) return { ok: false, message: `Roadmap phase "${p.title}" not found.` };
          if (p.newTitle) phase.t = p.newTitle;
          if (p.dates !== undefined) phase.d = p.dates;
          if (p.color) phase.c = p.color;
          if (Array.isArray(p.items)) phase.items = p.items;
          else if (Array.isArray(p.addItems)) {
            phase.items = Array.isArray(phase.items) ? phase.items.concat(p.addItems) : [...p.addItems];
          }
          if (typeof savePhases === 'function') savePhases(phases);
          else setAppStoreVal('phases', phases);
          try { if (typeof renderRoad === 'function') renderRoad(); } catch { /* noop */ }
          return { ok: true, message: `Updated roadmap phase "${phase.t}".` };
        }
        case 'delete_roadmap_phase': {
          const phases = typeof getPhases === 'function' ? [...getPhases()] : [...getAppStoreGo('phases', [])];
          const phase = matchByQuery(phases, { query: p.title }, 't');
          if (!phase) return { ok: false, message: `Roadmap phase "${p.title}" not found.` };
          const next = phases.filter((x) => x !== phase);
          if (typeof savePhases === 'function') savePhases(next);
          else setAppStoreVal('phases', next);
          try { if (typeof renderRoad === 'function') renderRoad(); } catch { /* noop */ }
          return { ok: true, message: `Deleted roadmap phase "${phase.t}".` };
        }

        case 'add_schedule_row': {
          const baseDef = typeof DEF_S !== 'undefined' ? DEF_S : {};
          const scheds = { ...getAppStoreGo('scheds', baseDef) };
          if (!Array.isArray(scheds[p.day])) {
            scheds[p.day] = JSON.parse(JSON.stringify(baseDef[p.day] || []));
          } else {
            scheds[p.day] = [...scheds[p.day]];
          }
          scheds[p.day].push({ t: p.time, s: p.subject, tag: p.tag || '' });
          setAppStoreVal('scheds', scheds);
          try { if (typeof showSched === 'function') showSched(p.day); } catch { /* noop */ }
          return { ok: true, message: `Added ${p.time} (${p.subject}) to ${p.day.toUpperCase()} timetable.` };
        }
        case 'edit_schedule_row': {
          const baseDef = typeof DEF_S !== 'undefined' ? DEF_S : {};
          const scheds = { ...getAppStoreGo('scheds', baseDef) };
          scheds[p.day] = Array.isArray(scheds[p.day])
            ? scheds[p.day].map((r) => ({ ...r }))
            : JSON.parse(JSON.stringify(baseDef[p.day] || []));
          const rows = scheds[p.day];
          const hit = p.matchSubject
            ? matchByQuery(rows, { query: p.matchSubject }, 's')
            : (p.matchTime ? rows.find((r) => String(r.t || '').toLowerCase().includes(String(p.matchTime).toLowerCase())) : null);
          if (!hit) return { ok: false, message: `Timetable slot not found in ${p.day.toUpperCase()}.` };
          if (p.time) hit.t = p.time;
          if (p.subject) hit.s = p.subject;
          if (p.tag !== undefined) hit.tag = p.tag;
          setAppStoreVal('scheds', scheds);
          try { if (typeof showSched === 'function') showSched(p.day); } catch { /* noop */ }
          return { ok: true, message: `Updated ${p.day.toUpperCase()} timetable (${hit.t}: ${hit.s}).` };
        }
        case 'delete_schedule_row': {
          const baseDef = typeof DEF_S !== 'undefined' ? DEF_S : {};
          const scheds = { ...getAppStoreGo('scheds', baseDef) };
          scheds[p.day] = Array.isArray(scheds[p.day])
            ? [...scheds[p.day]]
            : JSON.parse(JSON.stringify(baseDef[p.day] || []));
          const rows = scheds[p.day];
          const hit = p.subject
            ? matchByQuery(rows, { query: p.subject }, 's')
            : (p.time ? rows.find((r) => String(r.t || '').toLowerCase().includes(String(p.time).toLowerCase())) : null);
          if (!hit) return { ok: false, message: `Timetable slot not found in ${p.day.toUpperCase()}.` };
          scheds[p.day] = rows.filter((r) => r !== hit);
          setAppStoreVal('scheds', scheds);
          try { if (typeof showSched === 'function') showSched(p.day); } catch { /* noop */ }
          return { ok: true, message: `Removed ${hit.t} (${hit.s}) from ${p.day.toUpperCase()} timetable.` };
        }

        case 'log_body_fat': {
          const bfLog = [...getAppStoreGo('bfLog', [])];
          bfLog.push({ date: resolveActionDate(p.date) || safeTodayKey(), val: String(p.value) });
          setAppStoreVal('bfLog', bfLog);
          try { if (typeof renderBody === 'function') renderBody(); } catch { /* noop */ }
          try { if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Logged body fat ${p.value}%.` };
        }
        case 'log_body_measurement': {
          const ml = [...getAppStoreGo('ml', [])];
          ml.push({
            date: resolveActionDate(p.date) || safeTodayKey(),
            w: p.waist !== undefined ? String(p.waist) : '',
            n: p.neck !== undefined ? String(p.neck) : '',
            wt: p.weight !== undefined ? String(p.weight) : '',
          });
          setAppStoreVal('ml', ml);
          try { if (typeof renderBody === 'function') renderBody(); } catch { /* noop */ }
          try { if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: 'Logged body measurement.' };
        }
        case 'manage_body_milestone': {
          const baseMiles = typeof DEF_MILES !== 'undefined' ? DEF_MILES : [];
          const miles = [...getAppStoreGo('miles', baseMiles)].map((m) => ({ ...m }));
          if (p.action === 'delete') {
            const idx = miles.findIndex((m) => Number(m.v) === Number(p.value)
              || (p.label && String(m.l || '').toLowerCase().includes(String(p.label).toLowerCase())));
            if (idx < 0) return { ok: false, message: 'Body milestone not found.' };
            const rem = miles.splice(idx, 1)[0];
            setAppStoreVal('miles', miles);
            try { if (typeof renderBody === 'function') renderBody(); } catch { /* noop */ }
            return { ok: true, message: `Deleted body milestone "${rem.v}% (${rem.l})".` };
          }
          const existing = p.action === 'update'
            ? miles.find((m) => Number(m.v) === Number(p.value)
              || (p.label && String(m.l || '').toLowerCase().includes(String(p.label).toLowerCase())))
            : null;
          if (existing) {
            if (p.value !== undefined) existing.v = p.value;
            if (p.when !== undefined) existing.w = p.when;
            if (p.label !== undefined) existing.l = p.label;
          } else {
            miles.push({ v: p.value, w: p.when || '', l: p.label || '' });
          }
          miles.sort((a, b) => Number(b.v) - Number(a.v));
          setAppStoreVal('miles', miles);
          try { if (typeof renderBody === 'function') renderBody(); } catch { /* noop */ }
          return { ok: true, message: `Saved body milestone ${p.value}%${p.label ? ' — ' + p.label : ''}.` };
        }
        case 'delete_body_log': {
          const dateVal = p.date ? resolveActionDate(p.date) : null;
          if (p.kind === 'measurement') {
            const ml = [...getAppStoreGo('ml', [])];
            const idx = dateVal ? ml.map((x) => x.date).lastIndexOf(dateVal) : (ml.length - 1);
            if (idx < 0) return { ok: false, message: 'No matching measurement entry found.' };
            const rem = ml.splice(idx, 1)[0];
            setAppStoreVal('ml', ml);
            try { if (typeof renderBody === 'function') renderBody(); } catch { /* noop */ }
            return { ok: true, message: `Deleted measurement log (${rem.date}).` };
          }
          const bf = [...getAppStoreGo('bfLog', [])];
          const idx = dateVal ? bf.map((x) => x.date).lastIndexOf(dateVal) : (bf.length - 1);
          if (idx < 0) return { ok: false, message: 'No matching body fat entry found.' };
          const rem = bf.splice(idx, 1)[0];
          setAppStoreVal('bfLog', bf);
          try { if (typeof renderBody === 'function') renderBody(); if (typeof renderDash === 'function') renderDash(); } catch { /* noop */ }
          return { ok: true, message: `Deleted body fat log (${rem.val}% on ${rem.date}).` };
        }
        case 'log_period_day': {
          if (!window.M2028Period) return { ok: false, message: 'Period tracker unavailable.' };
          window.M2028Period.log({
            ...p,
            date: p.date ? (resolveActionDate(p.date) || undefined) : undefined,
          });
          return { ok: true, message: 'Updated period tracker.' };
        }

        case 'add_blocked_site': {
          if (!window.M2028Block) return { ok: false, message: 'Block Sites module unavailable.' };
          const res = window.M2028Block.addBlock(p.domain);
          if (!res || !res.ok) {
            const msg = res && res.reason === 'no_extension'
              ? 'Install the M2028 browser extension on this device to update Block Sites.'
              : ((res && res.reason) || 'Could not block site.');
            return { ok: false, message: msg };
          }
          return { ok: true, message: `Added ${res.target} to Block Sites.` };
        }
        case 'set_site_limit': {
          if (!window.M2028Block) return { ok: false, message: 'Block Sites module unavailable.' };
          const res = window.M2028Block.addLimit(p.domain, p.minutes);
          if (!res || !res.ok) {
            const msg = res && res.reason === 'no_extension'
              ? 'Install the M2028 browser extension on this device to set site limits.'
              : res && res.reason === 'locked_raise'
                ? 'Commitment lock is active; wait for cooldown before raising that limit.'
                : ((res && res.reason) || 'Could not set site limit.');
            return { ok: false, message: msg };
          }
          return { ok: true, message: `Set ${res.target} limit to ${res.minutes}m/day.` };
        }
        case 'set_theme': {
          setAppStoreVal('theme', p.theme);
          if (typeof paintTheme === 'function') paintTheme(p.theme);
          return { ok: true, message: `Switched theme to ${p.theme}.` };
        }
        case 'open_tab': {
          if (p.tab === 'tasks' || p.tab === 'habits') {
            if (typeof gotoTab === 'function') gotoTab(p.tab);
          } else if (typeof showV === 'function') {
            showV(p.tab);
          }
          if (window.innerWidth <= 680 && dom && dom.panel && !dom.panel.hidden) {
            closePanel();
          }
          return { ok: true, message: `Opened ${p.tab}.` };
        }
        case 'customize_ui': {
          const bits = [];
          if (p.navPosition && typeof setNavPos === 'function') {
            setNavPos(p.navPosition);
            bits.push(`nav bar ${p.navPosition}`);
          }
          if (typeof p.stickers === 'boolean') {
            const cur = getAppStoreGo('stickers', true) !== false;
            if (cur !== p.stickers && typeof toggleStickers === 'function') toggleStickers();
            else setAppStoreVal('stickers', p.stickers);
            bits.push(`stickers ${p.stickers ? 'on' : 'off'}`);
          }
          if (p.journalPaper && typeof window.pickJournalBg === 'function') {
            window.pickJournalBg(p.journalPaper);
            bits.push(`journal paper ${p.journalPaper}`);
          }
          if (p.navShow || p.navHide) {
            const hidden = { ...(typeof getNavHidden === 'function' ? getNavHidden() : getAppStoreGo('navHidden', {})) };
            if (p.navHide && p.navHide !== 'dash') { hidden[p.navHide] = true; bits.push(`hid ${p.navHide} tab`); }
            if (p.navShow) { delete hidden[p.navShow]; bits.push(`shown ${p.navShow} tab`); }
            setAppStoreVal('navHidden', hidden);
            try { if (typeof renderNavAll === 'function') renderNavAll(); } catch { /* noop */ }
          }
          if (p.resetColors && typeof window.ccReset === 'function') {
            window.ccReset();
            bits.push('reset colors');
          } else if (p.colorPreset) {
            if (typeof window.openColorMo === 'function') {
              const wasOpen = document.getElementById('colorMo') && document.getElementById('colorMo').classList.contains('op');
              window.openColorMo();
              const btns = Array.from(document.querySelectorAll('#ccPresets button'));
              const q = String(p.colorPreset).toLowerCase();
              const match = btns.find((b) => (b.title || b.textContent || '').toLowerCase().includes(q));
              if (match) { match.click(); bits.push(`color preset "${match.title || match.textContent}"`); }
              if (!wasOpen && typeof window.ccClose === 'function') window.ccClose();
            }
          }
          if (p.openModal) {
            const m = p.openModal;
            if (m === 'scorecard' && typeof openScorecard === 'function') openScorecard();
            else if (m === 'streak' && typeof openStreakMo === 'function') openStreakMo();
            else if (m === 'recap' && typeof window.openYearRecap === 'function') window.openYearRecap();
            else if (m === 'colors' && typeof window.openColorMo === 'function') window.openColorMo();
            else if (m === 'wallpaper' && typeof window.openWallpaperMo === 'function') window.openWallpaperMo();
            else if (m === 'pomodoro_subjects' && typeof openPomSubjectModal === 'function') openPomSubjectModal();
            else if (m === 'hub' && typeof window.openExtHubMo === 'function') window.openExtHubMo('tracker');
            else if (m === 'customize' && typeof openMo === 'function') openMo('dashCfgMo');
            else if (m === 'plan' && typeof openPlanMo === 'function') openPlanMo();
            else if (m === 'profile' && typeof openMo === 'function') openMo('profMo');
            else if (m === 'account' && typeof openMo === 'function') openMo('acctMo');
            else if (m === 'habits' && typeof openMo === 'function') openMo('habEditMo');
            bits.push(`opened ${m}`);
          }
          return bits.length ? { ok: true, message: `Updated UI (${bits.join(', ')}).` } : { ok: false, message: 'No UI change applied.' };
        }
        default:
          return { ok: false, message: `Unsupported action "${type}".` };
      }
    } catch (error) {
      return { ok: false, message: (error && error.message) || `Action "${type}" failed.` };
    }
  }

  function renderMessageActions(node, message) {
    if (!node || !node.actionBox) return;
    const items = Array.isArray(message && message.actionItems) ? message.actionItems : [];
    if (!items.length) {
      node.actionBox.hidden = true;
      node.actionBox.replaceChildren();
      return;
    }

    node.actionBox.hidden = false;
    node.actionBox.replaceChildren(...items.map((item) => {
      const cls = item.status === 'done'
        ? 'tv-act-done'
        : item.status === 'error'
          ? 'tv-act-err'
          : item.status === 'confirm'
            ? 'tv-act-confirm'
            : item.status === 'cancelled'
              ? 'tv-act-muted'
              : 'tv-act-pending';
      const badgeText = item.status === 'done'
        ? 'Done'
        : item.status === 'error'
          ? 'Failed'
          : item.status === 'confirm'
            ? 'Confirm'
            : item.status === 'cancelled'
              ? 'Cancelled'
              : 'Running';

      const row = el('div', { class: 'tv-act-item ' + cls },
        el('span', { class: 'tv-act-badge', text: badgeText }),
        el('span', { class: 'tv-act-text', text: item.detail || item.action.label || item.action.type })
      );

      if (item.status === 'confirm') {
        const confirmBtn = el('button', {
          type: 'button',
          class: 'tv-mini tv-mini-ok',
          text: 'Confirm',
          onclick: async () => {
            confirmBtn.disabled = true;
            cancelBtn.disabled = true;
            item.status = 'pending';
            renderMessageActions(node, message);
            const result = await executeM2028Action(item.action);
            item.status = result.ok ? 'done' : 'error';
            item.detail = result.message || item.action.label;
            renderMessageActions(node, message);
            scrollToBottom();
          },
        });
        const cancelBtn = el('button', {
          type: 'button',
          class: 'tv-mini',
          text: 'Cancel',
          onclick: () => {
            item.status = 'cancelled';
            item.detail = item.action.label;
            renderMessageActions(node, message);
          },
        });
        row.append(el('div', { class: 'tv-act-btns' }, confirmBtn, cancelBtn));
      }

      return row;
    }));
  }

  async function runTurnActions(rawActions, assistant, node) {
    if (!Array.isArray(rawActions) || !rawActions.length || !assistant) return;
    assistant.actionItems = rawActions.map((action) => ({
      action,
      status: action.requiresConfirmation ? 'confirm' : 'pending',
      detail: action.label || action.type,
    }));
    renderMessageActions(node, assistant);
    scrollToBottom();

    for (const item of assistant.actionItems) {
      if (item.status !== 'pending') continue;
      const res = await executeM2028Action(item.action);
      item.status = res.ok ? 'done' : 'error';
      item.detail = res.message || item.action.label;
      renderMessageActions(node, assistant);
    }
    scrollToBottom();
  }
  function buildUI() {
    const fab = el('button', {
      class: 'tv-fab',
      id: 'tvFab',
      type: 'button',
      hidden: !state.enabled,
      'aria-label': 'Open THALAIVAR assistant',
      'aria-expanded': 'false',
    },
      el('span', { class: 'tv-orb tv-orb-sm' }),
      el('span', { class: 'tv-fab-label', text: 'THALAIVAR' })
    );
    fab.addEventListener('click', openPanel);

    const historyButton = iconButton('history', 'Conversation history', () => showView('history'));
    historyButton.dataset.view = 'history';
    const memoryButton = iconButton('memory', 'Memory', () => showView('memory'));
    memoryButton.dataset.view = 'memory';
    const settingsButton = iconButton('settings', 'Settings', () => showView('settings'));
    settingsButton.dataset.view = 'settings';

    const header = el('header', { class: 'tv-head' },
      el('span', { class: 'tv-orb' }),
      el('div', { class: 'tv-headtext' },
        el('strong', { class: 'tv-name', text: 'THALAIVAR' }),
        el('span', { class: 'tv-status tv-status-wait', id: 'tvStatus' },
          el('i', { class: 'tv-dot' }),
          el('span', { id: 'tvStatusText', text: 'Checking…' })
        )
      ),
      el('div', { class: 'tv-headbtns' },
        iconButton('plus', 'New conversation', newConversation),
        historyButton,
        memoryButton,
        settingsButton,
        iconButton('close', 'Close THALAIVAR', closePanel)
      )
    );

    const offNotice = el('div', { class: 'tv-offnotice', id: 'tvOffNotice', hidden: true },
      el('strong', { text: 'THALAIVAR is off' }),
      el('span', { text: 'It runs privately on your own device. Turn it on to chat whenever you are ready.' }),
      el('button', { class: 'tv-send', type: 'button', id: 'tvOffOn', text: 'Turn on AI' })
    );

    const chatView = el('section', { class: 'tv-view', id: 'tvChatView' },
      offNotice,
      el('div', { class: 'tv-messages', id: 'tvMessages' }),
      el('div', { class: 'tv-quick', id: 'tvQuick' }),
      el('form', { class: 'tv-composer', id: 'tvForm' },
        el('textarea', {
          id: 'tvInput',
          rows: '1',
          maxlength: '8000',
          placeholder: 'Ask THALAIVAR…',
          'aria-label': 'Message THALAIVAR',
        }),
        el('button', { type: 'button', class: 'tv-stop', id: 'tvStop', hidden: true, text: 'Stop' }),
        el('button', { type: 'submit', class: 'tv-send', id: 'tvSend', 'aria-label': 'Send message' },
          icon('send', 16),
          el('span', { text: 'Send' })
        )
      ),
      el('div', { class: 'tv-privacy', id: 'tvPrivacy' })
    );

    const historyView = el('section', { class: 'tv-view', id: 'tvHistoryView', hidden: true },
      el('div', { class: 'tv-viewhead' },
        el('h3', { text: 'Conversations' }),
        el('button', { class: 'tv-ghost', type: 'button', id: 'tvHistoryRefresh' },
          icon('refresh', 16), el('span', { text: 'Refresh' })
        )
      ),
      el('div', { class: 'tv-list', id: 'tvHistoryList' })
    );

    const memoryView = el('section', { class: 'tv-view', id: 'tvMemoryView', hidden: true },
      el('div', { class: 'tv-viewhead' },
        el('h3', { text: 'Memory' }),
        el('button', { class: 'tv-ghost', type: 'button', id: 'tvMemoryRefresh' },
          icon('refresh', 16), el('span', { text: 'Refresh' })
        )
      ),
      el('form', { class: 'tv-memory-form', id: 'tvMemoryForm' },
        el('textarea', {
          id: 'tvMemoryInput',
          rows: '2',
          maxlength: '1000',
          placeholder: 'Something to remember?',
          'aria-label': 'New memory',
        }),
        el('div', { class: 'tv-row' },
          el('select', { id: 'tvMemoryCategory', 'aria-label': 'Memory category' },
            ...['general', 'goal', 'project', 'preference', 'routine', 'decision', 'fact', 'user-note']
              .map((category) => el('option', { value: category, text: category }))
          ),
          el('button', { type: 'submit', class: 'tv-send', text: 'Save memory' })
        )
      ),
      el('div', { class: 'tv-hint', text: 'Only facts you explicitly save are kept long-term. Delete anything you no longer want.' }),
      el('div', { class: 'tv-list', id: 'tvMemoryList' })
    );

    const settingsView = el('section', { class: 'tv-view', id: 'tvSettingsView', hidden: true },
      el('div', { class: 'tv-viewhead' }, el('h3', { text: 'Connection' })),
      el('form', { class: 'tv-settings-form', id: 'tvSettingsForm' },
        field('Server address', el('input', {
          id: 'tvEndpoint',
          type: 'url',
          placeholder: 'https://your-thalaivar-address',
          autocomplete: 'off',
        })),
        field('Access code (optional)', el('input', {
          id: 'tvToken',
          type: 'password',
          placeholder: 'Only needed if not signed in',
          autocomplete: 'off',
        })),
        el('label', { class: 'tv-check' },
          el('input', { id: 'tvRememberToken', type: 'checkbox' }),
          el('span', { text: 'Remember this access code' })
        ),
        field('AI model', el('select', { id: 'tvModel' },
          el('option', { value: '', text: 'Automatic' })
        )),
        el('label', { class: 'tv-check' },
          el('input', { id: 'tvShareContext', type: 'checkbox' }),
          el('span', { text: 'Share my M2028 data (tasks, habits, notes, drawings, screen time, focus, health and plans) with THALAIVAR' })
        ),
        el('div', { class: 'tv-row' },
          el('button', { type: 'submit', class: 'tv-send', text: 'Save settings' }),
          el('button', { type: 'button', class: 'tv-ghost', id: 'tvTestBtn' },
            icon('refresh', 16), el('span', { text: 'Test connection' })
          )
        ),
        el('div', { class: 'tv-settings-status', id: 'tvSettingsStatus', role: 'status' })
      ),
      el('div', { class: 'tv-hint', text: 'Signed-in M2028 accounts connect automatically. The access code is only needed for guests or if you are not signed in. If THALAIVAR is offline, make sure the host device is awake and running, then tap Test connection.' })
    );

    const panel = el('div', {
      class: 'tv-panel',
      id: 'tvPanel',
      role: 'dialog',
      'aria-modal': 'false',
      'aria-label': 'THALAIVAR assistant',
      hidden: true,
    },
      header,
      el('main', { class: 'tv-main' }, chatView, historyView, memoryView, settingsView)
    );

    document.body.append(fab, panel);

    dom = {
      fab,
      fabLabel: fab.querySelector('.tv-fab-label'),
      panel,
      offNotice: panel.querySelector('#tvOffNotice'),
      offOn: panel.querySelector('#tvOffOn'),
      status: panel.querySelector('#tvStatus'),
      statusText: panel.querySelector('#tvStatusText'),
      messages: panel.querySelector('#tvMessages'),
      quick: panel.querySelector('#tvQuick'),
      form: panel.querySelector('#tvForm'),
      input: panel.querySelector('#tvInput'),
      send: panel.querySelector('#tvSend'),
      stop: panel.querySelector('#tvStop'),
      privacy: panel.querySelector('#tvPrivacy'),
      historyList: panel.querySelector('#tvHistoryList'),
      historyRefresh: panel.querySelector('#tvHistoryRefresh'),
      memoryList: panel.querySelector('#tvMemoryList'),
      memoryForm: panel.querySelector('#tvMemoryForm'),
      memoryInput: panel.querySelector('#tvMemoryInput'),
      memoryCategory: panel.querySelector('#tvMemoryCategory'),
      memoryRefresh: panel.querySelector('#tvMemoryRefresh'),
      settingsForm: panel.querySelector('#tvSettingsForm'),
      endpoint: panel.querySelector('#tvEndpoint'),
      token: panel.querySelector('#tvToken'),
      rememberToken: panel.querySelector('#tvRememberToken'),
      model: panel.querySelector('#tvModel'),
      shareContext: panel.querySelector('#tvShareContext'),
      testBtn: panel.querySelector('#tvTestBtn'),
      settingsStatus: panel.querySelector('#tvSettingsStatus'),
      viewButtons: Array.from(panel.querySelectorAll('[data-view]')),
    };

    dom.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = dom.input.value.trim();
      if (!text || state.streaming) return;
      dom.input.value = '';
      dom.input.style.height = 'auto';
      sendMessage(text);
    });

    dom.input.addEventListener('input', () => {
      dom.input.style.height = 'auto';
      dom.input.style.height = Math.min(120, dom.input.scrollHeight) + 'px';
    });

    dom.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        dom.form.requestSubmit();
      }
    });

    dom.stop.addEventListener('click', abortStream);
    dom.historyRefresh.addEventListener('click', loadConversations);
    dom.memoryRefresh.addEventListener('click', loadMemories);
    dom.testBtn.addEventListener('click', testConnection);
    dom.settingsForm.addEventListener('submit', saveSettings);
    dom.memoryForm.addEventListener('submit', saveMemory);
    dom.offOn.addEventListener('click', () => setEnabled(true));

    panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePanel();
    });

    setupPanelDrag(header);
    buildQuickActions();
    updateEnabledUI();
  }

  function buildQuickActions() {
    if (!dom) return;
    dom.quick.replaceChildren(...QUICK_ACTIONS.map((action) =>
      el('button', {
        class: 'tv-chip',
        type: 'button',
        text: action.label,
        onclick: () => sendMessage(action.prompt),
      })
    ));
  }

  function updateEnabledUI() {
    if (!dom) return;
    const on = state.enabled;
    dom.fab.classList.remove('tv-off');
    dom.fab.hidden = !on || !dom.panel.hidden;
    if (dom.fabLabel) dom.fabLabel.textContent = 'THALAIVAR';
    dom.fab.setAttribute('aria-label', 'Open THALAIVAR assistant');
    dom.offNotice.hidden = on;
    dom.form.hidden = !on;
    if (!on) {
      if (!dom.panel.hidden) closePanel();
      abortStream();
      state.streaming = false;
      dom.input.disabled = true;
      dom.send.disabled = true;
      dom.stop.hidden = true;
      setStatus('off', 'AI off');
      updateQuick();
    } else {
      dom.input.disabled = false;
      dom.send.disabled = state.streaming;
      setStreaming(state.streaming);
      if (dom.status.classList.contains('tv-status-off')) setStatus('wait', 'Checking...');
    }
  }

  function setEnabled(enabled) {
    const next = Boolean(enabled);
    if (state.enabled === next) {
      updateEnabledUI();
      return;
    }
    state.enabled = next;
    lsSet(LS.enabled, next ? '1' : '0');
    updateEnabledUI();
    if (next) {
      offlineAttempt = 0;
      clearOfflineRetry();
      warmedUp = false;
      syncPresenceTracking();
      checkHealth();
      warmup();
      toast('THALAIVAR is on.');
    } else {
      clearOfflineRetry();
      offlineAttempt = 0;
      lastHealthOk = false;
      warmedUp = false;
      stopPresenceTracking();
      toast('THALAIVAR is off.');
    }
    window.dispatchEvent(new CustomEvent('m2028-thalaivar-enabled', { detail: { enabled: next } }));
  }

  async function warmup() {
    const base = endpoint();
    if (!base || !state.enabled || warmedUp) return;
    if (warmupPromise) return warmupPromise;
    warmupPromise = (async () => {
      try {
        const data = await apiFetch('/api/warmup', {
          method: 'POST',
          body: JSON.stringify({ model: state.model || undefined }),
        });
        if (data && data.ok) {
          warmedUp = true;
          if (dom.panel && !dom.panel.hidden) {
            setStatus('ok', 'Online');
          }
        }
      } catch {
        /* health checks surface the reason */
      } finally {
        warmupPromise = null;
      }
    })();
    return warmupPromise;
  }

  function showView(name) {
    state.view = name;
    const views = {
      chat: 'tvChatView',
      history: 'tvHistoryView',
      memory: 'tvMemoryView',
      settings: 'tvSettingsView',
    };
    for (const [key, id] of Object.entries(views)) {
      const node = document.getElementById(id);
      if (node) node.hidden = key !== name;
    }
    dom.viewButtons.forEach((button) => {
      button.classList.toggle('on', button.dataset.view === name);
    });

    if (name === 'history') loadConversations();
    else if (name === 'memory') loadMemories();
    else if (name === 'settings') renderSettings();
    else if (name === 'chat') setTimeout(() => dom.input.focus(), 40);
  }

  function isDraggableViewport() {
    return window.innerWidth > 680;
  }

  function loadSavedPanelPos() {
    const raw = lsGet(LS.panelPos);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (
        parsed
        && typeof parsed.left === 'number' && Number.isFinite(parsed.left)
        && typeof parsed.top === 'number' && Number.isFinite(parsed.top)
      ) {
        return parsed;
      }
    } catch { /* ignore invalid saved position */ }
    return null;
  }

  function clearPanelPosStyles() {
    if (!dom || !dom.panel) return;
    dom.panel.style.left = '';
    dom.panel.style.top = '';
    dom.panel.style.right = '';
    dom.panel.style.bottom = '';
  }

  function clampPanelPosition(left, top) {
    const rect = dom.panel.getBoundingClientRect();
    const width = rect.width || Math.min(430, window.innerWidth - 28);
    const height = rect.height || Math.min(680, window.innerHeight - 112);
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - width - margin);
    const maxTop = Math.max(margin, window.innerHeight - height - margin);
    return {
      left: Math.round(Math.min(maxLeft, Math.max(margin, left))),
      top: Math.round(Math.min(maxTop, Math.max(margin, top))),
    };
  }

  function setPanelPosition(left, top, { persist = false } = {}) {
    if (!dom || !dom.panel || !isDraggableViewport()) return null;
    const clamped = clampPanelPosition(left, top);
    dom.panel.style.left = clamped.left + 'px';
    dom.panel.style.top = clamped.top + 'px';
    dom.panel.style.right = 'auto';
    dom.panel.style.bottom = 'auto';
    if (persist) lsSet(LS.panelPos, JSON.stringify(clamped));
    return clamped;
  }

  function applyPanelPosition() {
    if (!dom || !dom.panel || dom.panel.hidden) return;
    if (!isDraggableViewport()) {
      clearPanelPosStyles();
      return;
    }
    const saved = loadSavedPanelPos();
    if (!saved) {
      clearPanelPosStyles();
      return;
    }
    setPanelPosition(saved.left, saved.top);
  }

  function resetPanelPosition() {
    lsSet(LS.panelPos, null);
    clearPanelPosStyles();
  }

  function setupPanelDrag(header) {
    if (!header || !dom || !dom.panel) return;
    let drag = null;

    function finishDrag(event) {
      if (!drag || (event && event.pointerId !== drag.pointerId)) return;
      const stateDrag = drag;
      drag = null;
      dom.panel.classList.remove('tv-dragging');
      if (stateDrag.captured && typeof header.releasePointerCapture === 'function') {
        try { header.releasePointerCapture(stateDrag.pointerId); } catch { /* already released */ }
      }
      if (stateDrag.moved && isDraggableViewport()) {
        setPanelPosition(stateDrag.lastLeft, stateDrag.lastTop, { persist: true });
      }
    }

    header.addEventListener('pointerdown', (event) => {
      if (!isDraggableViewport()) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.target && event.target.closest('button, a, input, select, textarea, .tv-headbtns')) return;

      const rect = dom.panel.getBoundingClientRect();
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startLeft: rect.left,
        startTop: rect.top,
        lastLeft: rect.left,
        lastTop: rect.top,
        moved: false,
        captured: false,
      };
    });

    header.addEventListener('pointermove', (event) => {
      /* handled on window during active drag */
    });

    window.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId || !isDraggableViewport()) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      if (!drag.moved) {
        drag.moved = true;
        dom.panel.classList.add('tv-dragging');
        if (typeof header.setPointerCapture === 'function') {
          try {
            header.setPointerCapture(event.pointerId);
            drag.captured = true;
          } catch { /* ignore capture failure */ }
        }
      }
      const next = setPanelPosition(drag.startLeft + dx, drag.startTop + dy);
      if (next) {
        drag.lastLeft = next.left;
        drag.lastTop = next.top;
      }
    });

    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    header.addEventListener('dblclick', (event) => {
      if (!isDraggableViewport()) return;
      if (event.target && event.target.closest('button, a, input, select, textarea, .tv-headbtns')) return;
      resetPanelPosition();
    });
  }

  function openPanel() {
    if (!state.enabled) return;
    dom.panel.hidden = false;
    dom.panel.classList.add('tv-opening');
    setTimeout(() => { if (dom && dom.panel) dom.panel.classList.remove('tv-opening'); }, 260);
    dom.fab.hidden = true;
    dom.fab.setAttribute('aria-expanded', 'true');
    document.body.classList.add('tv-open');
    applyPanelPosition();
    showView('chat');
    updateEnabledUI();
    watchAccountAuth(0);
    syncPresenceTracking();
    offlineAttempt = 0;
    clearOfflineRetry();
    checkHealth();
    warmup();
    if (state.conversationId && state.messages.length === 0) {
      loadConversation(state.conversationId);
    } else if (!state.messages.length) {
      renderEmpty();
    }
    setTimeout(() => dom.input.focus(), 80);
    if (!healthTimer) {
      healthTimer = setInterval(() => {
        if (!dom.panel.hidden && state.enabled) checkHealth();
      }, 60000);
    }
  }

  function closePanel() {
    dom.panel.hidden = true;
    dom.fab.hidden = !state.enabled;
    dom.fab.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('tv-open');
    if (healthTimer) {
      clearInterval(healthTimer);
      healthTimer = null;
    }
  }

  function clearOfflineRetry() {
    if (offlineRetryTimer) {
      clearTimeout(offlineRetryTimer);
      offlineRetryTimer = null;
    }
  }

  function skipNativeLoopback() {
    try {
      const cap = window.Capacitor;
      const isNative = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
      const ep = String(state.endpoint || defaultEndpoint());
      return isNative && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(ep);
    } catch { return false; }
  }

  function scheduleOfflineRetry() {
    if (!state.enabled || lastHealthOk || document.hidden || offlineRetryTimer || skipNativeLoopback()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const delay = OFFLINE_BACKOFF_MS[Math.min(offlineAttempt, OFFLINE_BACKOFF_MS.length - 1)];
    offlineAttempt += 1;
    offlineRetryTimer = setTimeout(() => {
      offlineRetryTimer = null;
      if (state.enabled && !lastHealthOk && !document.hidden) {
        checkHealth();
      }
    }, delay);
  }

  async function tryLoopbackFallback(failedBase) {
    const localBase = 'http://127.0.0.1:8787';
    if (!isTemporaryTunnel(failedBase) || failedBase === localBase) return false;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 2000) : null;
    try {
      const response = await authFetch(localBase + '/api/health', {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      if (response.ok || response.status === 401) {
        state.endpoint = localBase;
        if (dom && dom.endpoint) dom.endpoint.value = localBase;
        return true;
      }
    } catch { /* local backend not reachable from this browser */ }
    finally {
      if (timer) clearTimeout(timer);
    }
    return false;
  }

  async function recoverOfflineEndpoint(base) {
    if (isTemporaryTunnel(base) || (!lsGet(LS.endpoint) && tunnelDiscoveryUrl())) {
      const updated = await discoverEndpoint({ allowApiFallback: true });
      if (updated) {
        await runHealthCheck(false);
        return true;
      }
    }
    if (await tryLoopbackFallback(base)) {
      await runHealthCheck(false);
      return true;
    }
    return false;
  }

  async function runHealthCheck(allowRediscover = true) {
    const base = endpoint();
    if (!base) {
      lastHealthOk = false;
      setStatus('err', 'Not connected');
      return;
    }
    setStatus('wait', 'Connecting…');
    try {
      const response = await authFetch(base + '/api/health', {
        cache: 'no-store',
      });
      if (response.status === 401) {
        lastHealthOk = false;
        clearOfflineRetry();
        setStatus('err', 'Sign in to connect');
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        lastHealthOk = false;
        if (allowRediscover && (response.status >= 500 || response.status === 404)) {
          if (await recoverOfflineEndpoint(base)) return;
        }
        setStatus('err', 'Offline');
        scheduleOfflineRetry();
        return;
      }
      if (!data || !data.ok) {
        lastHealthOk = false;
        setStatus('warn', 'AI is starting');
        scheduleOfflineRetry();
        return;
      }
      if (!data.modelAvailable) {
        lastHealthOk = false;
        setStatus('warn', 'AI is not ready');
        scheduleOfflineRetry();
        return;
      }
      lastHealthOk = true;
      offlineAttempt = 0;
      clearOfflineRetry();
      setStatus('ok', 'Online');
      if (state.enabled && !warmedUp) warmup();
    } catch {
      lastHealthOk = false;
      if (allowRediscover) {
        if (await recoverOfflineEndpoint(base)) return;
      }
      setStatus('err', 'Offline');
      scheduleOfflineRetry();
    }
  }

  async function checkHealth(allowRediscover = true) {
    if (!state.enabled || skipNativeLoopback()) return;
    if (healthCheckingPromise) return healthCheckingPromise;
    clearOfflineRetry();
    healthCheckingPromise = runHealthCheck(allowRediscover);
    try {
      return await healthCheckingPromise;
    } finally {
      healthCheckingPromise = null;
    }
  }

  async function loadModels() {
    if (!dom) return;
    try {
      const data = await apiFetch('/api/models');
      state.models = Array.isArray(data && data.models) ? data.models : [];
    } catch {
      state.models = [];
    }
    const select = dom.model;
    select.replaceChildren(el('option', { value: '', text: 'Automatic' }));
    for (const model of state.models) {
      select.append(el('option', { value: model, text: model }));
    }
    select.value = state.model || '';
    if (select.value !== (state.model || '')) select.value = '';
  }

  function renderSettings() {
    dom.endpoint.value = state.endpoint;
    dom.token.value = state.token;
    dom.rememberToken.checked = Boolean(lsGet(LS.token));
    dom.shareContext.checked = state.shareContext;
    setSettingsStatus('');
    loadModels();
  }

  async function saveSettings(event) {
    event.preventDefault();
    const base = normalizeEndpoint(dom.endpoint.value);
    if (!base) {
      setSettingsStatus('Enter a valid server address.', 'err');
      return;
    }

    state.endpoint = base;
    lsSet(LS.endpoint, base);

    const token = dom.token.value.trim();
    state.token = token;
    if (token && dom.rememberToken.checked) {
      lsSet(LS.token, token);
      ssSet(LS.token, null);
    } else if (token) {
      ssSet(LS.token, token);
      lsSet(LS.token, null);
    } else {
      lsSet(LS.token, null);
      ssSet(LS.token, null);
    }

    state.model = dom.model.value;
    lsSet(LS.model, state.model || null);
    state.shareContext = dom.shareContext.checked;
    lsSet(LS.shareContext, state.shareContext ? '1' : '0');

    syncPresenceTracking();
    updatePrivacy();
    setSettingsStatus('Saved. Checking connection…', '');
    await loadModels();
    await checkHealth();
    setSettingsStatus('Settings saved.', 'ok');
  }

  async function testConnection() {
    setSettingsStatus('Testing…', '');
    try {
      const data = await apiFetch('/api/health');
      if (!data || !data.ok) {
        setSettingsStatus('THALAIVAR is online, but the AI is still starting.', 'warn');
        return;
      }
      if (!data.modelAvailable) {
        setSettingsStatus('THALAIVAR is online, but the AI is not ready yet.', 'warn');
        return;
      }
      setSettingsStatus('Connected.', 'ok');
      await loadModels();
      await checkHealth();
    } catch (error) {
      setSettingsStatus(friendlyError(error), 'err');
    }
  }

  async function loadConversations() {
    if (!dom) return;
    dom.historyList.replaceChildren(el('div', { class: 'tv-loading', text: 'Loading…' }));
    try {
      const data = await apiFetch('/api/conversations');
      const list = Array.isArray(data && data.conversations) ? data.conversations : [];
      if (!list.length) {
        dom.historyList.replaceChildren(el('div', { class: 'tv-empty-small', text: 'No conversations yet.' }));
        return;
      }
      dom.historyList.replaceChildren(...list.map((conversation) => {
        const item = el('div', { class: 'tv-list-item' });
        const open = el('button', {
          class: 'tv-list-main',
          type: 'button',
          onclick: async () => {
            await loadConversation(conversation.id);
            showView('chat');
          },
        },
          el('strong', { text: conversation.title || 'Conversation' }),
          el('span', {
            class: 'tv-meta',
            text: `${conversation.message_count || 0} messages · ${formatDate(conversation.updated_at)}`,
          })
        );
        const remove = el('button', {
          class: 'tv-iconbtn tv-danger',
          type: 'button',
          'aria-label': 'Delete conversation',
          title: 'Delete conversation',
          onclick: async () => {
            if (!confirm('Delete this conversation?')) return;
            try {
              await apiFetch('/api/conversations/' + encodeURIComponent(conversation.id), { method: 'DELETE' });
              if (state.conversationId === conversation.id) newConversation();
              toast('Conversation deleted.');
              loadConversations();
            } catch (error) {
              toast(friendlyError(error));
            }
          },
        }, icon('trash', 16));
        item.append(open, remove);
        return item;
      }));
    } catch (error) {
      dom.historyList.replaceChildren(el('div', { class: 'tv-empty-small', text: friendlyError(error) }));
    }
  }

  async function loadConversation(id) {
    if (state.streaming) {
      generation += 1;
      abortStream();
      state.streaming = false;
      state.abort = null;
      state.activeAssistant = null;
      setStreaming(false);
    }
    try {
      const data = await apiFetch('/api/conversations/' + encodeURIComponent(id));
      if (!data || !data.conversation) throw makeError('Conversation not found.', 'not_found');
      state.conversationId = data.conversation.id;
      lsSet(LS.conversation, state.conversationId);
      state.messages = (Array.isArray(data.messages) ? data.messages : []).map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
      }));
      renderMessages();
    } catch (error) {
      if (error.status === 404) {
        state.conversationId = null;
        lsSet(LS.conversation, null);
        state.messages = [];
        renderEmpty();
      } else {
        addSystemError(friendlyError(error));
      }
    }
  }

  function renderMessages() {
    if (!dom) return;
    dom.messages.replaceChildren();
    if (!state.messages.length) {
      renderEmpty();
      return;
    }
    for (const message of state.messages) addMessage(message);
    updateQuick();
    scrollToBottom(true);
  }

  function newConversation() {
    generation += 1;
    abortStream();
    state.streaming = false;
    state.abort = null;
    state.activeAssistant = null;
    setStreaming(false);
    state.conversationId = null;
    lsSet(LS.conversation, null);
    state.messages = [];
    renderEmpty();
    showView('chat');
    dom.input.focus();
  }

  function setStreaming(active) {
    if (!dom) return;
    state.streaming = active;
    dom.send.disabled = active || !state.enabled;
    dom.stop.hidden = !active;
    updateQuick();
  }

  function abortStream() {
    if (state.abort) {
      try { state.abort.abort(); } catch { /* already aborted */ }
    }
  }

  function consumeStream(stream, assistant, node, runGeneration, controller) {
    return (async () => {
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        if (runGeneration !== generation) {
          try { controller.abort(); } catch { /* already aborted */ }
          return;
        }
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleSseBlock(block, assistant, node);
        }
      }
    })();
  }

  function handleSseBlock(block, assistant, node) {
    let eventName = 'message';
    const dataLines = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;

    let data;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    const type = eventName === 'message' && data.type ? data.type : eventName;

    if (type === 'meta') {
      if (data.conversationId) {
        state.conversationId = data.conversationId;
        lsSet(LS.conversation, data.conversationId);
      }
      return;
    }

    if (type === 'token') {
      removeTyping(node);
      const delta = typeof data.text === 'string' ? data.text : '';
      if (delta) {
        assistant.content += delta;
        node.body.innerHTML = renderMarkdown(assistant.content);
        scrollToBottom();
      }
      return;
    }

    if (type === 'actions') {
      if (Array.isArray(data.actions) && data.actions.length) {
        removeTyping(node);
        assistant.actionsPromise = runTurnActions(data.actions, assistant, node);
      }
      return;
    }

    if (type === 'done') {
      if (data.messageId) assistant.id = data.messageId;
      return;
    }

    if (type === 'error') {
      const error = makeError(data.message || 'The model failed to respond.', data.code || 'provider_error');
      error.fromStream = true;
      throw error;
    }
  }

  async function sendMessage(value) {
    if (state.streaming) return;
    if (!state.enabled) {
      showView('chat');
      toast('Turn THALAIVAR on first.');
      return;
    }
    const base = endpoint();
    if (!base) {
      showView('settings');
      setSettingsStatus('Connect THALAIVAR on this device first.', 'err');
      return;
    }

    const text = String(value || '').trim();
    if (!text) return;

    showView('chat');
    const runGeneration = ++generation;

    const userMessage = { id: 'local-' + Date.now(), role: 'user', content: text };
    state.messages.push(userMessage);
    if (state.messages.length === 1) dom.messages.replaceChildren();
    addMessage(userMessage);
    updateQuick();
    scrollToBottom(true);

    const assistant = { id: null, role: 'assistant', content: '', streaming: true };
    state.messages.push(assistant);
    const node = addMessage(assistant);
    state.activeAssistant = { message: assistant, node };
    setStreaming(true);
    showTyping(node);

    const controller = new AbortController();
    state.abort = controller;

    try {
      const body = {
        message: text,
        conversationId: state.conversationId || undefined,
        model: state.model || undefined,
      };
      const name = accountName();
      if (name) body.user = { name };
      if (state.shareContext) {
        try { body.context = await collectContext(); } catch { /* optional */ }
      }

      let response;
      try {
        response = await authFetch(base + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        throw makeError('THALAIVAR is offline right now. Please try again in a moment.', 'unreachable');
      }

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const error = makeError(
          (data && data.error) || `Request failed (${response.status}).`,
          (data && data.code) || 'http_error'
        );
        error.status = response.status;
        throw error;
      }

      if (!response.body) throw makeError('THALAIVAR had a problem. Please try again.', 'no_stream');

      await consumeStream(response.body, assistant, node, runGeneration, controller);
      if (runGeneration !== generation) return;
      if (assistant.actionsPromise) {
        await assistant.actionsPromise;
        if (runGeneration !== generation) return;
      }

      finalizeAssistant(assistant, node);
    } catch (error) {
      if (runGeneration !== generation) return;

      if (error.name === 'AbortError') {
        finalizeAssistant(assistant, node, true);
      } else {
        removeTyping(node);
        if (!assistant.content) {
          const index = state.messages.indexOf(assistant);
          if (index >= 0) state.messages.splice(index, 1);
          node.wrap.remove();
          if (error.status === 404) {
            state.conversationId = null;
            lsSet(LS.conversation, null);
          }
          addSystemError(friendlyError(error));
        } else {
          finalizeAssistant(assistant, node, true);
          addSystemError(friendlyError(error));
        }
      }
    } finally {
      if (runGeneration === generation) {
        state.streaming = false;
        state.abort = null;
        state.activeAssistant = null;
        setStreaming(false);
        scrollToBottom();
      }
    }
  }

  async function loadMemories() {
    if (!dom) return;
    dom.memoryList.replaceChildren(el('div', { class: 'tv-loading', text: 'Loading…' }));
    try {
      const data = await apiFetch('/api/memories');
      state.memories = Array.isArray(data && data.memories) ? data.memories : [];
      renderMemories();
    } catch (error) {
      dom.memoryList.replaceChildren(el('div', { class: 'tv-empty-small', text: friendlyError(error) }));
    }
  }

  function renderMemories() {
    if (!dom) return;
    if (!state.memories.length) {
      dom.memoryList.replaceChildren(el('div', {
        class: 'tv-empty-small',
        text: 'No memories yet. Add one above, or ask THALAIVAR to remember something.',
      }));
      return;
    }

    dom.memoryList.replaceChildren(...state.memories.map((memory) => {
      const item = el('div', { class: 'tv-list-item tv-memory-item' });
      const body = el('div', { class: 'tv-memory-body' },
        el('div', { class: 'tv-memory-content', text: memory.content }),
        el('span', { class: 'tv-meta', text: `${memory.category} · ${formatDate(memory.updated_at)}` })
      );
      const actions = el('div', { class: 'tv-memory-actions' },
        smallButton('Edit', () => editMemory(memory, item)),
        smallButton('Delete', async () => {
          if (!confirm('Delete this memory?')) return;
          try {
            await apiFetch('/api/memories/' + encodeURIComponent(memory.id), { method: 'DELETE' });
            toast('Memory deleted.');
            loadMemories();
          } catch (error) {
            toast(friendlyError(error));
          }
        })
      );
      item.append(body, actions);
      return item;
    }));
  }

  function editMemory(memory, item) {
    const textarea = el('textarea', { class: 'tv-memory-edit', rows: '2', maxlength: '1000' });
    textarea.value = memory.content;
    const category = el('select', { class: 'tv-select', 'aria-label': 'Memory category' },
      ...['general', 'goal', 'project', 'preference', 'routine', 'decision', 'fact', 'user-note']
        .map((value) => el('option', { value, text: value }))
    );
    category.value = memory.category;

    const save = smallButton('Save', async () => {
      try {
        await apiFetch('/api/memories/' + encodeURIComponent(memory.id), {
          method: 'PATCH',
          body: JSON.stringify({ content: textarea.value, category: category.value }),
        });
        toast('Memory updated.');
        loadMemories();
      } catch (error) {
        toast(friendlyError(error));
      }
    });
    const cancel = smallButton('Cancel', () => loadMemories());

    item.replaceChildren(
      el('div', { class: 'tv-memory-editbox' },
        textarea,
        el('div', { class: 'tv-row' }, category, save, cancel)
      )
    );
  }

  async function saveMemory(event) {
    event.preventDefault();
    const content = dom.memoryInput.value.trim();
    if (!content) return;
    try {
      const result = await apiFetch('/api/memories', {
        method: 'POST',
        body: JSON.stringify({ content, category: dom.memoryCategory.value }),
      });
      dom.memoryInput.value = '';
      toast(result && result.duplicate ? 'Already remembered.' : 'Memory saved.');
      loadMemories();
    } catch (error) {
      toast(friendlyError(error));
    }
  }

  async function rememberUserText(value) {
    const content = String(value || '').trim();
    if (!content) return;
    if (content.length > 1000) {
      showView('memory');
      dom.memoryInput.value = content.slice(0, 1000);
      dom.memoryInput.focus();
      toast('Trimmed to fit the memory limit.');
      return;
    }
    try {
      const result = await apiFetch('/api/memories', {
        method: 'POST',
        body: JSON.stringify({ content, category: 'user-note' }),
      });
      toast(result && result.duplicate ? 'Already remembered.' : 'Saved to memory.');
      if (state.view === 'memory') loadMemories();
    } catch (error) {
      toast(friendlyError(error));
    }
  }

  function loadSettingsState() {
    state.endpoint = lsGet(LS.endpoint) || defaultEndpoint();
    state.token = ssGet(LS.token) || lsGet(LS.token) || '';
    state.model = lsGet(LS.model) || '';
    state.enabled = lsGet(LS.enabled) === '1';
    state.shareContext = lsGet(LS.shareContext) !== '0';
    state.conversationId = lsGet(LS.conversation) || null;
  }

  function syncAfterAccountChange(nextToken, allowWarmup) {
    lastAccountToken = nextToken || '';
    syncPresenceTracking();
    setTimeout(() => {
      if (dom && !state.messages.length) renderEmpty();
    }, 50);
    if (!state.enabled) return;
    warmedUp = false;
    checkHealth();
    if (allowWarmup && lastAccountToken) warmup();
  }

  function watchAccountAuth(attempt = 0) {
    if (authWatched) return;
    if (typeof supa !== 'undefined' && supa && supa.auth && typeof supa.auth.onAuthStateChange === 'function') {
      authWatched = true;
      supa.auth.onAuthStateChange((event, session) => {
        if (event !== 'INITIAL_SESSION' && event !== 'SIGNED_IN' && event !== 'TOKEN_REFRESHED' && event !== 'SIGNED_OUT') return;
        const nextToken = (session && session.access_token) || '';
        if (event === 'SIGNED_OUT') {
          // Supabase also emits SIGNED_OUT when a background refresh token is rejected and it
          // drops its stored copy. The app restores the last-good session in that case, so only
          // clear the assistant/presence token on a real sign-out / guest switch / account deletion.
          let reallyOut = true;
          try {
            const guard = window.__m2028SigningOut === true;
            const signedIn = lsGet('m_hadSession') === 'true' && lsGet('m_guestMode') !== 'true';
            if (!guard && signedIn && readStoredSession()) reallyOut = false;
          } catch { /* treat as signed out */ }
          if (reallyOut) syncAfterAccountChange('', false);
        } else if (nextToken && nextToken !== lastAccountToken) {
          syncAfterAccountChange(nextToken, true);
        }
      });
      accountAccessToken().then((currentToken) => {
        if (currentToken && currentToken !== lastAccountToken) {
          syncAfterAccountChange(currentToken, true);
        }
      }).catch(() => {});
      return;
    }
    if (typeof _supaP !== 'undefined' && _supaP && typeof _supaP.then === 'function') {
      const pending = _supaP;
      // Only re-arm once the client is actually ready. Re-entering watchAccountAuth(0) while
      // _supaP is still a resolved-false promise queued microtasks forever and froze the app
      // when Supabase could not load (offline / blocked CDN on a signed-in cold start).
      pending.then((ok) => {
        if (ok && typeof supa !== 'undefined' && supa && supa.auth) watchAccountAuth(0);
      }).catch(() => {});
    }
    const delays = [300, 700, 1200, 2000, 3000, 5000];
    if (attempt < delays.length) {
      setTimeout(() => watchAccountAuth(attempt + 1), delays[attempt]);
    }
  }

  async function refreshOnResume() {
    watchAccountAuth(0);
    syncPresenceTracking();
    if (!state.enabled) return;
    offlineAttempt = 0;
    clearOfflineRetry();
    const currentToken = await accountAccessToken().catch(() => '');
    if (currentToken && currentToken !== lastAccountToken) {
      syncAfterAccountChange(currentToken, !warmedUp);
      return;
    }
    if (dom && !dom.panel.hidden && lastHealthOk) return;
    if (!lastHealthOk || !warmedUp) {
      checkHealth();
      if (!warmedUp) warmup();
    }
  }

  async function init() {
    loadSettingsState();
    buildUI();
    updatePrivacy();
    renderEmpty();
    updateQuick();
    updateEnabledUI();

    window.M2028Actions = {
      execute: executeM2028Action,
    };

    window.M2028Assistant = {
      version: VERSION,
      open: openPanel,
      close: closePanel,
      send: sendMessage,
      collectContext,
      accountName,
      accountAccessToken,
      addressName,
      polishReply,
      renderMarkdown,
      executeAction: executeM2028Action,
      state,
      setEnabled,
      warmup,
      refreshHealth: checkHealth,
    };

    window.addEventListener('storage', (event) => {
      if (event.key === LS.enabled) {
        setEnabled(event.newValue === '1');
      }
    });
    window.addEventListener('online', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);
    window.addEventListener('resize', applyPanelPosition);
    window.addEventListener('pagehide', untrackPresence);
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) disposePresenceChannel();
      syncPresenceTracking();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshOnResume();
      syncPresenceTracking();
    });

    const tokenReady = accountAccessToken()
      .then((token) => {
        lastAccountToken = token;
        syncPresenceTracking();
      })
      .catch(() => {});
    await discoverEndpoint();
    await tokenReady;
    if (state.enabled && !skipNativeLoopback()) {
      checkHealth();
      warmup();
    }
    watchAccountAuth();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
