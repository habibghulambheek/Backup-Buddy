export interface ModelCatalogItem {
  id: string;
  name: string;
  tag: string;
  diskSizeGB: number;
  estimatedRamGB: number;
  minRamGB: number;
  supportsThinking: boolean;
  description: string;
  safeForDevice: boolean;
  recommended: boolean;
}

export interface HardwareProfile {
  cpuModel: string;
  logicalCores: number;
  physicalCores: number;
  totalRamGB: number;
  freeRamGB: number;
  usedRamPercent: number;
  tier: 'ultra-light' | 'balanced-8gb' | 'high-ram';
  recommendedModel: string;
  alternateRecommended: string | null;
  numCtx: number;
  numThread: number;
  numPredict: number;
  maxSafeRamGB: number;
  ramStatus: 'ok' | 'tight' | 'critical';
  ramMessage: string;
  platform: string;
  catalog: ModelCatalogItem[];
}

export interface InstalledModel {
  name: string;
  sizeGB: number;
  modifiedAt: string | null;
  family: string;
  parameterSize: string;
}

export interface EngineStatus {
  running: boolean;
  installed: boolean;
  spawnedByApp?: boolean;
  binaryPath?: string | null;
  bundledInstallerPath?: string | null;
  installedModels?: InstalledModel[];
  error?: string;
}

export interface AppSettings {
  selectedModel: string;
  maxConversations: number;
  maxMessagesPerConversation: number;
  maxMemories: number;
  autoSummarize: boolean;
  safetyPreset: 'eco' | 'auto' | 'performance';
  thinkMode: boolean;
  theme: 'dark' | 'light';
  startWithWindows: boolean;
  minimizeToTray: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  pinned: boolean;
  summary: string;
  summarizedCount: number;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  thinking: string;
  tokenEstimate: number;
  createdAt: number;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  createdAt: number;
}

export interface ContextUsage {
  usedTokens: number;
  maxPromptTokens: number;
  maxTokens: number;
  usagePercent: number;
  hasSummary: boolean;
  keptCount: number;
}

export interface PullProgress {
  model: string;
  status: string;
  completed: number;
  total: number;
  percent: number;
}

export interface InitResponse {
  appName: string;
  version: string;
  hardware: HardwareProfile;
  engine: EngineStatus;
  installedModels: InstalledModel[];
  settings: AppSettings;
  conversations: Conversation[];
  memories: MemoryItem[];
}

declare global {
  interface Window {
    backupBuddy: {
      init: () => Promise<InitResponse>;
      getHardwareStats: () => Promise<HardwareProfile>;
      getEngineStatus: () => Promise<EngineStatus>;
      startEngine: () => Promise<EngineStatus>;
      installOllama: () => Promise<{ ok: boolean; mode: string; path?: string }>;
      unloadRam: (modelName?: string) => Promise<{ ok: boolean; hardware: HardwareProfile }>;
      pullModel: (
        modelName: string
      ) => Promise<{ ok: boolean; cancelled?: boolean; error?: string; installedModels?: InstalledModel[] }>;
      cancelPull: () => Promise<{ ok: boolean }>;

      listChats: (searchQuery?: string) => Promise<Conversation[]>;
      createChat: (title?: string, model?: string) => Promise<{ conversation: Conversation; conversations: Conversation[] }>;
      getChat: (
        conversationId: string
      ) => Promise<{ conversation: Conversation; messages: ChatMessage[]; contextUsage: ContextUsage } | null>;
      updateChat: (
        conversationId: string,
        patch: Partial<Pick<Conversation, 'title' | 'model' | 'pinned'>>
      ) => Promise<{ conversation: Conversation; conversations: Conversation[] }>;
      deleteChat: (conversationId: string) => Promise<{ ok: boolean; conversations: Conversation[] }>;
      sendMessage: (payload: {
        conversationId?: string | null;
        content: string;
        model?: string;
        thinkMode?: boolean;
      }) => Promise<{
        ok: boolean;
        instant?: boolean;
        error?: string;
        conversationId: string;
        userMessage: ChatMessage;
        assistantMessage?: ChatMessage;
        conversation: Conversation;
        conversations: Conversation[];
      }>;
      stopGeneration: () => Promise<{ ok: boolean }>;
      regenerateMessage: (
        conversationId: string,
        assistantMessageId: string,
        options?: { model?: string; thinkMode?: boolean }
      ) => Promise<{ ok: boolean; error?: string; messages?: ChatMessage[] }>;
      editAndResend: (
        conversationId: string,
        userMessageId: string,
        newContent: string,
        options?: { model?: string; thinkMode?: boolean }
      ) => Promise<{ ok: boolean; error?: string; userMessage?: ChatMessage; messages?: ChatMessage[] }>;
      exportChat: (
        conversationId: string,
        format: 'md' | 'txt'
      ) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }>;
      exportAllChats: () => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; count?: number }>;

      listMemories: () => Promise<MemoryItem[]>;
      addMemory: (
        content: string,
        category?: string
      ) => Promise<{ ok: boolean; memory?: MemoryItem; memories?: MemoryItem[]; error?: string }>;
      updateMemory: (
        id: string,
        content: string,
        category?: string
      ) => Promise<{ ok: boolean; memory?: MemoryItem; memories?: MemoryItem[]; error?: string }>;
      deleteMemory: (id: string) => Promise<{ ok: boolean; memories: MemoryItem[] }>;
      clearMemories: () => Promise<{ ok: boolean; memories: MemoryItem[] }>;

      getSettings: () => Promise<AppSettings>;
      updateSettings: (
        partial: Partial<AppSettings>
      ) => Promise<{ settings: AppSettings; conversations: Conversation[] }>;

      getVoiceStatus: () => Promise<{ ready: boolean; modelId: string; missing: string[] }>;
      openMicSettings: () => Promise<{ ok: boolean }>;

      onStreamChunk: (
        cb: (data: {
          conversationId: string;
          tempId: string;
          deltaContent: string;
          deltaThinking: string;
          content: string;
          thinking: string;
        }) => void
      ) => () => void;
      onStreamDone: (
        cb: (data: {
          conversationId: string;
          tempId: string;
          message: ChatMessage;
          aborted: boolean;
          conversation: Conversation;
          contextUsage: ContextUsage;
          hardware: HardwareProfile;
        }) => void
      ) => () => void;
      onStreamError: (cb: (data: { conversationId: string; tempId: string; error: string }) => void) => () => void;
      onPullProgress: (cb: (progress: PullProgress) => void) => () => void;
      onConversationUpdated: (cb: (conversation: Conversation) => void) => () => void;
      onEngineStatus: (cb: (status: EngineStatus) => void) => () => void;
      onMemoryUpdated: (cb: (memories: MemoryItem[]) => void) => () => void;
      onVoiceUnload: (cb: (info: { reason?: string }) => void) => () => void;
    };
  }
}
