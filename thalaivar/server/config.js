'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  if (typeof process.loadEnvFile !== 'function') return;
  try {
    process.loadEnvFile(envPath);
  } catch (error) {
    throw new Error(`Could not read ${envPath}: ${error.message}`);
  }
}

loadDotEnv();

function strEnv(name, fallback = '') {
  const value = process.env[name];
  return value == null ? fallback : String(value).trim();
}

function intEnv(name, fallback, min, max) {
  const raw = strEnv(name, '');
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function boolEnv(name, fallback) {
  const raw = strEnv(name, '');
  if (!raw) return fallback;
  return !/^(0|false|no|off)$/i.test(raw);
}

function urlEnv(name, fallback) {
  const raw = strEnv(name, fallback).replace(/\/+$/, '');
  if (!raw) return '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`${name} must be a valid http(s) URL.`);
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    throw new Error(`${name} must use http or https.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${name} must not contain credentials.`);
  }
  return raw;
}

function parseOrigins(value) {
  const origins = new Set();
  for (const entry of String(value || '').split(',')) {
    const raw = entry.trim();
    if (!raw) continue;
    if (raw === 'null') {
      origins.add('null');
      continue;
    }
    try {
      const parsed = new URL(raw);
      if (/^https?:$/.test(parsed.protocol)) origins.add(parsed.origin);
    } catch {
      throw new Error(`THALAIVAR_ALLOWED_ORIGINS contains an invalid origin: ${raw}`);
    }
  }
  return origins;
}

function loadConfig() {
  const host = strEnv('THALAIVAR_HOST', '127.0.0.1');
  const port = intEnv('THALAIVAR_PORT', 8787, 1, 65535);
  const apiToken = strEnv('THALAIVAR_API_TOKEN', '');
  const provider = strEnv('THALAIVAR_PROVIDER', 'ollama').toLowerCase();
  const isLoopback = ['127.0.0.1', 'localhost', '::1'].includes(host);

  if (!['ollama', 'openai'].includes(provider)) {
    throw new Error('THALAIVAR_PROVIDER must be "ollama" or "openai".');
  }

  if (!isLoopback && !apiToken) {
    throw new Error(
      'Refusing to bind THALAIVAR to a non-loopback address without THALAIVAR_API_TOKEN. ' +
      'Set a long random token before exposing the backend.'
    );
  }

  const personalityPath = path.join(ROOT, 'prompts', 'thalaivar.md');
  if (!fs.existsSync(personalityPath)) {
    throw new Error(`Personality prompt not found at ${personalityPath}.`);
  }

  const defaultOrigins = [
    'https://aviatcode.github.io',
    'http://localhost:8000',
    'http://127.0.0.1:8000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ].join(',');
  const allowedOrigins = parseOrigins(strEnv('THALAIVAR_ALLOWED_ORIGINS', defaultOrigins));
  allowedOrigins.add(`http://127.0.0.1:${port}`);
  allowedOrigins.add(`http://localhost:${port}`);
  if (!['0.0.0.0', '::'].includes(host)) {
    allowedOrigins.add(`http://${host}:${port}`);
    allowedOrigins.add(`https://${host}:${port}`);
  }

  const dbPathRaw = strEnv('THALAIVAR_DB_PATH', './data/thalaivar.db');
  const dbPath = path.isAbsolute(dbPathRaw) ? dbPathRaw : path.resolve(ROOT, dbPathRaw);

  const supabaseUrl = urlEnv('SUPABASE_URL', '');
  const supabaseAnonKey = strEnv('SUPABASE_ANON_KEY', '');
  const rawEmails = strEnv('THALAIVAR_ALLOWED_EMAILS', '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  const allowAnyAccount = rawEmails.includes('*');
  const allowedEmails = new Set(rawEmails.filter((email) => email !== '*'));
  for (const email of allowedEmails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error(`THALAIVAR_ALLOWED_EMAILS contains an invalid email: ${email}`);
    }
  }
  if ((allowAnyAccount || allowedEmails.size > 0) && (!supabaseUrl || !supabaseAnonKey)) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are required when THALAIVAR_ALLOWED_EMAILS is set.');
  }
  const supabase = supabaseUrl && supabaseAnonKey && (allowAnyAccount || allowedEmails.size)
    ? { url: supabaseUrl, anonKey: supabaseAnonKey, allowedEmails, allowAnyAccount }
    : null;

  const openaiBaseUrl = urlEnv('OPENAI_BASE_URL', '');
  const openaiModel = strEnv('OPENAI_MODEL', '');
  if (provider === 'openai') {
    if (!openaiBaseUrl) throw new Error('OPENAI_BASE_URL is required when THALAIVAR_PROVIDER=openai.');
    if (!openaiModel) throw new Error('OPENAI_MODEL is required when THALAIVAR_PROVIDER=openai.');
  }

  const version = require('../package.json').version;

  return {
    version,
    root: ROOT,
    repoRoot: path.resolve(ROOT, '..'),
    host,
    port,
    isLoopback,
    apiToken,
    supabase,
    provider,
    serveStatic: boolEnv('THALAIVAR_SERVE_STATIC', true),
    allowedOrigins,
    dbPath,
    personalityPath,
    maxBodyBytes: intEnv('THALAIVAR_MAX_BODY_BYTES', 256 * 1024, 1024, 2 * 1024 * 1024),
    maxMessageChars: intEnv('THALAIVAR_MAX_MESSAGE_CHARS', 8000, 100, 32000),
    historyLimit: intEnv('THALAIVAR_HISTORY_LIMIT', 12, 1, 100),
    memoryLimit: intEnv('THALAIVAR_MEMORY_LIMIT', 8, 0, 20),
    requestTimeoutMs: intEnv('THALAIVAR_REQUEST_TIMEOUT_MS', 180000, 5000, 600000),
    embedTimeoutMs: intEnv('THALAIVAR_EMBED_TIMEOUT_MS', 20000, 1000, 120000),
    rateLimitPerMin: intEnv('THALAIVAR_RATE_LIMIT_PER_MIN', 60, 1, 1000),
    chatLimitPerMin: intEnv('THALAIVAR_CHAT_LIMIT_PER_MIN', 15, 1, 1000),
    chatRetentionDays: intEnv('THALAIVAR_CHAT_RETENTION_DAYS', 90, 1, 3650),
    ollama: {
      baseUrl: urlEnv('OLLAMA_URL', 'http://127.0.0.1:11434'),
      model: strEnv('OLLAMA_MODEL', 'thalaivar') || 'thalaivar',
      embedModel: strEnv('OLLAMA_EMBED_MODEL', 'nomic-embed-text') || 'nomic-embed-text',
    },
    openai: {
      baseUrl: openaiBaseUrl,
      apiKey: strEnv('OPENAI_API_KEY', ''),
      model: openaiModel,
      embedModel: strEnv('OPENAI_EMBED_MODEL', ''),
    },
  };
}

module.exports = { loadConfig, ROOT };
