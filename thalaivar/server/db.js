'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

function now() {
  return Date.now();
}

function newId() {
  return crypto.randomUUID();
}

function clampTitle(value) {
  const title = String(value || 'New conversation').replace(/\s+/g, ' ').trim();
  return (title || 'New conversation').slice(0, 80);
}

function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA journal_size_limit = 1048576;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conversation
      ON messages (conversation_id, created_at);

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      category TEXT NOT NULL,
      source TEXT NOT NULL,
      norm TEXT NOT NULL,
      embedding TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_memories_norm ON memories (norm);
    CREATE INDEX IF NOT EXISTS idx_memories_updated ON memories (updated_at DESC);

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at DESC);
    PRAGMA user_version = 1;
  `);

  const api = {
    raw: db,

    createConversation(title) {
      const id = newId();
      const at = now();
      db.prepare(
        'INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)'
      ).run(id, clampTitle(title), at, at);
      return api.getConversation(id);
    },

    getConversation(id) {
      return db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) || null;
    },

    listConversations(limit = 100) {
      return db.prepare(`
        SELECT c.id, c.title, c.created_at, c.updated_at, COUNT(m.id) AS message_count
        FROM conversations c
        LEFT JOIN messages m ON m.conversation_id = c.id
        GROUP BY c.id
        ORDER BY c.updated_at DESC
        LIMIT ?
      `).all(limit);
    },

    renameConversation(id, title) {
      const result = db.prepare(
        'UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?'
      ).run(clampTitle(title), now(), id);
      return result.changes > 0 ? api.getConversation(id) : null;
    },

    touchConversation(id) {
      db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now(), id);
    },

    deleteConversation(id) {
      return db.prepare('DELETE FROM conversations WHERE id = ?').run(id).changes > 0;
    },

    addMessage({ conversationId, role, content }) {
      const id = newId();
      const at = now();
      db.prepare(
        'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(id, conversationId, role, String(content), at);
      api.touchConversation(conversationId);
      return { id, conversation_id: conversationId, role, content: String(content), created_at: at };
    },

    getMessages(conversationId, limit = 500) {
      return db.prepare(`
        SELECT id, role, content, created_at
        FROM (
          SELECT id, role, content, created_at, rowid AS rid
          FROM messages
          WHERE conversation_id = ?
          ORDER BY created_at DESC, rid DESC
          LIMIT ?
        )
        ORDER BY created_at ASC, rid ASC
      `).all(conversationId, limit);
    },

    getRecentMessages(conversationId, limit = 20) {
      return db.prepare(`
        SELECT id, role, content, created_at
        FROM (
          SELECT id, role, content, created_at, rowid AS rid
          FROM messages
          WHERE conversation_id = ?
          ORDER BY created_at DESC, rid DESC
          LIMIT ?
        )
        ORDER BY created_at ASC, rid ASC
      `).all(conversationId, limit);
    },

    findMemoryByNorm(norm) {
      return db.prepare('SELECT * FROM memories WHERE norm = ? LIMIT 1').get(norm) || null;
    },

    getMemory(id) {
      return db.prepare('SELECT * FROM memories WHERE id = ?').get(id) || null;
    },

    listMemoryRows() {
      return db.prepare('SELECT * FROM memories ORDER BY updated_at DESC').all();
    },

    listMemories() {
      return db.prepare(`
        SELECT id, content, category, source, created_at, updated_at
        FROM memories
        ORDER BY updated_at DESC
      `).all();
    },

    addMemoryRow({ content, category, source, norm, embedding }) {
      const id = newId();
      const at = now();
      db.prepare(`
        INSERT INTO memories (id, content, category, source, norm, embedding, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, content, category, source, norm, embedding, at, at);
      return api.getMemory(id);
    },

    updateMemoryRow(id, { content, category, source, norm, embedding }) {
      const result = db.prepare(`
        UPDATE memories
        SET content = ?, category = ?, source = ?, norm = ?, embedding = ?, updated_at = ?
        WHERE id = ?
      `).run(content, category, source, norm, embedding, now(), id);
      return result.changes > 0 ? api.getMemory(id) : null;
    },

    deleteMemoryRow(id) {
      return db.prepare('DELETE FROM memories WHERE id = ?').run(id).changes > 0;
    },

    logAudit(action, detail = {}) {
      let serialized = '';
      try {
        serialized = JSON.stringify(detail).slice(0, 2000);
      } catch {
        serialized = '{}';
      }
      db.prepare(
        'INSERT INTO audit_log (action, detail, created_at) VALUES (?, ?, ?)'
      ).run(String(action).slice(0, 80), serialized, now());
    },

    listAudit(limit = 50) {
      return db.prepare(
        'SELECT id, action, detail, created_at FROM audit_log ORDER BY id DESC LIMIT ?'
      ).all(limit);
    },

    pruneExpiredData({ chatRetentionDays = 90, auditRetentionDays = chatRetentionDays, maxAuditRows = 500, referenceTime = now() } = {}) {
      const chatCutoff = referenceTime - Math.max(1, Number(chatRetentionDays) || 90) * 86_400_000;
      const auditCutoff = referenceTime - Math.max(1, Number(auditRetentionDays) || 90) * 86_400_000;
      const auditCap = Math.max(50, Number(maxAuditRows) || 500);

      const deletedConversations = db.prepare(
        'DELETE FROM conversations WHERE updated_at < ?'
      ).run(chatCutoff).changes;

      const deletedAuditByAge = db.prepare(
        'DELETE FROM audit_log WHERE created_at < ?'
      ).run(auditCutoff).changes;

      const deletedAuditByCap = db.prepare(
        'DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY id DESC LIMIT ?)'
      ).run(auditCap).changes;

      try {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
        if (deletedConversations > 0) {
          db.exec('VACUUM;');
        }
      } catch {
        // Ignore checkpoint/vacuum errors if another connection holds a lock.
      }

      return {
        deletedConversations,
        deletedAudit: deletedAuditByAge + deletedAuditByCap,
      };
    },

    close() {
      try {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch {
        // Ignore checkpoint errors during shutdown.
      }
      try {
        db.close();
      } catch {
        // Already closed.
      }
    },
  };

  return api;
}

module.exports = { openDatabase };
