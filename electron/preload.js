'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, handler) {
  const listener = (_event, payload) => handler(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('backupBuddy', {
  // App & Engine
  init: () => ipcRenderer.invoke('app:init'),
  getHardwareStats: () => ipcRenderer.invoke('hardware:stats'),
  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  startEngine: () => ipcRenderer.invoke('engine:start'),
  installOllama: () => ipcRenderer.invoke('engine:install-ollama'),
  unloadRam: (modelName) => ipcRenderer.invoke('engine:unload-ram', modelName),
  pullModel: (modelName) => ipcRenderer.invoke('engine:pull-model', modelName),
  cancelPull: () => ipcRenderer.invoke('engine:cancel-pull'),

  // Chats
  listChats: (searchQuery) => ipcRenderer.invoke('chat:list', searchQuery),
  createChat: (title, model) => ipcRenderer.invoke('chat:create', { title, model }),
  getChat: (conversationId) => ipcRenderer.invoke('chat:get', conversationId),
  updateChat: (conversationId, patch) => ipcRenderer.invoke('chat:update', { conversationId, patch }),
  deleteChat: (conversationId) => ipcRenderer.invoke('chat:delete', conversationId),
  sendMessage: (payload) => ipcRenderer.invoke('chat:send', payload),
  stopGeneration: () => ipcRenderer.invoke('chat:stop'),
  regenerateMessage: (conversationId, assistantMessageId, options) =>
    ipcRenderer.invoke('chat:regenerate', { conversationId, assistantMessageId, options }),
  editAndResend: (conversationId, userMessageId, newContent, options) =>
    ipcRenderer.invoke('chat:edit-resend', { conversationId, userMessageId, newContent, options }),
  exportChat: (conversationId, format) => ipcRenderer.invoke('chat:export', { conversationId, format }),
  exportAllChats: () => ipcRenderer.invoke('chat:export-all'),

  // Memories
  listMemories: () => ipcRenderer.invoke('memory:list'),
  addMemory: (content, category) => ipcRenderer.invoke('memory:add', { content, category }),
  updateMemory: (id, content, category) => ipcRenderer.invoke('memory:update', { id, content, category }),
  deleteMemory: (id) => ipcRenderer.invoke('memory:delete', id),
  clearMemories: () => ipcRenderer.invoke('memory:clear'),

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),

  // Offline Voice (Whisper tiny.en WASM)
  getVoiceStatus: () => ipcRenderer.invoke('voice:status'),
  openMicSettings: () => ipcRenderer.invoke('voice:open-mic-settings'),

  // Streaming & Push Events
  onStreamChunk: (cb) => subscribe('chat:stream-chunk', cb),
  onStreamDone: (cb) => subscribe('chat:stream-done', cb),
  onStreamError: (cb) => subscribe('chat:stream-error', cb),
  onPullProgress: (cb) => subscribe('engine:pull-progress', cb),
  onConversationUpdated: (cb) => subscribe('chat:conversation-updated', cb),
  onEngineStatus: (cb) => subscribe('engine:status-changed', cb),
  onMemoryUpdated: (cb) => subscribe('memory:updated', cb),
  onVoiceUnload: (cb) => subscribe('voice:unload', cb),
});
