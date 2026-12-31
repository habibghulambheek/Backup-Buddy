import React, { useEffect, useState, useCallback } from 'react';
import {
  AppSettings,
  ChatMessage,
  ContextUsage,
  Conversation,
  EngineStatus,
  HardwareProfile,
  InstalledModel,
  MemoryItem,
  PullProgress,
} from './types';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { MemoryModal } from './components/MemoryModal';
import { SettingsModal } from './components/SettingsModal';
import { SetupWizard } from './components/SetupWizard';
import { BrandIcon } from './components/BrandIcon';
import { voiceService } from './services/voiceService';

function modelSupportsThinking(modelId: string): boolean {
  const lower = (modelId || '').toLowerCase();
  return lower.startsWith('qwen3') || lower.includes('deepseek-r1');
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const [hardware, setHardware] = useState<HardwareProfile | null>(null);
  const [engine, setEngine] = useState<EngineStatus>({ running: false, installed: false });
  const [installedModels, setInstalledModels] = useState<InstalledModel[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [contextUsage, setContextUsage] = useState<ContextUsage | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingThinking, setStreamingThinking] = useState('');
  const [pullProgress, setPullProgress] = useState<PullProgress | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showMemory, setShowMemory] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [voiceLoaded, setVoiceLoaded] = useState(false);

  const isDark = (settings?.theme || 'dark') === 'dark';

  const notify = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Initial startup: silently auto-start Ollama + load local SQLite data
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await window.backupBuddy.init();
        if (cancelled) return;
        setHardware(res.hardware);
        setEngine(res.engine);
        setInstalledModels(res.installedModels);
        setSettings(res.settings);
        setConversations(res.conversations);
        setMemories(res.memories);
        setNeedsSetup(!res.engine.running || res.installedModels.length === 0);
      } catch (err) {
        console.error('Init failed', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Push event listeners
  useEffect(() => {
    const offChunk = window.backupBuddy.onStreamChunk((data) => {
      setIsStreaming(true);
      setStreamingContent(data.content);
      setStreamingThinking(data.thinking);
    });

    const offDone = window.backupBuddy.onStreamDone((data) => {
      setIsStreaming(false);
      setStreamingContent('');
      setStreamingThinking('');
      setHardware(data.hardware);
      setContextUsage(data.contextUsage);
      setActiveConv((prev) =>
        prev && prev.id === data.conversationId ? data.conversation : prev
      );
      setConversations((prev) => {
        const next = prev.map((c) => (c.id === data.conversationId ? data.conversation : c));
        return next.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
      });
      setMessages((prev) => {
        if (prev.some((m) => m.id === data.message.id)) return prev;
        return [...prev, data.message];
      });
    });

    const offError = window.backupBuddy.onStreamError((data) => {
      setIsStreaming(false);
      setStreamingContent('');
      setStreamingThinking('');
      notify(`Error: ${data.error}`);
    });

    const offPull = window.backupBuddy.onPullProgress((p) => {
      setPullProgress(p);
    });

    const offConvUpdated = window.backupBuddy.onConversationUpdated((conv) => {
      setActiveConv((prev) => (prev && prev.id === conv.id ? conv : prev));
      setConversations((prev) => prev.map((c) => (c.id === conv.id ? conv : c)));
    });

    const offEngine = window.backupBuddy.onEngineStatus((status) => {
      setEngine(status);
      if (status.installedModels) setInstalledModels(status.installedModels);
    });

    const offMem = window.backupBuddy.onMemoryUpdated((list) => {
      setMemories(list);
    });

    const offVoiceUnload = window.backupBuddy.onVoiceUnload(() => {
      voiceService.unload();
    });

    const offVoiceLoaded = voiceService.onLoadedChange((loaded) => {
      setVoiceLoaded(loaded);
    });

    return () => {
      offChunk();
      offDone();
      offError();
      offPull();
      offConvUpdated();
      offEngine();
      offMem();
      offVoiceUnload();
      offVoiceLoaded();
    };
  }, [notify]);

  // Periodically refresh free RAM display when idle
  useEffect(() => {
    const id = setInterval(async () => {
      if (!isStreaming) {
        const stats = await window.backupBuddy.getHardwareStats();
        setHardware(stats);
      }
    }, 15000);
    return () => clearInterval(id);
  }, [isStreaming]);

  const handleSearch = async (q: string) => {
    setSearchQuery(q);
    const list = await window.backupBuddy.listChats(q);
    setConversations(list);
  };

  const handleNewChat = () => {
    if (isStreaming) window.backupBuddy.stopGeneration();
    setIsStreaming(false);
    setStreamingContent('');
    setStreamingThinking('');
    setActiveConv(null);
    setMessages([]);
    setContextUsage(null);
  };

  const handleSelectChat = async (id: string) => {
    if (isStreaming) {
      await window.backupBuddy.stopGeneration();
      setIsStreaming(false);
      setStreamingContent('');
      setStreamingThinking('');
    }
    const data = await window.backupBuddy.getChat(id);
    if (!data) return;
    setActiveConv(data.conversation);
    setMessages(data.messages);
    setContextUsage(data.contextUsage);
  };

  const handleSend = async (text: string) => {
    if (!settings) return;
    const res = await window.backupBuddy.sendMessage({
      conversationId: activeConv?.id || null,
      content: text,
      model: settings.selectedModel,
      thinkMode: settings.thinkMode,
    });
    if (!res.ok) {
      notify(res.error || 'Could not send message.');
      return;
    }
    setActiveConv(res.conversation);
    setConversations(res.conversations);
    setMessages((prev) => {
      const base = activeConv && activeConv.id === res.conversationId ? prev : [];
      return res.assistantMessage
        ? [...base, res.userMessage, res.assistantMessage]
        : [...base, res.userMessage];
    });
    if (!res.instant) {
      setIsStreaming(true);
      setStreamingContent('');
      setStreamingThinking('');
    }
  };

  const handleStop = () => {
    window.backupBuddy.stopGeneration();
  };

  const handleRegenerate = async (assistantMessageId: string) => {
    if (!activeConv || !settings) return;
    const res = await window.backupBuddy.regenerateMessage(activeConv.id, assistantMessageId, {
      model: settings.selectedModel,
      thinkMode: settings.thinkMode,
    });
    if (res.ok && res.messages) {
      setMessages(res.messages);
      setIsStreaming(true);
      setStreamingContent('');
      setStreamingThinking('');
    }
  };

  const handleEditResend = async (userMessageId: string, newContent: string) => {
    if (!activeConv || !settings) return;
    const res = await window.backupBuddy.editAndResend(activeConv.id, userMessageId, newContent, {
      model: settings.selectedModel,
      thinkMode: settings.thinkMode,
    });
    if (res.ok && res.messages) {
      setMessages(res.messages);
      setIsStreaming(true);
      setStreamingContent('');
      setStreamingThinking('');
    }
  };

  const handlePinChat = async (id: string, pinned: boolean) => {
    const res = await window.backupBuddy.updateChat(id, { pinned });
    setConversations(res.conversations);
    if (activeConv?.id === id) setActiveConv(res.conversation);
  };

  const handleRenameChat = async (id: string, title: string) => {
    const res = await window.backupBuddy.updateChat(id, { title });
    setConversations(res.conversations);
    if (activeConv?.id === id) setActiveConv(res.conversation);
  };

  const handleDeleteChat = async (id: string) => {
    const res = await window.backupBuddy.deleteChat(id);
    setConversations(res.conversations);
    if (activeConv?.id === id) handleNewChat();
  };

  const handleExportChat = async (id: string) => {
    const res = await window.backupBuddy.exportChat(id, 'md');
    if (res.ok) notify('Conversation exported!');
  };

  const handleAddMemory = async (content: string): Promise<string | null> => {
    const res = await window.backupBuddy.addMemory(content, 'general');
    if (!res.ok) return res.error || 'Could not save memory.';
    if (res.memories) setMemories(res.memories);
    notify('Saved to My Memory!');
    return null;
  };

  const handleUpdateMemory = async (id: string, content: string): Promise<string | null> => {
    const res = await window.backupBuddy.updateMemory(id, content);
    if (!res.ok) return res.error || 'Could not update memory.';
    if (res.memories) setMemories(res.memories);
    return null;
  };

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const res = await window.backupBuddy.updateSettings(partial);
    setSettings(res.settings);
    setConversations(res.conversations);
  };

  const handlePullModel = async (modelId: string) => {
    const res = await window.backupBuddy.pullModel(modelId);
    setPullProgress(null);
    if (res.ok && res.installedModels) {
      setInstalledModels(res.installedModels);
      await handleUpdateSettings({ selectedModel: modelId });
      notify(`Downloaded ${modelId}!`);
    } else if (res.error) {
      notify(`Download failed: ${res.error}`);
    }
  };

  const handleRetryEngine = async () => {
    const status = await window.backupBuddy.startEngine();
    setEngine(status);
    if (status.installedModels) setInstalledModels(status.installedModels);
  };

  const handleFreeRam = async () => {
    voiceService.unload();
    const res = await window.backupBuddy.unloadRam(settings?.selectedModel);
    setHardware(res.hardware);
  };

  const handleExportAll = async (): Promise<string | null> => {
    const res = await window.backupBuddy.exportAllChats();
    if (res.ok) return `Backed up ${res.count ?? 0} conversations!`;
    return null;
  };

  if (loading || !hardware || !settings) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 text-slate-200">
        <BrandIcon size={54} className="mb-4 animate-pulse" />
        <h1 className="text-xl font-semibold">Starting BackupBuddy…</h1>
        <p className="mt-1.5 text-sm text-slate-400">Launching your private offline AI engine</p>
      </div>
    );
  }

  if (needsSetup) {
    return (
      <SetupWizard
        engine={engine}
        hardware={hardware}
        installedModels={installedModels}
        pullProgress={pullProgress}
        onRetryEngine={handleRetryEngine}
        onInstallOllama={async () => {
          await window.backupBuddy.installOllama();
        }}
        onPullModel={handlePullModel}
        onCancelPull={() => window.backupBuddy.cancelPull()}
        onFinish={() => setNeedsSetup(false)}
      />
    );
  }

  return (
    <div className={`flex h-full w-full overflow-hidden ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900'}`}>
      {sidebarOpen && (
        <Sidebar
          conversations={conversations}
          activeId={activeConv?.id || null}
          searchQuery={searchQuery}
          memoryCount={memories.length}
          maxMemories={settings.maxMemories}
          engineRunning={engine.running}
          isDark={isDark}
          onSearch={handleSearch}
          onNewChat={handleNewChat}
          onSelectChat={handleSelectChat}
          onPinChat={handlePinChat}
          onRenameChat={handleRenameChat}
          onDeleteChat={handleDeleteChat}
          onExportChat={handleExportChat}
          onOpenMemory={() => setShowMemory(true)}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      <ChatView
        conversation={activeConv}
        messages={messages}
        streamingContent={streamingContent}
        streamingThinking={streamingThinking}
        isStreaming={isStreaming}
        activeModel={settings.selectedModel}
        thinkMode={settings.thinkMode}
        supportsThinking={modelSupportsThinking(settings.selectedModel)}
        contextUsage={contextUsage}
        hardware={hardware}
        sidebarOpen={sidebarOpen}
        isDark={isDark}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onToggleThinkMode={() => handleUpdateSettings({ thinkMode: !settings.thinkMode })}
        onSend={handleSend}
        onStop={handleStop}
        onRemember={(text) => handleAddMemory(text)}
        onRegenerate={handleRegenerate}
        onEditResend={handleEditResend}
        onOpenSettings={() => setShowSettings(true)}
      />

      {showMemory && (
        <MemoryModal
          memories={memories}
          maxMemories={settings.maxMemories}
          isDark={isDark}
          onClose={() => setShowMemory(false)}
          onAdd={handleAddMemory}
          onUpdate={handleUpdateMemory}
          onDelete={(id) => window.backupBuddy.deleteMemory(id)}
          onClear={() => window.backupBuddy.clearMemories()}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          hardware={hardware}
          installedModels={installedModels}
          pullProgress={pullProgress}
          voiceLoaded={voiceLoaded}
          isDark={isDark}
          onClose={() => setShowSettings(false)}
          onUpdateSettings={handleUpdateSettings}
          onPullModel={handlePullModel}
          onCancelPull={() => window.backupBuddy.cancelPull()}
          onFreeRam={handleFreeRam}
          onExportAll={handleExportAll}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-brand-500/40 bg-slate-900 px-4 py-2.5 text-xs font-medium text-emerald-300 shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
