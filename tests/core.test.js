'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { getHardwareProfile, resolveInferenceOptions, modelSupportsThinking } = require('../electron/hardware');
const { LocalDatabase } = require('../electron/database');
const {
  estimateTokens,
  stripThinkTags,
  normalizeMemoryPerspective,
  buildContextMessages,
  buildSummaryPrompt,
  buildTitlePrompt,
} = require('../electron/contextManager');

test('hardware profile detects safe limits for 4 GB, 8 GB, and 16 GB RAM', () => {
  const gb = 1024 ** 3;

  const low = getHardwareProfile({
    totalMemoryBytes: 4 * gb,
    freeMemoryBytes: 1.1 * gb,
    cpus: Array.from({ length: 4 }, () => ({ model: 'Dual-Core CPU' })),
  });
  assert.equal(low.tier, 'ultra-light');
  assert.equal(low.recommendedModel, 'gemma3:1b');
  assert.equal(low.numCtx, 2048);
  assert.equal(low.ramStatus, 'critical');

  // Matches user's actual laptop: 7.41 GB usable, 12 logical cores (6 physical)
  const mid = getHardwareProfile({
    totalMemoryBytes: 7.41 * gb,
    freeMemoryBytes: 2.5 * gb,
    cpus: Array.from({ length: 12 }, () => ({ model: 'AMD Ryzen 5 7430U' })),
  });
  assert.equal(mid.tier, 'balanced-8gb');
  assert.equal(mid.recommendedModel, 'qwen3:1.7b');
  assert.equal(mid.numCtx, 4096);
  assert.equal(mid.numThread, 4);
  assert.equal(mid.ramStatus, 'ok');

  const high = getHardwareProfile({
    totalMemoryBytes: 16 * gb,
    freeMemoryBytes: 9.0 * gb,
    cpus: Array.from({ length: 16 }, () => ({ model: 'Modern 8-Core' })),
  });
  assert.equal(high.tier, 'high-ram');
  assert.equal(high.numCtx, 8192);
  assert.equal(high.alternateRecommended, 'llama3.2:3b');

  const eco = resolveInferenceOptions(mid, 'eco');
  assert.equal(eco.numCtx, 2048);
  assert.equal(eco.numThread, 3);

  assert.equal(modelSupportsThinking('qwen3:1.7b'), true);
  assert.equal(modelSupportsThinking('gemma3:1b'), false);
});

test('database persists settings, enforces 50-chat prune while protecting pinned, caps memories at 30', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'backupbuddy-test-'));
  const dbPath = path.join(tmpDir, 'test.db');

  try {
    let db = await new LocalDatabase(dbPath).init();

    // Confirm startWithWindows defaults to OFF per user decision
    const defaults = db.getSettings();
    assert.equal(defaults.startWithWindows, false);
    assert.equal(defaults.selectedModel, 'qwen3:1.7b');
    assert.equal(defaults.maxConversations, 50);

    // Create 3 pinned + 55 unpinned chats
    const pinnedIds = [];
    for (let i = 0; i < 3; i++) {
      const c = db.createConversation(`Pinned ${i + 1}`);
      db.updateConversation(c.id, { pinned: true });
      pinnedIds.push(c.id);
    }
    for (let i = 0; i < 55; i++) {
      db.createConversation(`Chat ${i + 1}`);
    }

    const allAfterAutoPrune = db.listConversations();
    assert.equal(allAfterAutoPrune.length, 53); // 50 unpinned + 3 pinned
    for (const id of pinnedIds) {
      assert.ok(allAfterAutoPrune.some((c) => c.id === id), 'Pinned chat must never be pruned');
    }

    // Add messages, test search & markdown export
    const target = pinnedIds[0];
    db.addMessage(target, 'user', 'Tell me about solar eclipses');
    db.addMessage(target, 'assistant', 'A solar eclipse happens when the Moon passes between Earth and the Sun.');
    const found = db.listConversations('eclipses');
    assert.equal(found.length, 1);
    assert.equal(found[0].id, target);
    const md = db.exportConversation(target, 'md');
    assert.match(md, /solar eclipses/i);

    // Test memory cap of 30 + deduplication + update + delete
    for (let i = 1; i <= 30; i++) {
      db.addMemory(`Fact number ${i}`, 'general');
    }
    // Duplicate should NOT throw or exceed 30
    db.addMemory('fact number 1', 'general');
    assert.equal(db.listMemories().length, 30);

    // 31st unique memory must throw a friendly error
    assert.throws(() => db.addMemory('Fact number 31'), /Memory is full/);

    const firstMem = db.listMemories()[0];
    db.updateMemory(firstMem.id, 'Updated fact');
    assert.ok(db.listMemories().some((m) => m.content === 'Updated fact'));
    db.deleteMemory(firstMem.id);
    assert.equal(db.listMemories().length, 29);

    db.close();

    // Reload from disk to verify atomic persistence
    db = await new LocalDatabase(dbPath).init();
    assert.equal(db.listConversations().length, 53);
    assert.equal(db.listMemories().length, 29);
    assert.equal(db.getMessages(target).length, 2);
    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('contextManager bounds tokens within numCtx, injects memory + summary, triggers rolling summary', () => {
  const longMessages = [];
  for (let i = 1; i <= 24; i++) {
    longMessages.push({
      role: i % 2 === 1 ? 'user' : 'assistant',
      content: `Turn ${i}: ` + 'This is a realistic conversation message about planning a project. '.repeat(4),
    });
  }

  const ctx = buildContextMessages({
    conversation: { summary: 'Earlier we decided to build BackupBuddy.', summarizedCount: 0 },
    messages: longMessages,
    memories: [{ content: 'User name is Habib' }, { content: 'Prefers simple explanations' }],
    numCtx: 4096,
    numPredict: 1024,
    autoSummarize: true,
  });

  assert.equal(ctx.keptCount, 12);
  assert.equal(ctx.droppedMessages.length, 12);
  assert.equal(ctx.needsSummarization, true);
  assert.equal(ctx.hasSummary, true);
  assert.ok(ctx.usedTokens <= ctx.maxPromptTokens, `Expected ${ctx.usedTokens} <= ${ctx.maxPromptTokens}`);

  const sysMsg = ctx.ollamaMessages[0].content;
  assert.match(sysMsg, /You are BackupBuddy/);
  assert.match(sysMsg, /<user_profile>/);
  assert.match(sysMsg, /User name is Habib/);
  assert.match(ctx.ollamaMessages[1].content, /Earlier we decided to build BackupBuddy/);

  const summaryPayload = buildSummaryPrompt('Old summary', ctx.newlyDroppedMessages.slice(0, 3));
  assert.equal(summaryPayload.length, 2);
  const titlePayload = buildTitlePrompt('How do I boil an egg?', 'Place eggs in water and boil for 7 minutes.');
  assert.equal(titlePayload.length, 2);

  assert.equal(stripThinkTags('<think>internal reasoning</think>Final answer'), 'Final answer');
  assert.ok(estimateTokens('Hello world') > 0);
});

test('normalizeMemoryPerspective converts first-person facts into unambiguous third-person user facts', () => {
  assert.equal(normalizeMemoryPerspective('I am Habib'), 'The user is Habib');
  assert.equal(normalizeMemoryPerspective("I'm Habib"), 'The user is Habib');
  assert.equal(normalizeMemoryPerspective('My name is Habib'), "The user's name is Habib");
  assert.equal(normalizeMemoryPerspective('I study Computer Science'), 'The user studies Computer Science');
  assert.equal(normalizeMemoryPerspective('I prefer short answers'), 'The user prefers short answers');
  assert.equal(normalizeMemoryPerspective('Call me Habib'), 'Call the user Habib');
  assert.equal(normalizeMemoryPerspective('The user is Habib'), 'The user is Habib');

  const ctx = buildContextMessages({
    conversation: {},
    messages: [{ role: 'user', content: 'Hi, who are you?' }],
    memories: [{ content: 'I am Habib' }, { content: 'My name is Habib' }],
    numCtx: 4096,
    numPredict: 1024,
  });

  const sysMsg = ctx.ollamaMessages[0].content;
  assert.match(sysMsg, /You are BackupBuddy/);
  assert.match(sysMsg, /<user_profile>/);
  assert.match(sysMsg, /The user is Habib/);
  assert.match(sysMsg, /The user's name is Habib/);
  assert.doesNotMatch(sysMsg, /- I am Habib/);
  assert.doesNotMatch(sysMsg, /- My name is Habib/);
});
