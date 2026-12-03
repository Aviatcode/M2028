'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { loadConfig } = require('./config');
const { openDatabase } = require('./db');
const { createProvider } = require('./providers');
const { HttpError } = require('./errors');
const {
  createMemory,
  updateMemory,
  deleteMemory,
  listMemories,
  retrieveMemories,
} = require('./memory');
const { buildSystemPrompt } = require('./prompt');
const { listTools, executeTool } = require('./tools');
const {
  extractActions,
  stripActionTags,
  isReadOnlyQuery,
  hasActionIntent,
  buildActionRecoveryMessages,
  createActionStreamFilter,
} = require('./actions');

const STATIC_FILES = new Set([
  'index.html',
  'thalaivar.js',
  'thalaivar.css',
  'notes.js',
  'notes.css',
  'sw.js',
  'app.webmanifest',
  'manifest.json',
  'favicon.ico',
  'favicon-32.png',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'leaf-icons.css',
  'stickers.js',
  'ios-share.js',
  'pom-duo.webp',
  'sussurus1.mp3',
  'push.js',
  'reminders-sw.js',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONVERSATION_ID_RE = /^[0-9a-fA-F-]{8,64}$/;

function json(res, status, body) {
  if (res.headersSent) {
    try { res.end(); } catch { /* already closed */ }
    return;
  }
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function sendError(res, error) {
  if (res.headersSent) {
    try { res.end(); } catch { /* already closed */ }
    return;
  }
  const status = error instanceof HttpError ? error.status : 500;
  const code = error instanceof HttpError ? error.code : 'internal';
  if (status >= 500) console.error('[thalaivar]', error);
  const message = error instanceof HttpError
    ? error.message
    : 'Internal server error.';
  json(res, status, { error: message, code });
}

function httpError(status, message, code) {
  return new HttpError(status, message, code);
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        reject(httpError(413, 'Request body is too large.', 'body_too_large'));
        return;
      }
      if (!chunks.length) {
        resolve({});
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        reject(httpError(400, 'Invalid JSON body.', 'invalid_json'));
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        reject(httpError(400, 'JSON body must be an object.', 'invalid_json'));
        return;
      }
      resolve(parsed);
    });

    req.on('error', reject);
  });
}

function jwtExpiryMs(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return 0;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : 0;
  } catch {
    return 0;
  }
}

async function verifySupabaseUser(token, config, cache = new Map()) {
  const supabase = config.supabase;
  if (!supabase || !token || token.length > 8192) return null;
  const allowUser = (email) => Boolean(
    supabase.allowAnyAccount || (email && supabase.allowedEmails && supabase.allowedEmails.has(email))
  );
  const key = crypto.createHash('sha256').update(`${supabase.url}\0${token}`).digest('hex');
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now() && allowUser(cached.user.email)) {
    return cached.user;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${supabase.url}/auth/v1/user`, {
      headers: {
        apikey: supabase.anonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const user = await response.json();
    const email = String(user && user.email || '').trim().toLowerCase();
    if (!user || !user.id || !allowUser(email)) return null;
    const record = { id: user.id || '', email };
    const now = Date.now();
    const expMs = jwtExpiryMs(token);
    const expiresAt = expMs ? Math.min(now + 10 * 60 * 1000, expMs) : now + 10 * 60 * 1000;
    if (expiresAt > now) {
      if (cache.size > 200) cache.clear();
      cache.set(key, { user: record, expiresAt });
    }
    return record;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function isAuthorized(req, config, authCache) {
  if (!config.apiToken && !config.supabase && !config.verifyUserToken) return true;
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) return false;
  if (config.apiToken) {
    const provided = crypto.createHash('sha256').update(token).digest();
    const expected = crypto.createHash('sha256').update(config.apiToken).digest();
    if (crypto.timingSafeEqual(provided, expected)) return true;
  }
  const verifier = config.verifyUserToken
    || (config.supabase ? (value) => verifySupabaseUser(value, config, authCache) : null);
  if (!verifier) return false;
  return Boolean(await verifier(token));
}

function clientKey(req) {
  return req.socket.remoteAddress || 'unknown';
}

function createRateLimiter() {
  const buckets = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.reset <= now) buckets.delete(key);
    }
  }, 300000);
  if (cleanup.unref) cleanup.unref();

  return function limit(key, max, windowMs = 60000) {
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.reset <= now) {
      bucket = { count: 0, reset: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > max) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((bucket.reset - now) / 1000)) };
    }
    return { ok: true };
  };
}

function setCors(req, res, config) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!config.allowedOrigins.has(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
  if (String(req.headers['access-control-request-private-network'] || '').toLowerCase() === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  return true;
}

function polishAssistantReply(text) {
  const raw = stripActionTags(String(text || '').replace(/\r\n/g, '\n'));
  const blocks = [];
  let working = raw.replace(/```[\s\S]*?```/g, (match) => {
    const token = `\u0000CODE${blocks.length}\u0000`;
    blocks.push(match);
    return token;
  });
  working = working
    .replace(/^\s*#{1,6}\s*/gm, '')
    .replace(/[ \t]+#+\s*$/gm, '')
    .replace(/#{2,}/g, '')
    .replace(/^\s*(?:\*{3,}|-{3,}|_{3,})\s*$/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .replace(/\*{2,}/g, '')
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n');
  return working.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => blocks[Number(idx)] || '');
}

function writeEvent(res, event, data) {
  if (res.writableEnded) return false;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function providerErrorMessage(error) {
  if (error && error.code === 'model_missing') {
    return 'The selected model is not installed. Pull it in Ollama or choose another model in Settings.';
  }
  if (error && error.code === 'unreachable') {
    return 'Ollama is not reachable. Start it with "ollama serve" and try again.';
  }
  if (error && error.code === 'timeout') {
    return 'The model took too long to respond. Try a shorter prompt or a smaller model.';
  }
  if (error && error.code === 'empty_response') {
    return 'The model returned an empty response. Try again.';
  }
  return (error && error.message) || 'The model failed to respond.';
}

function serveStatic(req, res, pathname, config) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (pathname !== '/' && !pathname.startsWith('/')) return false;

  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!STATIC_FILES.has(name)) return false;

  const filePath = path.join(config.repoRoot, name);
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;

  const ext = path.extname(name).toLowerCase();
  const type = MIME_TYPES[ext] || 'application/octet-stream';
  const noCache = ['index.html', 'sw.js', 'thalaivar.js', 'thalaivar.css'].includes(name);

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': noCache ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });

  if (req.method === 'HEAD') {
    res.end();
    return true;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      json(res, 500, { error: 'Could not read file.', code: 'static_error' });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
  return true;
}

function createServer({ config, db, provider }) {
  if (!config || !db || !provider) {
    throw new Error('createServer requires config, db, and provider.');
  }

  const rateLimit = createRateLimiter();
  const healthCache = { at: 0, value: null };
  const authCache = new Map();
  const maintenanceIntervalMs = 6 * 60 * 60 * 1000;

  function runMaintenance() {
    const cutoffAt = Date.now();
    for (const [key, entry] of authCache.entries()) {
      if (!entry || entry.expiresAt <= cutoffAt) authCache.delete(key);
    }
    if (typeof db.pruneExpiredData === 'function') {
      try {
        const result = db.pruneExpiredData({ chatRetentionDays: config.chatRetentionDays });
        if (result && (result.deletedConversations > 0 || result.deletedAudit > 0)) {
          db.logAudit('maintenance.prune', result);
        }
      } catch {
        // Maintenance runs best-effort without disrupting requests.
      }
    }
  }

  runMaintenance();
  const maintenanceTimer = setInterval(runMaintenance, maintenanceIntervalMs);
  maintenanceTimer.unref();

  async function getHealth() {
    if (healthCache.value && Date.now() - healthCache.at < 8000) {
      return healthCache.value;
    }
    let value;
    try {
      value = await provider.check();
    } catch (error) {
      value = {
        ok: false,
        provider: config.provider,
        model: config.provider === 'openai' ? config.openai.model : config.ollama.model,
        modelAvailable: false,
        error: error.message,
      };
    }
    healthCache.at = Date.now();
    healthCache.value = value;
    return value;
  }

  async function handleChat(req, res) {
    const chatLimit = rateLimit(`chat:${clientKey(req)}`, config.chatLimitPerMin);
    if (!chatLimit.ok) {
      res.setHeader('Retry-After', String(chatLimit.retryAfter));
      throw httpError(429, 'Too many chat requests. Please wait a moment.', 'rate_limited');
    }

    const body = await readJson(req, config.maxBodyBytes);
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) throw httpError(400, 'A message is required.', 'invalid_message');
    if (message.length > config.maxMessageChars) {
      throw httpError(413, `Message must be ${config.maxMessageChars} characters or fewer.`, 'invalid_message');
    }

    if (body.conversationId != null && (typeof body.conversationId !== 'string' || !CONVERSATION_ID_RE.test(body.conversationId))) {
      throw httpError(400, 'Invalid conversation id.', 'invalid_conversation');
    }

    const selectedModel = await provider.resolveModel(
      typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined
    );

    let conversation = null;
    if (body.conversationId) {
      conversation = db.getConversation(body.conversationId);
      if (!conversation) throw httpError(404, 'Conversation not found.', 'not_found');
    } else {
      conversation = db.createConversation(message.replace(/\s+/g, ' ').slice(0, 60));
    }

    const rememberMatch = message.match(/^(?:please\s+)?remember(?:\s+that|\s*:)?\s+([\s\S]+)$/i);
    let explicitMemory = null;
    if (rememberMatch) {
      const fact = rememberMatch[1].trim();
      if (fact.length >= 3 && fact.length <= 1000) {
        try {
          const saved = await createMemory({
            db,
            provider,
            content: fact,
            category: 'user-note',
            source: 'chat',
          });
          explicitMemory = saved.memory.content;
        } catch (error) {
          console.warn('[thalaivar] could not auto-save memory:', error.message);
        }
      }
    }

    db.addMessage({
      conversationId: conversation.id,
      role: 'user',
      content: message,
    });

    const context = body.context && typeof body.context === 'object' && !Array.isArray(body.context)
      ? body.context
      : null;
    const user = body.user && typeof body.user === 'object' && !Array.isArray(body.user)
      ? body.user
      : null;

    let memories = [];
    if (config.memoryLimit > 0) {
      try {
        memories = await retrieveMemories({
          db,
          provider,
          query: message,
          limit: config.memoryLimit,
        });
      } catch (error) {
        console.warn('[thalaivar] memory retrieval failed:', error.message);
      }
    }

    const history = db.getRecentMessages(conversation.id, config.historyLimit)
      .filter((entry) => entry.role === 'user' || entry.role === 'assistant')
      .map((entry) => ({ role: entry.role, content: entry.content }));

    const systemPrompt = buildSystemPrompt({
      personalityPath: config.personalityPath,
      context,
      memories,
      explicitMemory,
      user,
    });

    const messages = [{ role: 'system', content: systemPrompt }, ...history];

    let closed = false;
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
        controller.abort();
      }
    });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (res.flushHeaders) res.flushHeaders();
    res.write('retry: 3000\n\n');

    writeEvent(res, 'meta', {
      conversationId: conversation.id,
      model: selectedModel,
      memories: memories.length,
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        try { res.write(': ping\n\n'); } catch { /* closed */ }
      }
    }, 15000);
    if (heartbeat.unref) heartbeat.unref();

    let full = '';
    const actionFilter = createActionStreamFilter();
    let streamedVisibleChars = 0;
    try {
      await provider.chat({
        messages,
        model: selectedModel,
        signal: controller.signal,
        onToken: async (delta) => {
          if (closed || res.writableEnded) return;
          full += delta;
          const visible = actionFilter.push(delta);
          if (visible) {
            streamedVisibleChars += visible.length;
            writeEvent(res, 'token', { text: visible });
          }
        },
      });

      if (closed || res.writableEnded) {
        db.logAudit('chat.aborted', { conversationId: conversation.id });
        return;
      }

      const trailingVisible = actionFilter.flush();
      if (trailingVisible) {
        streamedVisibleChars += trailingVisible.length;
        writeEvent(res, 'token', { text: trailingVisible });
      }

      const extracted = extractActions(full);
      let actions = isReadOnlyQuery(message) ? [] : extracted.actions;
      if (!isReadOnlyQuery(message) && !actions.length && hasActionIntent(message)) {
        try {
          let recoveryRaw = '';
          const recoveryMessages = buildActionRecoveryMessages({ message, context });
          const recoveryResult = await provider.chat({
            messages: recoveryMessages,
            model: selectedModel,
            signal: controller.signal,
            options: { temperature: 0.1, num_predict: 160 },
            onToken: async (delta) => {
              recoveryRaw += delta;
            },
          });
          if (!recoveryRaw && recoveryResult && typeof recoveryResult.content === 'string') {
            recoveryRaw = recoveryResult.content;
          } else if (!recoveryRaw && typeof recoveryResult === 'string') {
            recoveryRaw = recoveryResult;
          }
          const recovered = extractActions(recoveryRaw);
          if (recovered.actions.length) {
            actions = recovered.actions;
            db.logAudit('chat.actions.recovered', {
              conversationId: conversation.id,
              count: actions.length,
              types: actions.map((action) => action.type),
            });
          }
        } catch (recoveryError) {
          if (recoveryError && recoveryError.name === 'AbortError') throw recoveryError;
        }
      }
      let cleaned = polishAssistantReply(extracted.cleanedText);
      if (!cleaned && actions.length) {
        cleaned = `Done. ${actions.map((action) => action.label).join('. ')}.`;
        if (!streamedVisibleChars) {
          writeEvent(res, 'token', { text: cleaned });
        }
      }

      const saved = db.addMessage({
        conversationId: conversation.id,
        role: 'assistant',
        content: cleaned,
      });
      if (actions.length) {
        db.logAudit('chat.actions', {
          conversationId: conversation.id,
          count: actions.length,
          types: actions.map((action) => action.type),
        });
        writeEvent(res, 'actions', {
          messageId: saved.id,
          actions,
        });
      }
      db.logAudit('chat.complete', {
        conversationId: conversation.id,
        model: selectedModel,
        chars: full.length,
        memories: memories.length,
        actions: actions.length,
      });
      writeEvent(res, 'done', {
        conversationId: conversation.id,
        messageId: saved.id,
      });
      res.end();
    } catch (error) {
      if (error && error.name === 'AbortError') {
        db.logAudit('chat.aborted', { conversationId: conversation.id });
        return;
      }
      const messageText = providerErrorMessage(error);
      const code = (error && error.code) || 'provider_error';
      db.logAudit('chat.error', {
        conversationId: conversation.id,
        code,
        message: error && error.message ? String(error.message).slice(0, 500) : '',
      });
      if (!closed && !res.writableEnded) {
        writeEvent(res, 'error', { message: messageText, code });
        res.end();
      }
    } finally {
      clearInterval(heartbeat);
    }
  }

  async function handle(req, res) {
    let pathname;
    try {
      const url = new URL(req.url, 'http://localhost');
      pathname = decodeURIComponent(url.pathname);
    } catch {
      throw httpError(400, 'Invalid request URL.', 'invalid_url');
    }

    if (!pathname.startsWith('/api')) {
      if (config.serveStatic && serveStatic(req, res, pathname, config)) return;
      if (pathname === '/' && req.method === 'GET') {
        json(res, 200, {
          service: 'thalaivar',
          message: 'THALAIVAR API is running. Static serving is disabled.',
          health: '/api/health',
        });
        return;
      }
      throw httpError(404, 'Not found.', 'not_found');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');

    if (!setCors(req, res, config)) {
      throw httpError(403, 'Origin is not allowed by THALAIVAR_ALLOWED_ORIGINS.', 'cors_denied');
    }

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
      res.writeHead(204);
      res.end();
      return;
    }

    if (!await isAuthorized(req, config, authCache)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      throw httpError(401, 'Unauthorized. Sign in to M2028 or use the THALAIVAR access code.', 'unauthorized');
    }

    const globalLimit = rateLimit(`api:${clientKey(req)}`, config.rateLimitPerMin);
    if (!globalLimit.ok) {
      res.setHeader('Retry-After', String(globalLimit.retryAfter));
      throw httpError(429, 'Too many requests. Please slow down.', 'rate_limited');
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      const health = await getHealth();
      json(res, 200, {
        ok: Boolean(health.ok),
        service: 'thalaivar',
        version: config.version,
        provider: config.provider,
        model: health.model || (config.provider === 'openai' ? config.openai.model : config.ollama.model),
        modelAvailable: Boolean(health.modelAvailable),
        embedModel: health.embedModel || (config.provider === 'openai' ? config.openai.embedModel : config.ollama.embedModel),
        embedAvailable: Boolean(health.embedAvailable),
        error: health.error || null,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/models') {
      const models = await provider.listModels();
      json(res, 200, {
        provider: config.provider,
        current: config.provider === 'openai' ? config.openai.model : config.ollama.model,
        models,
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/warmup') {
      const warmLimit = rateLimit(`warmup:${clientKey(req)}`, 6);
      if (!warmLimit.ok) {
        res.setHeader('Retry-After', String(warmLimit.retryAfter));
        throw httpError(429, 'Too many warmup requests. Please wait a moment.', 'rate_limited');
      }
      const body = await readJson(req, config.maxBodyBytes);
      const requested = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;
      const result = await provider.warmup(requested);
      json(res, 200, result);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/chat') {
      await handleChat(req, res);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/conversations') {
      json(res, 200, { conversations: db.listConversations(100) });
      return;
    }

    const conversationMatch = pathname.match(/^\/api\/conversations\/([0-9a-fA-F-]{8,64})$/);
    if (conversationMatch) {
      const id = conversationMatch[1];
      const conversation = db.getConversation(id);
      if (!conversation) throw httpError(404, 'Conversation not found.', 'not_found');

      if (req.method === 'GET') {
        json(res, 200, {
          conversation,
          messages: db.getMessages(id, 500),
        });
        return;
      }

      if (req.method === 'PATCH') {
        const body = await readJson(req, config.maxBodyBytes);
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title) throw httpError(400, 'A title is required.', 'invalid_title');
        const updated = db.renameConversation(id, title);
        json(res, 200, { conversation: updated });
        return;
      }

      if (req.method === 'DELETE') {
        db.deleteConversation(id);
        db.logAudit('conversation.delete', { id });
        json(res, 200, { ok: true });
        return;
      }
    }

    if (req.method === 'GET' && pathname === '/api/memories') {
      json(res, 200, { memories: listMemories(db) });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/memories') {
      const body = await readJson(req, config.maxBodyBytes);
      const result = await createMemory({
        db,
        provider,
        content: body.content,
        category: body.category,
        source: 'user',
      });
      json(res, result.duplicate ? 200 : 201, result);
      return;
    }

    const memoryMatch = pathname.match(/^\/api\/memories\/([0-9a-fA-F-]{8,64})$/);
    if (memoryMatch) {
      const id = memoryMatch[1];

      if (req.method === 'PATCH') {
        const body = await readJson(req, config.maxBodyBytes);
        if (body.content === undefined && body.category === undefined) {
          throw httpError(400, 'Nothing to update.', 'invalid_memory');
        }
        const memory = await updateMemory({
          db,
          provider,
          id,
          content: body.content,
          category: body.category,
        });
        json(res, 200, { memory });
        return;
      }

      if (req.method === 'DELETE') {
        deleteMemory({ db, id });
        json(res, 200, { ok: true });
        return;
      }
    }

    if (req.method === 'GET' && pathname === '/api/tools') {
      json(res, 200, { tools: listTools() });
      return;
    }

    const toolMatch = pathname.match(/^\/api\/tools\/([a-z_]{2,40})$/);
    if (toolMatch && req.method === 'POST') {
      const body = await readJson(req, config.maxBodyBytes);
      const result = await executeTool(toolMatch[1], {
        args: body.args,
        confirm: body.confirm === true,
        context: body.context,
        db,
      });
      json(res, 200, { ok: true, result });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/audit') {
      json(res, 200, { entries: db.listAudit(50) });
      return;
    }

    throw httpError(404, 'Not found.', 'not_found');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => sendError(res, error));
  });

  server.on('clientError', (error, socket) => {
    if (socket.writable) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    }
  });

  server.on('close', () => {
    clearInterval(maintenanceTimer);
  });

  server.thalaivar = { config, db, provider };
  return server;
}

function start() {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(`THALAIVAR configuration error: ${error.message}`);
    process.exit(1);
  }

  const db = openDatabase(config.dbPath);
  const provider = createProvider(config);
  const server = createServer({ config, db, provider });

  server.on('error', (error) => {
    if (error && error.code === 'EADDRINUSE') {
      console.error(`THALAIVAR backend is already running on port ${config.port}; this duplicate instance will exit.`);
      process.exit(0);
    }
    console.error(`THALAIVAR backend error: ${error && error.message ? error.message : error}`);
    process.exit(1);
  });

  server.listen(config.port, config.host, () => {
    const origin = `http://${config.host}:${config.port}`;
    console.log(`THALAIVAR backend listening on ${origin}`);
    console.log(`Provider: ${config.provider} | Model: ${config.provider === 'openai' ? config.openai.model : config.ollama.model}`);
    console.log(`Database: ${config.dbPath}`);
    console.log(config.apiToken ? 'API token: required' : 'API token: not set (local only)');
    if (config.supabase) console.log('Supabase sign-in: allowed for configured accounts');
    if (config.serveStatic) console.log(`M2028 app: ${origin}/`);

    provider.check().then((health) => {
      if (health.ok && health.modelAvailable) {
        console.log(`Inference ready: ${health.model}`);
      } else if (health.ok) {
        console.warn(`Inference reachable, but model "${health.model}" is not installed.`);
      } else {
        console.warn(`Inference unavailable: ${health.error}`);
      }
    }).catch(() => {});
  });

  const shutdown = () => {
    console.log('\nShutting down THALAIVAR ...');
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  start();
}

module.exports = { createServer, start };
