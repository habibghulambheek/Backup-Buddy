'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app, BrowserWindow, ipcMain, Tray, Menu, dialog, shell, nativeImage, protocol, session } = require('electron');

const { getHardwareProfile, resolveInferenceOptions, modelSupportsThinking } = require('./hardware');
const { LocalDatabase } = require('./database');
const { OllamaManager } = require('./ollamaManager');
const {
  getWhisperAssetsRoot,
  resolveWhisperProtocolPath,
  verifyBundledWhisperAssets,
} = require('./whisperAssets');
const {
  buildContextMessages,
  buildSummaryPrompt,
  buildTitlePrompt,
  stripThinkTags,
} = require('./contextManager');

let mainWindow = null;
let tray = null;
let db = null;
let ollama = null;
let isQuitting = false;
let currentStreamConvId = null;

function sendEvent(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function getIconPath(ext = 'ico') {
  return path.join(__dirname, '..', 'assets', `icon.${ext}`);
}

function applyStartWithWindows(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath,
    });
  } catch {
    // Non-fatal in dev mode
  }
}

function createTray() {
  if (tray) return;
  const pngPath = getIconPath('png');
  const icon = fs.existsSync(pngPath)
    ? nativeImage.createFromPath(pngPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('BackupBuddy — 100% Offline AI');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open BackupBuddy',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Free RAM Now',
      click: async () => {
        sendEvent('voice:unload', { reason: 'tray-free-ram' });
        if (ollama && db) {
          const settings = db.getSettings();
          await ollama.unloadModel(settings.selectedModel);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit BackupBuddy',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  const icoPath = getIconPath('ico');
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 880,
    minHeight: 600,
    title: 'BackupBuddy',
    icon: fs.existsSync(icoPath) ? icoPath : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#0b1120',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && db) {
      const settings = db.getSettings();
      if (settings.minimizeToTray) {
        event.preventDefault();
        mainWindow.hide();
        createTray();
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Prevent external navigation; open external links safely in system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

async function maybeSummarizeAndTitle({ conversationId, model, contextInfo, inferenceOptions }) {
  try {
    const conv = db.getConversation(conversationId);
    if (!conv) return;

    const msgs = db.getMessages(conversationId);

    // 1. Auto-title after the first exchange
    if (conv.title === 'New Chat' && msgs.length >= 2) {
      const firstUser = msgs.find((m) => m.role === 'user');
      const firstAssistant = msgs.find((m) => m.role === 'assistant');
      if (firstUser && firstAssistant) {
        const rawTitle = await ollama.runOneShot({
          model,
          messages: buildTitlePrompt(firstUser.content, firstAssistant.content),
          numPredict: 24,
          numCtx: Math.min(2048, inferenceOptions.numCtx),
          numThread: inferenceOptions.numThread,
        });
        const cleanTitle = stripThinkTags(rawTitle)
          .replace(/^["'`]+|["'`]+$/g, '')
          .replace(/[.!?]+$/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60);
        const fallbackTitle = firstUser.content.trim().replace(/\s+/g, ' ').slice(0, 42);
        const finalTitle = cleanTitle || fallbackTitle || 'New Chat';
        const updated = db.updateConversation(conversationId, {
          title: finalTitle,
          touchUpdatedAt: false,
        });
        sendEvent('chat:conversation-updated', updated);
      }
    }

    // 2. Rolling summary when older turns overflow the recent window
    if (contextInfo && contextInfo.needsSummarization && contextInfo.newlyDroppedMessages.length > 0) {
      const summaryPrompt = buildSummaryPrompt(conv.summary, contextInfo.newlyDroppedMessages);
      const rawSummary = await ollama.runOneShot({
        model,
        messages: summaryPrompt,
        numPredict: 220,
        numCtx: Math.min(2048, inferenceOptions.numCtx),
        numThread: inferenceOptions.numThread,
      });
      const cleanSummary = stripThinkTags(rawSummary).trim();
      if (cleanSummary) {
        const newCount = contextInfo.droppedMessages.length;
        const updated = db.updateConversation(conversationId, {
          summary: cleanSummary,
          summarizedCount: newCount,
          touchUpdatedAt: false,
        });
        sendEvent('chat:conversation-updated', updated);
      }
    }
  } catch {
    // Background housekeeping must never crash chat
  }
}

async function runGeneration({ conversationId, model, thinkMode }) {
  const settings = db.getSettings();
  const hardware = getHardwareProfile();
  const inference = resolveInferenceOptions(hardware, settings.safetyPreset);
  const conv = db.getConversation(conversationId);
  if (!conv) throw new Error('Conversation not found.');

  const allMessages = db.getMessages(conversationId);
  const memories = db.listMemories();
  const activeModel = model || conv.model || settings.selectedModel;

  const contextInfo = buildContextMessages({
    conversation: conv,
    messages: allMessages,
    memories,
    numCtx: inference.numCtx,
    numPredict: inference.numPredict,
    autoSummarize: settings.autoSummarize,
  });

  const supportsThink = modelSupportsThinking(activeModel);
  const effectiveThink = supportsThink ? Boolean(thinkMode) : undefined;
  currentStreamConvId = conversationId;

  const tempId = `streaming_${Date.now()}`;
  let finalResult = { content: '', thinking: '', aborted: false };

  try {
    finalResult = await ollama.streamChat({
      model: activeModel,
      messages: contextInfo.ollamaMessages,
      think: effectiveThink,
      keepAlive: inference.keepAlive,
      options: {
        numCtx: inference.numCtx,
        numThread: inference.numThread,
        numPredict: inference.numPredict,
        temperature: 0.7,
      },
      onChunk: (chunk) => {
        sendEvent('chat:stream-chunk', {
          conversationId,
          tempId,
          deltaContent: chunk.deltaContent,
          deltaThinking: chunk.deltaThinking,
          content: chunk.content,
          thinking: chunk.thinking,
        });
      },
    });

    const cleanedContent = stripThinkTags(finalResult.content) || finalResult.content;
    const savedMsg = db.addMessage(
      conversationId,
      'assistant',
      cleanedContent || (finalResult.aborted ? '*(Stopped)*' : '*(No response generated)*'),
      finalResult.thinking || ''
    );

    const updatedConv = db.getConversation(conversationId);
    const updatedMessages = db.getMessages(conversationId);
    const updatedContext = buildContextMessages({
      conversation: updatedConv,
      messages: updatedMessages,
      memories,
      numCtx: inference.numCtx,
      numPredict: inference.numPredict,
      autoSummarize: settings.autoSummarize,
    });

    sendEvent('chat:stream-done', {
      conversationId,
      tempId,
      message: savedMsg,
      aborted: finalResult.aborted,
      conversation: updatedConv,
      contextUsage: {
        usedTokens: updatedContext.usedTokens,
        maxPromptTokens: updatedContext.maxPromptTokens,
        maxTokens: updatedContext.maxTokens,
        usagePercent: updatedContext.usagePercent,
        hasSummary: updatedContext.hasSummary,
        keptCount: updatedContext.keptCount,
      },
      hardware: getHardwareProfile(),
    });

    // Run lightweight title/summary updates asynchronously after reply finishes
    if (!finalResult.aborted && cleanedContent) {
      setTimeout(() => {
        maybeSummarizeAndTitle({
          conversationId,
          model: activeModel,
          contextInfo: updatedContext,
          inferenceOptions: inference,
        });
      }, 80);
    }

    return { ok: true, message: savedMsg };
  } catch (err) {
    sendEvent('chat:stream-error', {
      conversationId,
      tempId,
      error: err.message || 'Failed to generate reply from Ollama.',
    });
    return { ok: false, error: err.message };
  } finally {
    if (currentStreamConvId === conversationId) {
      currentStreamConvId = null;
    }
  }
}

function registerIpcHandlers() {
  ipcMain.handle('app:init', async () => {
    const hardware = getHardwareProfile();
    const settings = db.getSettings();
    const engine = await ollama.ensureRunning();
    const installedModels = engine.running ? await ollama.listModels() : [];

    // Ensure selectedModel matches an installed model if default isn't present
    let effectiveSettings = settings;
    if (
      installedModels.length > 0 &&
      !installedModels.some((m) => m.name === settings.selectedModel)
    ) {
      const preferred =
        installedModels.find((m) => m.name === hardware.recommendedModel) || installedModels[0];
      effectiveSettings = db.updateSettings({ selectedModel: preferred.name });
    }

    if (effectiveSettings.minimizeToTray) {
      createTray();
    }

    const conversations = db.listConversations();
    const memories = db.listMemories();

    return {
      appName: 'BackupBuddy',
      version: app.getVersion(),
      hardware,
      engine,
      installedModels,
      settings: effectiveSettings,
      conversations,
      memories,
    };
  });

  ipcMain.handle('hardware:stats', () => getHardwareProfile());

  ipcMain.handle('engine:status', async () => {
    const running = await ollama.isRunning();
    const installed = running || Boolean(ollama.findOllamaBinary());
    const installedModels = running ? await ollama.listModels() : [];
    return {
      running,
      installed,
      installedModels,
      bundledInstallerPath: ollama.findBundledInstaller(),
    };
  });

  ipcMain.handle('engine:start', async () => {
    const status = await ollama.ensureRunning();
    const installedModels = status.running ? await ollama.listModels() : [];
    const payload = { ...status, installedModels };
    sendEvent('engine:status-changed', payload);
    return payload;
  });

  ipcMain.handle('engine:install-ollama', async () => {
    const bundled = ollama.findBundledInstaller();
    if (bundled) {
      spawn(bundled, [], { detached: true, stdio: 'ignore' }).unref();
      return { ok: true, mode: 'bundled', path: bundled };
    }
    await shell.openExternal('https://ollama.com/download/windows');
    return { ok: true, mode: 'browser' };
  });

  ipcMain.handle('engine:unload-ram', async (_event, modelName) => {
    sendEvent('voice:unload', { reason: 'user-free-ram' });
    const settings = db.getSettings();
    const ok = await ollama.unloadModel(modelName || settings.selectedModel);
    return { ok, hardware: getHardwareProfile() };
  });

  // ---- Offline Voice (Whisper tiny.en WASM) ----
  ipcMain.handle('voice:status', () => {
    const root = getWhisperAssetsRoot({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      baseDir: path.join(__dirname, '..'),
    });
    const info = verifyBundledWhisperAssets(root);
    return { ready: info.ok, modelId: info.modelId, missing: info.missing };
  });

  ipcMain.handle('voice:open-mic-settings', async () => {
    if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:privacy-microphone');
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle('engine:pull-model', async (_event, modelName) => {
    try {
      const result = await ollama.pullModel(modelName, (progress) => {
        sendEvent('engine:pull-progress', progress);
      });
      const installedModels = await ollama.listModels();
      return { ...result, installedModels };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { ok: false, cancelled: true };
      }
      return { ok: false, error: err.message || 'Download failed.' };
    }
  });

  ipcMain.handle('engine:cancel-pull', () => {
    ollama.cancelPull();
    return { ok: true };
  });

  // ---- Chats ----
  ipcMain.handle('chat:list', (_event, searchQuery) => db.listConversations(searchQuery));

  ipcMain.handle('chat:create', (_event, { title, model } = {}) => {
    const conv = db.createConversation(title, model);
    return { conversation: conv, conversations: db.listConversations() };
  });

  ipcMain.handle('chat:get', (_event, conversationId) => {
    const conversation = db.getConversation(conversationId);
    if (!conversation) return null;
    const messages = db.getMessages(conversationId);
    const settings = db.getSettings();
    const hardware = getHardwareProfile();
    const inference = resolveInferenceOptions(hardware, settings.safetyPreset);
    const memories = db.listMemories();
    const ctx = buildContextMessages({
      conversation,
      messages,
      memories,
      numCtx: inference.numCtx,
      numPredict: inference.numPredict,
      autoSummarize: settings.autoSummarize,
    });
    return {
      conversation,
      messages,
      contextUsage: {
        usedTokens: ctx.usedTokens,
        maxPromptTokens: ctx.maxPromptTokens,
        maxTokens: ctx.maxTokens,
        usagePercent: ctx.usagePercent,
        hasSummary: ctx.hasSummary,
        keptCount: ctx.keptCount,
      },
    };
  });

  ipcMain.handle('chat:update', (_event, { conversationId, patch }) => {
    const updated = db.updateConversation(conversationId, patch);
    return { conversation: updated, conversations: db.listConversations() };
  });

  ipcMain.handle('chat:delete', (_event, conversationId) => {
    if (currentStreamConvId === conversationId) {
      ollama.stopGeneration();
    }
    db.deleteConversation(conversationId);
    return { ok: true, conversations: db.listConversations() };
  });

  ipcMain.handle('chat:send', async (_event, { conversationId, content, model, thinkMode }) => {
    const trimmed = String(content || '').trim();
    if (!trimmed) return { ok: false, error: 'Message cannot be empty.' };

    const settings = db.getSettings();
    let convId = conversationId;
    if (!convId || !db.getConversation(convId)) {
      const created = db.createConversation('New Chat', model || settings.selectedModel);
      convId = created.id;
    }

    // Friendly built-in slash command: /remember <fact>
    const rememberMatch = trimmed.match(/^\/remember\s+(.+)$/i);
    if (rememberMatch) {
      const fact = rememberMatch[1].trim();
      const userMsg = db.addMessage(convId, 'user', trimmed);
      let replyText;
      try {
        db.addMemory(fact, 'personal');
        sendEvent('memory:updated', db.listMemories());
        replyText = `Got it! I saved this to **My Memory** and will keep it in mind across your chats:\n\n> ${fact}`;
      } catch (err) {
        replyText = `I couldn't save that memory: ${err.message}`;
      }
      const botMsg = db.addMessage(convId, 'assistant', replyText);
      const conv = db.getConversation(convId);
      if (conv.title === 'New Chat') {
        db.updateConversation(convId, { title: 'Saved Memory', touchUpdatedAt: false });
      }
      return {
        ok: true,
        instant: true,
        conversationId: convId,
        userMessage: userMsg,
        assistantMessage: botMsg,
        conversation: db.getConversation(convId),
        conversations: db.listConversations(),
      };
    }

    const userMsg = db.addMessage(convId, 'user', trimmed);
    // Start streaming asynchronously so renderer immediately shows the user bubble
    setImmediate(() => {
      runGeneration({
        conversationId: convId,
        model: model || settings.selectedModel,
        thinkMode: thinkMode !== undefined ? thinkMode : settings.thinkMode,
      });
    });

    return {
      ok: true,
      instant: false,
      conversationId: convId,
      userMessage: userMsg,
      conversation: db.getConversation(convId),
      conversations: db.listConversations(),
    };
  });

  ipcMain.handle('chat:stop', () => {
    const stopped = ollama.stopGeneration();
    return { ok: stopped };
  });

  ipcMain.handle('chat:regenerate', async (_event, { conversationId, assistantMessageId, options = {} }) => {
    const conv = db.getConversation(conversationId);
    if (!conv) return { ok: false, error: 'Conversation not found.' };

    db.deleteMessagesFrom(conversationId, assistantMessageId);
    setImmediate(() => {
      runGeneration({
        conversationId,
        model: options.model || conv.model,
        thinkMode: options.thinkMode,
      });
    });
    return { ok: true, messages: db.getMessages(conversationId) };
  });

  ipcMain.handle('chat:edit-resend', async (_event, { conversationId, userMessageId, newContent, options = {} }) => {
    const trimmed = String(newContent || '').trim();
    if (!trimmed) return { ok: false, error: 'Message cannot be empty.' };
    const conv = db.getConversation(conversationId);
    if (!conv) return { ok: false, error: 'Conversation not found.' };

    db.deleteMessagesFrom(conversationId, userMessageId);
    const userMsg = db.addMessage(conversationId, 'user', trimmed);
    setImmediate(() => {
      runGeneration({
        conversationId,
        model: options.model || conv.model,
        thinkMode: options.thinkMode,
      });
    });
    return { ok: true, userMessage: userMsg, messages: db.getMessages(conversationId) };
  });

  ipcMain.handle('chat:export', async (_event, { conversationId, format = 'md' }) => {
    const conv = db.getConversation(conversationId);
    if (!conv) return { ok: false, error: 'Conversation not found.' };
    const safeName = conv.title.replace(/[^a-z0-9-_ ]/gi, '').trim().slice(0, 48) || 'chat';
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Conversation',
      defaultPath: `${safeName}.${format}`,
      filters:
        format === 'txt'
          ? [{ name: 'Text File', extensions: ['txt'] }]
          : [{ name: 'Markdown File', extensions: ['md'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const content = db.exportConversation(conversationId, format);
    fs.writeFileSync(filePath, content, 'utf8');
    return { ok: true, filePath };
  });

  ipcMain.handle('chat:export-all', async () => {
    const dateTag = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Backup All BackupBuddy Chats',
      defaultPath: `BackupBuddy-Backup-${dateTag}.json`,
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const data = db.exportAllConversations();
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return { ok: true, filePath, count: data.conversations.length };
  });

  // ---- Memories ----
  ipcMain.handle('memory:list', () => db.listMemories());
  ipcMain.handle('memory:add', (_event, { content, category }) => {
    try {
      const item = db.addMemory(content, category);
      const list = db.listMemories();
      sendEvent('memory:updated', list);
      return { ok: true, memory: item, memories: list };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('memory:update', (_event, { id, content, category }) => {
    try {
      const item = db.updateMemory(id, content, category);
      const list = db.listMemories();
      sendEvent('memory:updated', list);
      return { ok: true, memory: item, memories: list };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('memory:delete', (_event, id) => {
    db.deleteMemory(id);
    const list = db.listMemories();
    sendEvent('memory:updated', list);
    return { ok: true, memories: list };
  });
  ipcMain.handle('memory:clear', () => {
    db.clearMemories();
    sendEvent('memory:updated', []);
    return { ok: true, memories: [] };
  });

  // ---- Settings ----
  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:update', (_event, partial) => {
    const updated = db.updateSettings(partial);
    if (partial && Object.prototype.hasOwnProperty.call(partial, 'startWithWindows')) {
      applyStartWithWindows(updated.startWithWindows);
    }
    if (partial && Object.prototype.hasOwnProperty.call(partial, 'minimizeToTray')) {
      if (updated.minimizeToTray) createTray();
    }
    return { settings: updated, conversations: db.listConversations() };
  });
}

// Register custom offline scheme BEFORE app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'bb-local',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function setupOfflineProtocolAndPermissions() {
  const whisperRoot = getWhisperAssetsRoot({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    baseDir: path.join(__dirname, '..'),
  });

  protocol.handle('bb-local', async (request) => {
    const resolved = resolveWhisperProtocolPath(request.url, whisperRoot);
    if (!resolved) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(resolved.filePath)) {
      return new Response('Not Found', { status: 404 });
    }
    try {
      const data = await fs.promises.readFile(resolved.filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': resolved.contentType,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      return new Response('Internal Error', { status: 500 });
    }
  });

  // Allow microphone access for the local BackupBuddy UI, deny unrelated permissions
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media') {
      callback(true);
      return;
    }
    callback(false);
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media';
  });
}

// Single-instance lock so double-clicking the desktop icon focuses the running window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    setupOfflineProtocolAndPermissions();
    const dbPath = path.join(app.getPath('userData'), 'backupbuddy.db');
    db = await new LocalDatabase(dbPath).init();
    ollama = new OllamaManager();
    registerIpcHandlers();
    createWindow();
  });

  app.on('before-quit', async (event) => {
    if (!isQuitting && ollama) {
      isQuitting = true;
      event.preventDefault();
      try {
        await ollama.shutdown();
      } catch {
        // ignore
      }
      if (db) {
        try {
          db.close();
        } catch {
          // ignore
        }
      }
      app.exit(0);
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      isQuitting = true;
      app.quit();
    }
  });
}
