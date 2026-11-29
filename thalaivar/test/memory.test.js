'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { openDatabase } = require('../server/db');
const {
  createMemory,
  updateMemory,
  deleteMemory,
  listMemories,
  retrieveMemories,
  normalizeContent,
  tokenize,
  cosine,
  keywordScore,
} = require('../server/memory');

function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thalaivar-memory-'));
  const db = openDatabase(path.join(dir, 'test.db'));
  return {
    db,
    cleanup() {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function fakeProvider() {
  return {
    async embed(text) {
      const value = String(text || '').toLowerCase();
      return [
        value.includes('exam') ? 1 : 0,
        value.includes('study') || value.includes('morning') ? 1 : 0,
        value.includes('gym') ? 1 : 0,
        0.25,
      ];
    },
  };
}

test('normalizeContent and tokenize remove noise', () => {
  assert.equal(normalizeContent('  My   Exam is on March 3.  '), 'my exam is on march 3');
  const tokens = tokenize('I prefer morning study sessions, and the morning is quiet.');
  assert.ok(tokens.includes('morning'));
  assert.ok(tokens.includes('study'));
  assert.ok(!tokens.includes('the'));
  assert.equal(new Set(tokens).size, tokens.length);
});

test('cosine and keywordScore are bounded and useful', () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.equal(cosine([1, 0], [1]), 0);
  assert.ok(keywordScore(['morning', 'study'], 'i prefer morning study sessions') >= 0.99);
  assert.equal(keywordScore(['morning'], 'i prefer evening work'), 0);
});

test('memory creation deduplicates exact and semantically similar facts', async () => {
  const { db, cleanup } = tempDb();
  try {
    const provider = fakeProvider();
    const first = await createMemory({
      db,
      provider,
      content: 'My exam is on March 3.',
      category: 'goal',
    });
    assert.equal(first.duplicate, false);

    const exact = await createMemory({
      db,
      provider,
      content: 'my exam is on march 3',
      category: 'goal',
    });
    assert.equal(exact.duplicate, true);
    assert.equal(exact.memory.id, first.memory.id);

    const similar = await createMemory({
      db,
      provider,
      content: 'Exam is on March 3',
      category: 'goal',
    });
    assert.equal(similar.duplicate, true);
    assert.equal(similar.memory.id, first.memory.id);

    assert.equal(listMemories(db).length, 1);
  } finally {
    cleanup();
  }
});

test('retrieval uses embeddings and falls back to keywords', async () => {
  const { db, cleanup } = tempDb();
  try {
    const provider = fakeProvider();
    await createMemory({
      db,
      provider,
      content: 'I prefer morning study sessions.',
      category: 'preference',
    });
    await createMemory({
      db,
      provider,
      content: 'My gym routine is push pull legs.',
      category: 'routine',
    });

    const semantic = await retrieveMemories({
      db,
      provider,
      query: 'When do I like to study?',
      limit: 5,
    });
    assert.equal(semantic[0].content, 'I prefer morning study sessions.');

    const failingProvider = { async embed() { throw new Error('embeddings offline'); } };
    const keyword = await retrieveMemories({
      db,
      provider: failingProvider,
      query: 'morning study',
      limit: 5,
    });
    assert.equal(keyword[0].content, 'I prefer morning study sessions.');
    assert.ok(keyword.every((entry) => !('embedding' in entry)));
  } finally {
    cleanup();
  }
});

test('update and delete keep the store consistent', async () => {
  const { db, cleanup } = tempDb();
  try {
    const provider = fakeProvider();
    const created = await createMemory({
      db,
      provider,
      content: 'I study in the morning.',
      category: 'routine',
    });

    await createMemory({
      db,
      provider,
      content: 'My gym routine is push pull legs.',
      category: 'routine',
    });

    const updated = await updateMemory({
      db,
      provider,
      id: created.memory.id,
      content: 'I study in the evening.',
      category: 'preference',
    });
    assert.equal(updated.content, 'I study in the evening.');
    assert.equal(updated.category, 'preference');

    await assert.rejects(
      updateMemory({
        db,
        provider,
        id: created.memory.id,
        content: 'My gym routine is push pull legs.',
      }),
      (error) => error.status === 409
    );

    deleteMemory({ db, id: created.memory.id });
    assert.equal(listMemories(db).length, 1);
    assert.throws(
      () => deleteMemory({ db, id: created.memory.id }),
      (error) => error.status === 404
    );
  } finally {
    cleanup();
  }
});
