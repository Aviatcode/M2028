/* THALAIVAR — personal AI companion for M2028.
 * Classic-script IIFE so it can be loaded with defer on GitHub Pages.
 * No build step, no secrets, no automatic dangerous actions.
 */
(function () {
  'use strict';

  if (window.M2028Assistant) return;

  const VERSION = '1.0.0';
  const TUNNEL_BRANCH = 'tunnel-address';
  const TUNNEL_FILE = 'thalaivar-tunnel.json';
  const LS = {
    endpoint: 'thalaivar_endpoint',
    token: 'thalaivar_token',
    model: 'thalaivar_model',
    shareContext: 'thalaivar_share_context',
    conversation: 'thalaivar_conversation',
    enabled: 'thalaivar_enabled',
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
  let generation = 0;
  let warmedUp = false;
  let authWatched = false;
  let lastAccountToken = '';
  let lastApiDiscoveryAt = 0;
  let discoveringPromise = null;
  let lastHealthOk = false;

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

  function readStoredSession() {
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
        const session = JSON.parse(localStorage.getItem(key) || 'null');
        const current = session && (session.access_token ? session : session.currentSession);
        if (current && current.access_token) return current;
      }
    } catch { /* no saved session */ }
    return null;
  }

  async function accountAccessToken() {
    const stored = readStoredSession();
    try {
      if (typeof supa !== 'undefined' && supa && supa.auth && supa.auth.getSession) {
        const result = await supa.auth.getSession();
        const token = result && result.data && result.data.session && result.data.session.access_token;
        if (token) return token;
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
    return info
      ? `https://raw.githubusercontent.com/${info.owner}/${info.repo}/${TUNNEL_BRANCH}/${TUNNEL_FILE}`
      : '';
  }

  function apiDiscoveryUrl() {
    const info = tunnelRepoInfo();
    return info
      ? `https://api.github.com/repos/${info.owner}/${info.repo}/contents/${TUNNEL_FILE}?ref=${TUNNEL_BRANCH}`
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

  async function fetchDiscoveryJson(url, headers) {
    try {
      const response = await fetch(url, { headers: headers || {}, cache: 'no-store' });
      if (!response.ok) return '';
      const data = await response.json();
      return normalizeEndpoint(data && data.url);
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

      const rawUrl = await fetchDiscoveryJson(discovery + '?t=' + Date.now());
      if (applyDiscoveredEndpoint(rawUrl, current)) return true;

      if (allowApiFallback && Date.now() - lastApiDiscoveryAt > 30000) {
        const apiUrl = apiDiscoveryUrl();
        if (apiUrl) {
          lastApiDiscoveryAt = Date.now();
          const freshUrl = await fetchDiscoveryJson(apiUrl, { Accept: 'application/vnd.github.raw' });
          if (applyDiscoveredEndpoint(freshUrl, current)) return true;
        }
      }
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
    const response = await fetch(url, {
      ...options,
      headers: await authHeaders(baseHeaders, primaryToken),
    });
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

  function renderMarkdown(value) {
    const raw = String(value || '').replace(/\r\n/g, '\n').replace(/[\u0000\u0001]/g, '');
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

    working = working.replace(/\*{2,}/g, '');
    working = working
      .replace(/^\s{0,3}#{1,6}\s*/gm, '')
      .replace(/^\s{0,3}(?:\*{3,}|-{3,}|_{3,})\s*$/gm, '');
    working = working.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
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
        el('p', { text: 'Ask about your tasks, focus, or what to do next. THALAIVAR can see only the M2028 data you choose to share.' })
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

    const actions = el('div', { class: 'tv-msg-actions' });
    if (message.role === 'user') {
      actions.append(smallButton('Remember', () => rememberUserText(message.content)));
    } else if (!message.streaming && message.content) {
      actions.append(smallButton('Copy', () => copyText(message.content)));
    }
    if (actions.childNodes.length) wrap.append(actions);

    dom.messages.append(wrap);
    return { wrap, body, actions };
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

    if (!assistant.content) {
      const index = state.messages.indexOf(assistant);
      if (index >= 0) state.messages.splice(index, 1);
      node.wrap.remove();
      return;
    }

    node.body.innerHTML = renderMarkdown(assistant.content);
    if (stopped) node.body.append(el('span', { class: 'tv-stopped', text: ' (stopped)' }));
    node.actions.replaceChildren(smallButton('Copy', () => copyText(assistant.content)));
    if (!node.actions.isConnected) node.wrap.append(node.actions);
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

  function collectContext() {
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
        pending: pending.slice(0, 20).map((task) => ({
          text: String(task.text || '').slice(0, 160),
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
        items: list.slice(0, 12).map((habit) => ({
          label: String(habit.label || '').slice(0, 80),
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
      const focusMinutesToday = Math.round(focusSecondsToday / 60);
      context.pomodoro = {
        sessionsToday: Number(counts[context.today] || 0) || 0,
        sessions7d,
        focusMinutesToday,
      };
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
        top: active.slice(0, 5).map((course) => String(course.t || '').slice(0, 120)),
      };
    } catch { /* optional context */ }

    try {
      const projects = typeof getMyProj === 'function' ? getMyProj() : readJsonLS('myProj', []);
      const list = Array.isArray(projects) ? projects : [];
      context.projects = {
        total: list.length,
        recent: list.slice(0, 5).map((project) => String(project.t || project.title || '').slice(0, 120)),
      };
    } catch { /* optional context */ }

    try {
      const phases = typeof getPhases === 'function' ? getPhases() : readJsonLS('phases', []);
      const list = Array.isArray(phases) ? phases : [];
      context.roadmap = {
        phaseCount: list.length,
        top: list.slice(0, 5).map((phase) => String(phase.t || phase.title || '').slice(0, 120)),
      };
    } catch { /* optional context */ }

    try {
      const plans = readJsonLS('plans', {});
      const highlights = readJsonLS('hl', {});
      context.plans = {
        today: String(plans[context.today] || '').slice(0, 300),
        highlight: String(highlights[context.today] || '').slice(0, 160),
      };
    } catch { /* optional context */ }

    return context;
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
          el('span', { text: 'Share M2028 tasks, habits, focus, courses, projects and roadmap with THALAIVAR' })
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
      warmedUp = false;
      checkHealth();
      warmup();
      toast('THALAIVAR is on.');
    } else {
      toast('THALAIVAR is off.');
    }
    window.dispatchEvent(new CustomEvent('m2028-thalaivar-enabled', { detail: { enabled: next } }));
  }

  async function warmup() {
    const base = endpoint();
    if (!base || !state.enabled || warmedUp) return;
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
    }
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

  function openPanel() {
    if (!state.enabled) return;
    dom.panel.hidden = false;
    dom.fab.hidden = true;
    dom.fab.setAttribute('aria-expanded', 'true');
    document.body.classList.add('tv-open');
    showView('chat');
    updateEnabledUI();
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

  async function checkHealth(allowRediscover = true) {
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
        setStatus('err', 'Sign in to connect');
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        lastHealthOk = false;
        if (allowRediscover && (isTemporaryTunnel(base) || (!lsGet(LS.endpoint) && tunnelDiscoveryUrl())) && (response.status >= 500 || response.status === 404)) {
          const updated = await discoverEndpoint({ allowApiFallback: true });
          if (updated) {
            await checkHealth(false);
            if (state.enabled && !warmedUp) warmup();
            return;
          }
        }
        setStatus('err', 'Offline');
        return;
      }
      if (!data || !data.ok) {
        lastHealthOk = false;
        setStatus('warn', 'AI is starting');
        return;
      }
      if (!data.modelAvailable) {
        lastHealthOk = false;
        setStatus('warn', 'AI is not ready');
        return;
      }
      lastHealthOk = true;
      setStatus('ok', 'Online');
    } catch {
      lastHealthOk = false;
      if (allowRediscover && (isTemporaryTunnel(base) || (!lsGet(LS.endpoint) && tunnelDiscoveryUrl()))) {
        const updated = await discoverEndpoint({ allowApiFallback: true });
        if (updated) {
          await checkHealth(false);
          if (state.enabled && !warmedUp) warmup();
          return;
        }
      }
      setStatus('err', 'Offline');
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
        node.body.textContent = assistant.content;
        scrollToBottom();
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
        try { body.context = collectContext(); } catch { /* optional */ }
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
    state.enabled = lsGet(LS.enabled) !== '0';
    state.shareContext = lsGet(LS.shareContext) !== '0';
    state.conversationId = lsGet(LS.conversation) || null;
  }

  function syncAfterAccountChange(nextToken, allowWarmup) {
    lastAccountToken = nextToken || '';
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
        if (event !== 'SIGNED_IN' && event !== 'TOKEN_REFRESHED' && event !== 'SIGNED_OUT') return;
        const nextToken = (session && session.access_token) || '';
        if (event === 'SIGNED_OUT') {
          syncAfterAccountChange('', false);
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
    const delays = [300, 700, 1200, 2000, 3000, 5000];
    if (attempt < delays.length) {
      setTimeout(() => watchAccountAuth(attempt + 1), delays[attempt]);
    }
  }

  function refreshOnResume() {
    if (!state.enabled || (dom && !dom.panel.hidden && lastHealthOk)) return;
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

    window.M2028Assistant = {
      version: VERSION,
      open: openPanel,
      close: closePanel,
      send: sendMessage,
      collectContext,
      accountName,
      accountAccessToken,
      addressName,
      renderMarkdown,
      state,
      setEnabled,
      warmup,
      refreshHealth: checkHealth,
    };

    window.addEventListener('storage', (event) => {
      if (event.key === LS.enabled) {
        setEnabled(event.newValue !== '0');
      }
    });
    window.addEventListener('online', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshOnResume();
    });

    await discoverEndpoint();
    lastAccountToken = await accountAccessToken();
    if (state.enabled) {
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
