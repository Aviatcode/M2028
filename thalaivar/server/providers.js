'use strict';

const fs = require('node:fs');
const { ProviderError } = require('./errors');

const MODEL_NAME = /^[a-zA-Z0-9._:/-]{1,120}$/;

function normalizeModelName(name) {
  const value = String(name || '').trim();
  if (!value) return '';
  return value.includes(':') ? value : `${value}:latest`;
}

function validateModelName(name) {
  const value = String(name || '').trim();
  if (!MODEL_NAME.test(value)) {
    throw new ProviderError('Invalid model name.', { code: 'invalid_model', status: 400 });
  }
  return value;
}

function combinedSignal(signal, timeoutMs) {
  const signals = [];
  if (signal) signals.push(signal);
  if (timeoutMs > 0) signals.push(AbortSignal.timeout(timeoutMs));
  if (!signals.length) return undefined;
  return signals.length === 1 ? signals[0] : AbortSignal.any(signals);
}

function isTimeout(error) {
  return Boolean(error && (error.name === 'TimeoutError' || (error.name === 'AbortError' && /timeout/i.test(String(error.message)))));
}

function isClientAbort(error) {
  return Boolean(error && error.name === 'AbortError' && !isTimeout(error));
}

function mapFetchError(error, label) {
  if (error instanceof ProviderError) return error;
  if (isClientAbort(error)) return error;
  if (isTimeout(error)) {
    return new ProviderError(`${label} timed out.`, { code: 'timeout', status: 504, cause: error });
  }
  return new ProviderError(`Could not reach ${label}.`, { code: 'unreachable', status: 503, cause: error });
}

function validateVector(vector) {
  if (!Array.isArray(vector) || vector.length === 0 || vector.length > 16384) return null;
  for (const value of vector) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  }
  return vector;
}

async function requestJson(url, options, { timeoutMs = 15000, label = 'Provider' } = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      signal: combinedSignal(options && options.signal, timeoutMs),
    });
  } catch (error) {
    throw mapFetchError(error, label);
  }

  const text = await response.text();
  if (!response.ok) {
    let detail = '';
    try {
      const parsed = JSON.parse(text);
      detail = parsed.error || parsed.message || '';
    } catch {
      detail = text.slice(0, 200);
    }
    const code = response.status === 404 ? 'model_missing' : 'provider_error';
    const status = response.status === 404 ? 400 : 502;
    throw new ProviderError(
      `${label} returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
      { code, status }
    );
  }

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new ProviderError(`${label} returned an invalid response.`, {
      code: 'bad_response',
      status: 502,
    });
  }
}

class OllamaProvider {
  constructor(config) {
    this.baseUrl = config.ollama.baseUrl;
    this.model = config.ollama.model;
    this.embedModel = config.ollama.embedModel;
    this.personalityPath = config.personalityPath || '';
    this.requestTimeoutMs = config.requestTimeoutMs;
    this.embedTimeoutMs = config.embedTimeoutMs;
    this._modelCache = null;
  }

  async _tags() {
    const data = await requestJson(`${this.baseUrl}/api/tags`, {}, {
      timeoutMs: 5000,
      label: 'Ollama',
    });
    const names = Array.isArray(data.models)
      ? data.models.map((entry) => String(entry && entry.name ? entry.name : '')).filter(Boolean)
      : [];
    this._modelCache = { at: Date.now(), names };
    return names;
  }

  async _names() {
    if (this._modelCache && Date.now() - this._modelCache.at < 30000) {
      return this._modelCache.names;
    }
    return this._tags();
  }

  async check() {
    try {
      const names = await this._tags();
      const wanted = normalizeModelName(this.model);
      const embed = normalizeModelName(this.embedModel);
      return {
        ok: true,
        provider: 'ollama',
        model: this.model,
        modelAvailable: names.some((name) => normalizeModelName(name) === wanted),
        embedModel: this.embedModel,
        embedAvailable: names.some((name) => normalizeModelName(name) === embed),
        models: names,
      };
    } catch (error) {
      return {
        ok: false,
        provider: 'ollama',
        model: this.model,
        modelAvailable: false,
        embedModel: this.embedModel,
        embedAvailable: false,
        error: error.code === 'unreachable'
          ? 'Ollama is not reachable. Start it with "ollama serve".'
          : error.message,
      };
    }
  }

  async listModels() {
    return this._tags();
  }

  async resolveModel(requested) {
    const candidate = validateModelName(requested || this.model);
    const names = await this._names();
    const normalized = normalizeModelName(candidate);
    if (names.some((name) => normalizeModelName(name) === normalized)) {
      return candidate;
    }
    const available = names.slice(0, 8).join(', ');
    throw new ProviderError(
      `Model "${candidate}" is not installed in Ollama.${available ? ` Installed: ${available}.` : ''}`,
      { code: 'model_missing', status: 400 }
    );
  }

  async warmup(model) {
    const selected = await this.resolveModel(model || this.model);
    let personality = '';
    if (this.personalityPath) {
      try {
        personality = fs.readFileSync(this.personalityPath, 'utf8').trim();
      } catch { /* fallback to generate warmup */ }
    }
    if (personality) {
      await requestJson(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selected,
          messages: [{ role: 'system', content: personality }],
          stream: false,
          keep_alive: '30m',
          options: { num_ctx: 4096, num_predict: 1 },
        }),
      }, { timeoutMs: this.requestTimeoutMs, label: 'Ollama warmup' });
    } else {
      await requestJson(`${this.baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selected,
          prompt: 'warmup',
          stream: false,
          keep_alive: '30m',
          options: { num_ctx: 4096, num_predict: 1 },
        }),
      }, { timeoutMs: this.requestTimeoutMs, label: 'Ollama warmup' });
    }
    return { ok: true, provider: 'ollama', model: selected, loaded: true };
  }

  async chat({ messages, model, onToken, signal, options = {} }) {
    const selected = validateModelName(model || this.model);
    const ollamaOptions = {
      temperature: 0.65,
      top_p: 0.9,
      repeat_penalty: 1.08,
      num_ctx: 4096,
      num_predict: 420,
    };
    if (options && typeof options === 'object') {
      if (Number.isFinite(options.temperature)) ollamaOptions.temperature = options.temperature;
      if (Number.isFinite(options.top_p)) ollamaOptions.top_p = options.top_p;
      if (Number.isFinite(options.num_ctx)) ollamaOptions.num_ctx = options.num_ctx;
      if (Number.isFinite(options.num_predict)) ollamaOptions.num_predict = options.num_predict;
    }
    const body = {
      model: selected,
      messages,
      stream: true,
      keep_alive: '30m',
      options: ollamaOptions,
    };

    let response;
    try {
      response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: combinedSignal(signal, this.requestTimeoutMs),
      });
    } catch (error) {
      throw mapFetchError(error, 'Ollama');
    }

    if (!response.ok) {
      const text = await response.text();
      let detail = '';
      try {
        detail = JSON.parse(text).error || '';
      } catch {
        detail = text.slice(0, 200);
      }
      if (response.status === 404 || /model .* not found/i.test(detail)) {
        throw new ProviderError(
          `Model "${selected}" is not available in Ollama.`,
          { code: 'model_missing', status: 400 }
        );
      }
      throw new ProviderError(
        `Ollama returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
        { code: 'provider_error', status: 502 }
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newline;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line) continue;

          let event;
          try {
            event = JSON.parse(line);
          } catch {
            continue;
          }

          if (event.error) {
            throw new ProviderError(String(event.error), {
              code: 'provider_error',
              status: 502,
            });
          }

          const delta = event.message && typeof event.message.content === 'string'
            ? event.message.content
            : '';
          if (delta) {
            full += delta;
            if (onToken) await onToken(delta);
          }
        }
      }
    } catch (error) {
      if (error instanceof ProviderError || isClientAbort(error)) throw error;
      throw mapFetchError(error, 'Ollama');
    }

    if (!full.trim()) {
      throw new ProviderError('Ollama returned an empty response.', {
        code: 'empty_response',
        status: 502,
      });
    }
    return full;
  }

  async embed(text) {
    const input = String(text || '').slice(0, 4000).trim();
    if (!input) return null;

    try {
      const data = await requestJson(`${this.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.embedModel,
          input,
          keep_alive: '2m',
          options: { num_gpu: 0 },
        }),
      }, { timeoutMs: this.embedTimeoutMs, label: 'Ollama embeddings' });
      const vector = Array.isArray(data.embeddings) ? data.embeddings[0] : null;
      return validateVector(vector);
    } catch (error) {
      if (error.code === 'model_missing' || error.status === 404) {
        try {
          const data = await requestJson(`${this.baseUrl}/api/embeddings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: this.embedModel,
              prompt: input,
              keep_alive: '2m',
              options: { num_gpu: 0 },
            }),
          }, { timeoutMs: this.embedTimeoutMs, label: 'Ollama embeddings' });
          return validateVector(data.embedding);
        } catch (fallbackError) {
          throw fallbackError;
        }
      }
      throw error;
    }
  }
}

class OpenAIProvider {
  constructor(config) {
    this.baseUrl = config.openai.baseUrl;
    this.apiKey = config.openai.apiKey;
    this.model = config.openai.model;
    this.embedModel = config.openai.embedModel;
    this.requestTimeoutMs = config.requestTimeoutMs;
    this.embedTimeoutMs = config.embedTimeoutMs;
    this._modelCache = null;
  }

  _headers(extra = {}) {
    const headers = { ...extra };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    return headers;
  }

  async _models() {
    const data = await requestJson(`${this.baseUrl}/models`, {
      headers: this._headers(),
    }, { timeoutMs: 8000, label: 'Inference provider' });
    const names = Array.isArray(data.data)
      ? data.data.map((entry) => String(entry && entry.id ? entry.id : '')).filter(Boolean)
      : [];
    this._modelCache = { at: Date.now(), names };
    return names;
  }

  async _names() {
    if (this._modelCache && Date.now() - this._modelCache.at < 30000) {
      return this._modelCache.names;
    }
    return this._models();
  }

  async check() {
    try {
      const names = await this._models();
      return {
        ok: true,
        provider: 'openai',
        model: this.model,
        modelAvailable: names.includes(this.model),
        embedModel: this.embedModel,
        embedAvailable: Boolean(this.embedModel),
        models: names,
      };
    } catch (error) {
      return {
        ok: false,
        provider: 'openai',
        model: this.model,
        modelAvailable: false,
        embedModel: this.embedModel,
        embedAvailable: false,
        error: error.message,
      };
    }
  }

  async listModels() {
    return this._models();
  }

  async resolveModel(requested) {
    const candidate = validateModelName(requested || this.model);
    const names = await this._names();
    if (candidate === this.model || names.includes(candidate)) return candidate;
    throw new ProviderError(
      `Model "${candidate}" is not available from the configured provider.`,
      { code: 'model_missing', status: 400 }
    );
  }

  async warmup(model) {
    const selected = await this.resolveModel(model || this.model);
    return { ok: true, provider: 'openai', model: selected, loaded: true };
  }

  async chat({ messages, model, onToken, signal, options = {} }) {
    const selected = validateModelName(model || this.model);
    const temperature = options && Number.isFinite(options.temperature) ? options.temperature : 0.65;
    const maxTokens = options && Number.isFinite(options.num_predict) ? options.num_predict : undefined;
    const payload = {
      model: selected,
      messages,
      stream: true,
      temperature,
    };
    if (maxTokens) payload.max_tokens = maxTokens;
    let response;
    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this._headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
        signal: combinedSignal(signal, this.requestTimeoutMs),
      });
    } catch (error) {
      throw mapFetchError(error, 'Inference provider');
    }

    if (!response.ok) {
      const text = await response.text();
      let detail = '';
      try {
        const parsed = JSON.parse(text);
        detail = parsed.error && parsed.error.message ? parsed.error.message : parsed.error || '';
      } catch {
        detail = text.slice(0, 200);
      }
      throw new ProviderError(
        `Inference provider returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
        { code: 'provider_error', status: 502 }
      );
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await response.json();
      const content = data && data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content
        : '';
      if (!content) {
        throw new ProviderError('The provider returned an empty response.', {
          code: 'empty_response',
          status: 502,
        });
      }
      if (onToken) await onToken(content);
      return content;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);

          for (const line of block.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;

            let event;
            try {
              event = JSON.parse(payload);
            } catch {
              continue;
            }
            const choice = event.choices && event.choices[0];
            const delta = choice && choice.delta && typeof choice.delta.content === 'string'
              ? choice.delta.content
              : '';
            if (delta) {
              full += delta;
              if (onToken) await onToken(delta);
            }
          }
        }
      }
    } catch (error) {
      if (error instanceof ProviderError || isClientAbort(error)) throw error;
      throw mapFetchError(error, 'Inference provider');
    }

    if (!full.trim()) {
      throw new ProviderError('The provider returned an empty response.', {
        code: 'empty_response',
        status: 502,
      });
    }
    return full;
  }

  async embed(text) {
    if (!this.embedModel) return null;
    const input = String(text || '').slice(0, 4000).trim();
    if (!input) return null;
    const data = await requestJson(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: this._headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ model: this.embedModel, input }),
    }, { timeoutMs: this.embedTimeoutMs, label: 'Inference provider' });
    const vector = data && Array.isArray(data.data) && data.data[0] ? data.data[0].embedding : null;
    return validateVector(vector);
  }
}

function createProvider(config) {
  return config.provider === 'openai'
    ? new OpenAIProvider(config)
    : new OllamaProvider(config);
}

module.exports = {
  createProvider,
  OllamaProvider,
  OpenAIProvider,
  normalizeModelName,
};
