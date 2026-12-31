'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const initSqlJs = require('sql.js');

const DEFAULT_SETTINGS = {
  selectedModel: 'qwen3:1.7b',
  maxConversations: 50,
  maxMessagesPerConversation: 100,
  maxMemories: 30,
  autoSummarize: true,
  safetyPreset: 'auto',
  thinkMode: false,
  theme: 'dark',
  startWithWindows: false,
  minimizeToTray: false,
};

function makeId(prefix = '') {
  return `${prefix}${crypto.randomUUID()}`;
}

function resolveWasmPath() {
  const candidates = [];
  try {
    candidates.push(require.resolve('sql.js/dist/sql-wasm.wasm'));
  } catch {
    // ignore
  }
  if (process.resourcesPath) {
    candidates.push(
      path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
    );
  }
  candidates.push(path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'));

  for (const candidate of candidates) {
    const unpacked = candidate.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
    if (fs.existsSync(unpacked)) return unpacked;
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not locate sql-wasm.wasm for local SQLite storage.');
}

class LocalDatabase {
  constructor(dbPath) {
    this.dbPath = dbPath;
    this.db = null;
    this.closed = false;
  }

  async init() {
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });

    const wasmBinary = fs.readFileSync(resolveWasmPath());
    const SQL = await initSqlJs({ wasmBinary });

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.db.run('PRAGMA foreign_keys = ON;');
    this._createSchema();
    this._seedDefaultSettings();
    this.save();
    return this;
  }

  _createSchema() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        model TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        summary TEXT NOT NULL DEFAULT '',
        summarized_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        thinking TEXT NOT NULL DEFAULT '',
        token_estimate INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conv_created
        ON messages (conversation_id, created_at);

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        content TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  _seedDefaultSettings() {
    const stmt = this.db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    try {
      for (const [key, val] of Object.entries(DEFAULT_SETTINGS)) {
        stmt.run([key, JSON.stringify(val)]);
      }
    } finally {
      stmt.free();
    }
  }

  save() {
    if (!this.db || this.closed) return;
    const data = this.db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbPath);
  }

  close() {
    if (this.db && !this.closed) {
      this.save();
      this.db.close();
      this.closed = true;
    }
  }

  _all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    const rows = [];
    try {
      stmt.bind(params);
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
    } finally {
      stmt.free();
    }
    return rows;
  }

  _get(sql, params = []) {
    const rows = this._all(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  _run(sql, params = []) {
    this.db.run(sql, params);
  }

  // ---- Settings ----
  getSettings() {
    const rows = this._all('SELECT key, value FROM settings');
    const result = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      try {
        result[row.key] = JSON.parse(row.value);
      } catch {
        result[row.key] = row.value;
      }
    }
    return result;
  }

  updateSettings(partial = {}) {
    const allowed = Object.keys(DEFAULT_SETTINGS);
    for (const [key, val] of Object.entries(partial)) {
      if (!allowed.includes(key)) continue;
      this._run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
        key,
        JSON.stringify(val),
      ]);
    }
    const updated = this.getSettings();
    if (typeof partial.maxConversations === 'number' && partial.maxConversations > 0) {
      this.pruneConversations(partial.maxConversations);
    }
    this.save();
    return updated;
  }

  // ---- Conversations ----
  _normalizeConversation(row) {
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      model: row.model,
      pinned: Boolean(row.pinned),
      summary: row.summary || '',
      summarizedCount: Number(row.summarized_count || 0),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      messageCount: typeof row.message_count === 'number' ? row.message_count : Number(row.message_count || 0),
    };
  }

  listConversations(searchQuery = '') {
    const q = String(searchQuery || '').trim().toLowerCase();
    let rows;
    if (!q) {
      rows = this._all(`
        SELECT c.*, COUNT(m.id) AS message_count
        FROM conversations c
        LEFT JOIN messages m ON m.conversation_id = c.id
        GROUP BY c.id
        ORDER BY c.pinned DESC, c.updated_at DESC
      `);
    } else {
      const like = `%${q}%`;
      rows = this._all(
        `
        SELECT DISTINCT c.*, (SELECT COUNT(*) FROM messages m2 WHERE m2.conversation_id = c.id) AS message_count
        FROM conversations c
        LEFT JOIN messages m ON m.conversation_id = c.id
        WHERE LOWER(c.title) LIKE ? OR LOWER(m.content) LIKE ?
        ORDER BY c.pinned DESC, c.updated_at DESC
        `,
        [like, like]
      );
    }
    return rows.map((r) => this._normalizeConversation(r));
  }

  getConversation(id) {
    const row = this._get(
      `
      SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
      FROM conversations c
      WHERE c.id = ?
      `,
      [id]
    );
    return this._normalizeConversation(row);
  }

  createConversation(title = 'New Chat', model = null) {
    const settings = this.getSettings();
    const id = makeId('conv_');
    const now = Date.now();
    const selectedModel = model || settings.selectedModel || 'qwen3:1.7b';

    this._run(
      `INSERT INTO conversations (id, title, model, pinned, summary, summarized_count, created_at, updated_at)
       VALUES (?, ?, ?, 0, '', 0, ?, ?)`,
      [id, String(title || 'New Chat').trim().slice(0, 120), selectedModel, now, now]
    );

    if (settings.maxConversations > 0) {
      this.pruneConversations(settings.maxConversations);
    }

    this.save();
    return this.getConversation(id);
  }

  updateConversation(id, patch = {}) {
    const existing = this.getConversation(id);
    if (!existing) return null;

    const fields = [];
    const params = [];

    if (typeof patch.title === 'string') {
      fields.push('title = ?');
      params.push(patch.title.trim().slice(0, 120) || 'New Chat');
    }
    if (typeof patch.model === 'string' && patch.model.trim()) {
      fields.push('model = ?');
      params.push(patch.model.trim());
    }
    if (typeof patch.pinned === 'boolean') {
      fields.push('pinned = ?');
      params.push(patch.pinned ? 1 : 0);
    }
    if (typeof patch.summary === 'string') {
      fields.push('summary = ?');
      params.push(patch.summary);
    }
    if (typeof patch.summarizedCount === 'number') {
      fields.push('summarized_count = ?');
      params.push(Math.max(0, Math.floor(patch.summarizedCount)));
    }
    if (patch.touchUpdatedAt !== false) {
      fields.push('updated_at = ?');
      params.push(Date.now());
    }

    if (fields.length === 0) return existing;
    params.push(id);
    this._run(`UPDATE conversations SET ${fields.join(', ')} WHERE id = ?`, params);
    this.save();
    return this.getConversation(id);
  }

  deleteConversation(id) {
    this._run('DELETE FROM messages WHERE conversation_id = ?', [id]);
    this._run('DELETE FROM conversations WHERE id = ?', [id]);
    this.save();
    return true;
  }

  /**
   * Prune oldest unpinned conversations so unpinned count <= maxUnpinned.
   * Pinned conversations are always preserved.
   */
  pruneConversations(maxUnpinned) {
    const limit = Number(maxUnpinned);
    if (!Number.isFinite(limit) || limit <= 0) return 0;

    const unpinned = this._all(
      'SELECT id FROM conversations WHERE pinned = 0 ORDER BY updated_at DESC, rowid DESC'
    );
    if (unpinned.length <= limit) return 0;

    const toDelete = unpinned.slice(limit).map((r) => r.id);
    for (const id of toDelete) {
      this._run('DELETE FROM messages WHERE conversation_id = ?', [id]);
      this._run('DELETE FROM conversations WHERE id = ?', [id]);
    }
    this.save();
    return toDelete.length;
  }

  // ---- Messages ----
  _normalizeMessage(row) {
    return {
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      thinking: row.thinking || '',
      tokenEstimate: Number(row.token_estimate || 0),
      createdAt: Number(row.created_at),
    };
  }

  getMessages(conversationId) {
    const rows = this._all(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC',
      [conversationId]
    );
    return rows.map((r) => this._normalizeMessage(r));
  }

  addMessage(conversationId, role, content, thinking = '', tokenEstimate = 0) {
    const settings = this.getSettings();
    const id = makeId('msg_');
    const now = Date.now();
    const safeTokenEst = tokenEstimate || Math.ceil(String(content || '').length / 3.8);

    this._run(
      `INSERT INTO messages (id, conversation_id, role, content, thinking, token_estimate, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, conversationId, role, String(content || ''), String(thinking || ''), safeTokenEst, now]
    );

    this._run('UPDATE conversations SET updated_at = ? WHERE id = ?', [now, conversationId]);

    // Enforce max messages per conversation cleanly
    const maxMsgs = Number(settings.maxMessagesPerConversation || 100);
    if (maxMsgs > 0) {
      const msgIds = this._all(
        'SELECT id FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC',
        [conversationId]
      );
      if (msgIds.length > maxMsgs) {
        const overflow = msgIds.slice(0, msgIds.length - maxMsgs);
        for (const row of overflow) {
          this._run('DELETE FROM messages WHERE id = ?', [row.id]);
        }
        const conv = this.getConversation(conversationId);
        if (conv && conv.summarizedCount > 0) {
          const nextCount = Math.max(0, conv.summarizedCount - overflow.length);
          this._run('UPDATE conversations SET summarized_count = ? WHERE id = ?', [
            nextCount,
            conversationId,
          ]);
        }
      }
    }

    this.save();
    const row = this._get('SELECT * FROM messages WHERE id = ?', [id]);
    return this._normalizeMessage(row);
  }

  deleteMessagesFrom(conversationId, messageId) {
    const msgs = this._all(
      'SELECT id FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC',
      [conversationId]
    );
    const idx = msgs.findIndex((m) => m.id === messageId);
    if (idx === -1) return 0;

    const toDelete = msgs.slice(idx);
    for (const row of toDelete) {
      this._run('DELETE FROM messages WHERE id = ?', [row.id]);
    }
    const conv = this.getConversation(conversationId);
    if (conv && conv.summarizedCount > idx) {
      this._run('UPDATE conversations SET summarized_count = ?, summary = ? WHERE id = ?', [
        0,
        '',
        conversationId,
      ]);
    }
    this.save();
    return toDelete.length;
  }

  // ---- Memories ----
  _normalizeMemory(row) {
    return {
      id: row.id,
      content: row.content,
      category: row.category || 'general',
      createdAt: Number(row.created_at),
    };
  }

  listMemories() {
    const rows = this._all('SELECT * FROM memories ORDER BY created_at DESC, rowid DESC');
    return rows.map((r) => this._normalizeMemory(r));
  }

  addMemory(content, category = 'general') {
    const clean = String(content || '').trim().replace(/\s+/g, ' ').slice(0, 280);
    if (!clean) throw new Error('Memory text cannot be empty.');

    const dup = this._get('SELECT * FROM memories WHERE LOWER(content) = LOWER(?)', [clean]);
    if (dup) return this._normalizeMemory(dup);

    const settings = this.getSettings();
    const maxMemories = Number(settings.maxMemories || 30);
    const existing = this._all('SELECT id FROM memories ORDER BY created_at DESC, rowid DESC');
    if (maxMemories > 0 && existing.length >= maxMemories) {
      throw new Error(`Memory is full (${maxMemories}/${maxMemories}). Remove an older fact to add a new one.`);
    }

    const id = makeId('mem_');
    const now = Date.now();
    this._run('INSERT INTO memories (id, content, category, created_at) VALUES (?, ?, ?, ?)', [
      id,
      clean,
      String(category || 'general').trim().slice(0, 40),
      now,
    ]);
    this.save();
    return this._normalizeMemory(this._get('SELECT * FROM memories WHERE id = ?', [id]));
  }

  updateMemory(id, content, category) {
    const existing = this._get('SELECT * FROM memories WHERE id = ?', [id]);
    if (!existing) return null;
    const clean = String(content !== undefined ? content : existing.content)
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 280);
    if (!clean) throw new Error('Memory text cannot be empty.');
    const cat = String(category !== undefined ? category : existing.category).trim().slice(0, 40);
    this._run('UPDATE memories SET content = ?, category = ? WHERE id = ?', [clean, cat, id]);
    this.save();
    return this._normalizeMemory(this._get('SELECT * FROM memories WHERE id = ?', [id]));
  }

  deleteMemory(id) {
    this._run('DELETE FROM memories WHERE id = ?', [id]);
    this.save();
    return true;
  }

  clearMemories() {
    this._run('DELETE FROM memories');
    this.save();
    return true;
  }

  // ---- Export ----
  exportConversation(conversationId, format = 'md') {
    const conv = this.getConversation(conversationId);
    if (!conv) return null;
    const messages = this.getMessages(conversationId);
    const exportedAt = new Date().toLocaleString();

    if (format === 'txt') {
      const lines = [
        `${conv.title}`,
        `Model: ${conv.model} | Exported: ${exportedAt}`,
        '='.repeat(56),
        '',
      ];
      for (const m of messages) {
        const who = m.role === 'user' ? 'You' : 'BackupBuddy';
        lines.push(`[${who}]`);
        lines.push(m.content);
        lines.push('');
      }
      return lines.join('\n');
    }

    const lines = [
      `# ${conv.title}`,
      '',
      `*BackupBuddy Offline Chat · Model: \`${conv.model}\` · Exported: ${exportedAt}*`,
      '',
      '---',
      '',
    ];
    for (const m of messages) {
      const who = m.role === 'user' ? '### You' : '### BackupBuddy';
      lines.push(who);
      lines.push('');
      lines.push(m.content);
      lines.push('');
    }
    return lines.join('\n');
  }

  exportAllConversations() {
    const conversations = this.listConversations();
    const memories = this.listMemories();
    return {
      app: 'BackupBuddy',
      exportedAt: new Date().toISOString(),
      memories,
      conversations: conversations.map((c) => ({
        ...c,
        messages: this.getMessages(c.id),
      })),
    };
  }
}

module.exports = {
  LocalDatabase,
  DEFAULT_SETTINGS,
};
