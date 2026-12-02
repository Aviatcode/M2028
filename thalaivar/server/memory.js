'use strict';

const { httpError } = require('./errors');

const MAX_CONTENT = 1000;
const DEDUPE_SIMILARITY = 0.93;
const MIN_SIMILARITY = 0.45;
const MIN_KEYWORD_SCORE = 0.34;
const MIN_COMBINED_SCORE = 0.4;

const STOPWORDS = new Set(`
a an and are as at be been but by can could did do does for from had has have he her him his
how i if in into is it its me my no not of on or our out she should so some that the their them
then there these they this to too up us was we were what when where which who why will with you
your yours
`.split(/\s+/).filter(Boolean));

function normalizeContent(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?;:,]+$/, '')
    .toLowerCase();
}

function validateContent(value) {
  const content = String(value || '').replace(/\u0000/g, '').trim();
  if (content.length < 3) {
    throw httpError(400, 'Memory content is too short.', 'invalid_memory');
  }
  if (content.length > MAX_CONTENT) {
    throw httpError(400, `Memory content must be ${MAX_CONTENT} characters or fewer.`, 'invalid_memory');
  }
  return content;
}

function validateCategory(value) {
  const category = String(value || 'general').trim().toLowerCase();
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(category)) {
    throw httpError(400, 'Memory category must be 2-32 lowercase letters, digits, or hyphens.', 'invalid_memory');
  }
  return category;
}

function validateSource(value) {
  const source = String(value || 'user').trim().toLowerCase();
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(source)) return 'user';
  return source;
}

function tokenize(value) {
  const tokens = String(value || '').toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) || [];
  return [...new Set(tokens.filter((token) => token.length > 2 && !STOPWORDS.has(token)))];
}

function safeEmbedding(value) {
  if (!value) return null;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    for (const entry of parsed) {
      if (typeof entry !== 'number' || !Number.isFinite(entry)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  const value = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

function keywordScore(queryTokens, content) {
  if (!queryTokens.length) return 0;
  const contentTokens = new Set(tokenize(content));
  let matches = 0;
  for (const token of queryTokens) {
    if (contentTokens.has(token)) matches += 1;
  }
  let score = matches / queryTokens.length;
  const normalizedQuery = normalizeContent(queryTokens.join(' '));
  if (normalizedQuery.length > 3 && normalizeContent(content).includes(normalizedQuery)) {
    score = Math.min(1, score + 0.3);
  }
  return score;
}

function publicMemory(row) {
  if (!row) return null;
  return {
    id: row.id,
    content: row.content,
    category: row.category,
    source: row.source,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function bestDuplicate({ db, embedding, excludeId }) {
  if (!embedding) return null;
  const rows = db.listMemoryRows();
  let best = null;
  for (const row of rows) {
    if (excludeId && row.id === excludeId) continue;
    const vector = safeEmbedding(row.embedding);
    if (!vector) continue;
    const similarity = cosine(embedding, vector);
    if (similarity >= DEDUPE_SIMILARITY && (!best || similarity > best.similarity)) {
      best = { row, similarity };
    }
  }
  return best ? best.row : null;
}

async function createMemory({ db, provider, content, category, source }) {
  const safeContent = validateContent(content);
  const safeCategory = validateCategory(category);
  const safeSource = validateSource(source);
  const norm = normalizeContent(safeContent);

  const exact = db.findMemoryByNorm(norm);
  if (exact) {
    return { memory: publicMemory(exact), duplicate: true };
  }

  let embedding = null;
  try {
    embedding = await provider.embed(safeContent);
  } catch {
    embedding = null;
  }

  const similar = await bestDuplicate({ db, embedding });
  if (similar) {
    return { memory: publicMemory(similar), duplicate: true };
  }

  const row = db.addMemoryRow({
    content: safeContent,
    category: safeCategory,
    source: safeSource,
    norm,
    embedding: embedding ? JSON.stringify(embedding) : null,
  });
  db.logAudit('memory.create', { id: row.id, category: safeCategory });
  return { memory: publicMemory(row), duplicate: false };
}

async function updateMemory({ db, provider, id, content, category }) {
  const existing = db.getMemory(id);
  if (!existing) throw httpError(404, 'Memory not found.', 'not_found');

  const nextContent = content === undefined ? existing.content : validateContent(content);
  const nextCategory = category === undefined ? existing.category : validateCategory(category);
  const nextNorm = normalizeContent(nextContent);
  const contentChanged = nextContent !== existing.content;

  const exact = db.findMemoryByNorm(nextNorm);
  if (exact && exact.id !== id) {
    throw httpError(409, 'An identical memory already exists.', 'duplicate_memory');
  }

  let embedding = contentChanged ? null : safeEmbedding(existing.embedding);
  if (contentChanged) {
    try {
      embedding = await provider.embed(nextContent);
    } catch {
      embedding = null;
    }
    const similar = await bestDuplicate({ db, embedding, excludeId: id });
    if (similar) {
      throw httpError(409, 'A very similar memory already exists.', 'duplicate_memory');
    }
  }

  const row = db.updateMemoryRow(id, {
    content: nextContent,
    category: nextCategory,
    source: existing.source,
    norm: nextNorm,
    embedding: embedding ? JSON.stringify(embedding) : null,
  });
  db.logAudit('memory.update', { id, category: nextCategory });
  return publicMemory(row);
}

function deleteMemory({ db, id }) {
  const existing = db.getMemory(id);
  if (!existing) throw httpError(404, 'Memory not found.', 'not_found');
  db.deleteMemoryRow(id);
  db.logAudit('memory.delete', { id });
  return true;
}

function listMemories(db) {
  return db.listMemories().map(publicMemory);
}

async function retrieveMemories({ db, provider, query, limit = 8 }) {
  const text = String(query || '').trim();
  if (text.length < 2 || limit <= 0) return [];

  const rows = db.listMemoryRows();
  if (!rows.length) return [];

  const queryTokens = tokenize(text);
  let queryEmbedding = null;
  if (rows.some((row) => Boolean(row.embedding))) {
    try {
      queryEmbedding = await provider.embed(text);
    } catch {
      queryEmbedding = null;
    }
  }

  const scored = [];
  for (const row of rows) {
    const keyword = keywordScore(queryTokens, row.norm || normalizeContent(row.content));
    const vector = queryEmbedding ? safeEmbedding(row.embedding) : null;
    const similarity = vector ? Math.max(0, cosine(queryEmbedding, vector)) : 0;
    const combined = queryEmbedding && similarity > 0
      ? 0.7 * similarity + 0.3 * keyword
      : keyword;

    const relevant = similarity >= MIN_SIMILARITY
      || keyword >= MIN_KEYWORD_SCORE
      || combined >= MIN_COMBINED_SCORE;

    if (relevant) {
      scored.push({
        ...publicMemory(row),
        score: Number(combined.toFixed(4)),
        similarity: Number(similarity.toFixed(4)),
        keyword: Number(keyword.toFixed(4)),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.updated_at - a.updated_at);
  return scored.slice(0, limit);
}

module.exports = {
  createMemory,
  updateMemory,
  deleteMemory,
  listMemories,
  retrieveMemories,
  publicMemory,
  normalizeContent,
  tokenize,
  cosine,
  keywordScore,
};
