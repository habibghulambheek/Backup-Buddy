import React, { useState } from 'react';
import {
  X,
  Sun,
  Moon,
  Cpu,
  Download,
  HardDrive,
  RefreshCw,
  Check,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AppSettings, HardwareProfile, InstalledModel, PullProgress } from '../types';

interface SettingsModalProps {
  settings: AppSettings;
  hardware: HardwareProfile;
  installedModels: InstalledModel[];
  pullProgress: PullProgress | null;
  voiceLoaded: boolean;
  isDark: boolean;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onPullModel: (modelId: string) => void;
  onCancelPull: () => void;
  onFreeRam: () => Promise<void>;
  onExportAll: () => Promise<string | null>;
}

type Tab = 'general' | 'safety' | 'history';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  hardware,
  installedModels,
  pullProgress,
  voiceLoaded,
  isDark,
  onClose,
  onUpdateSettings,
  onPullModel,
  onCancelPull,
  onFreeRam,
  onExportAll,
}) => {
  const [tab, setTab] = useState<Tab>('general');
  const [ramFreedMsg, setRamFreedMsg] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const installedNames = new Set(installedModels.map((m) => m.name));

  const handleFreeRam = async () => {
    await onFreeRam();
    setRamFreedMsg(true);
    setTimeout(() => setRamFreedMsg(false), 2200);
  };

  const handleBackup = async () => {
    const res = await onExportAll();
    if (res) {
      setBackupMsg(res);
      setTimeout(() => setBackupMsg(null), 4000);
    }
  };

  const cardClass = isDark
    ? 'rounded-xl border border-slate-800 bg-slate-950/60 p-4'
    : 'rounded-xl border border-slate-200 bg-slate-50 p-4';

  const toggleClass = (on: boolean) =>
    `relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
      on ? 'bg-brand-600' : isDark ? 'bg-slate-700' : 'bg-slate-300'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border shadow-2xl ${
          isDark ? 'border-slate-800 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between border-b px-5 py-4 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div>
            <h3 className="text-base font-semibold">Settings & Laptop Safety</h3>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Everything is saved locally on your computer
            </p>
          </div>
          <button
            onClick={onClose}
            className={`rounded-lg p-1.5 ${isDark ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-100'}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className={`flex gap-1 border-b px-5 pt-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          {(
            [
              { id: 'general', label: 'General' },
              { id: 'safety', label: 'AI & Laptop Safety' },
              { id: 'history', label: 'History & Backup' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'border-brand-500 text-brand-400'
                  : isDark
                  ? 'border-transparent text-slate-400 hover:text-slate-200'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'general' && (
            <>
              <div className={cardClass}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">Appearance</div>
                    <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Choose light or dark mode
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => onUpdateSettings({ theme: 'light' })}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        settings.theme === 'light'
                          ? 'border-brand-500 bg-brand-500/15 text-brand-400'
                          : isDark
                          ? 'border-slate-700 text-slate-300'
                          : 'border-slate-300 text-slate-600'
                      }`}
                    >
                      <Sun className="h-3.5 w-3.5" /> Light
                    </button>
                    <button
                      onClick={() => onUpdateSettings({ theme: 'dark' })}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        settings.theme === 'dark'
                          ? 'border-brand-500 bg-brand-500/15 text-brand-400'
                          : isDark
                          ? 'border-slate-700 text-slate-300'
                          : 'border-slate-300 text-slate-600'
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" /> Dark
                    </button>
                  </div>
                </div>
              </div>

              <div className={cardClass}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">Start automatically when Windows turns on</div>
                    <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      OFF by default to save laptop RAM on boot. Opening BackupBuddy always starts the AI engine automatically.
                    </div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ startWithWindows: !settings.startWithWindows })}
                    className={toggleClass(settings.startWithWindows)}
                    aria-label="Toggle start with Windows"
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        settings.startWithWindows ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className={cardClass}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">Keep running in System Tray</div>
                    <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Closing the window hides BackupBuddy near the clock for quick reopening.
                    </div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ minimizeToTray: !settings.minimizeToTray })}
                    className={toggleClass(settings.minimizeToTray)}
                    aria-label="Toggle minimize to tray"
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        settings.minimizeToTray ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'safety' && (
            <>
              {/* Hardware Summary */}
              <div className={cardClass}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-brand-500/15 p-2 text-brand-400">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-medium">Your Laptop Profile</div>
                      <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {hardware.cpuModel} · {hardware.totalRamGB} GB RAM ({hardware.freeRamGB} GB free right now)
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-400">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Safe limits active: {hardware.numThread} CPU cores max · {hardware.numCtx} token context cap
                      </div>
                      <div className={`mt-0.5 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Offline Voice (Whisper tiny.en):{' '}
                        <span className={voiceLoaded ? 'text-amber-300 font-medium' : 'text-emerald-400 font-medium'}>
                          {voiceLoaded ? 'Loaded in RAM (auto-unloads after 3 min idle)' : 'Idle (0 MB RAM)'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={handleFreeRam}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
                        : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    {ramFreedMsg ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" /> RAM Freed!
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-3.5 w-3.5" /> Free RAM Now
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Safety Preset */}
              <div className={cardClass}>
                <div className="mb-2 text-sm font-medium">Anti-Hang Protection Preset</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'eco', title: 'Eco', desc: 'Lowest RAM (2K context)' },
                      { id: 'auto', title: 'Auto-Safe', desc: 'Balanced & recommended' },
                      { id: 'performance', title: 'Performance', desc: 'Uses more CPU cores' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      onClick={() => onUpdateSettings({ safetyPreset: p.id })}
                      className={`rounded-xl border p-2.5 text-left transition-colors ${
                        settings.safetyPreset === p.id
                          ? 'border-brand-500 bg-brand-500/15'
                          : isDark
                          ? 'border-slate-800 hover:border-slate-700'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold">{p.title}</div>
                      <div className={`mt-0.5 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {p.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Model Catalog */}
              <div className={cardClass}>
                <div className="mb-2.5 text-sm font-medium">Offline AI Models</div>
                <div className="space-y-2">
                  {hardware.catalog.map((m) => {
                    const isInstalled = installedNames.has(m.id);
                    const isSelected = settings.selectedModel === m.id;
                    const isDownloading = pullProgress && pullProgress.model === m.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                          isSelected
                            ? 'border-brand-500/70 bg-brand-500/10'
                            : isDark
                            ? 'border-slate-800 bg-slate-900/50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium">{m.name}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                m.recommended
                                  ? 'bg-brand-500/20 text-brand-400'
                                  : m.safeForDevice
                                  ? isDark
                                    ? 'bg-slate-800 text-slate-300'
                                    : 'bg-slate-200 text-slate-700'
                                  : 'bg-amber-500/20 text-amber-400'
                              }`}
                            >
                              {m.recommended ? 'Recommended' : m.safeForDevice ? m.tag : 'Heavy on this RAM'}
                            </span>
                            <span className={`text-[11px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                              {m.diskSizeGB} GB disk · ~{m.estimatedRamGB} GB RAM
                            </span>
                          </div>
                          <p className={`mt-0.5 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {m.description}
                          </p>
                          {isDownloading && (
                            <div className="mt-2">
                              <div className="mb-1 flex justify-between text-[11px] text-brand-400">
                                <span>{pullProgress.status}</span>
                                <span>{pullProgress.percent}%</span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-700/40">
                                <div
                                  className="h-full rounded-full bg-brand-500 transition-all"
                                  style={{ width: `${pullProgress.percent}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="shrink-0">
                          {isDownloading ? (
                            <button
                              onClick={onCancelPull}
                              className="rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                            >
                              Cancel
                            </button>
                          ) : isInstalled ? (
                            isSelected ? (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-brand-600/20 px-3 py-1.5 text-xs font-medium text-brand-400">
                                <Check className="h-3.5 w-3.5" /> Active
                              </span>
                            ) : (
                              <button
                                onClick={() => onUpdateSettings({ selectedModel: m.id })}
                                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                                  isDark ? 'bg-slate-800 text-slate-200 hover:bg-slate-700' : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                                }`}
                              >
                                Use Model
                              </button>
                            )
                          ) : (
                            <button
                              onClick={() => onPullModel(m.id)}
                              disabled={Boolean(pullProgress)}
                              className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-500 disabled:opacity-40"
                            >
                              <Download className="h-3.5 w-3.5" /> Download
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className={`mt-2 text-[11px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                  Note: Downloading a new model needs internet once. After downloading, it works 100% offline forever.
                </p>
              </div>
            </>
          )}

          {tab === 'history' && (
            <>
              <div className={cardClass}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">Past conversations kept</div>
                    <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Older unpinned chats are automatically cleaned up. Pinned chats are always kept.
                    </div>
                  </div>
                  <select
                    value={settings.maxConversations}
                    onChange={(e) => onUpdateSettings({ maxConversations: Number(e.target.value) })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${
                      isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white text-slate-800'
                    }`}
                  >
                    <option value={25}>25 chats (~1.5 MB)</option>
                    <option value={50}>50 chats (~3 MB, Best)</option>
                    <option value={100}>100 chats (~6 MB)</option>
                    <option value={0}>Unlimited</option>
                  </select>
                </div>
              </div>

              <div className={cardClass}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium">Auto-summarize long chats</div>
                    <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      When a chat passes 12 messages, older turns are gently summarized so BackupBuddy remembers context without using extra RAM.
                    </div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ autoSummarize: !settings.autoSummarize })}
                    className={toggleClass(settings.autoSummarize)}
                    aria-label="Toggle auto summarize"
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        settings.autoSummarize ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className={cardClass}>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <HardDrive className="mt-0.5 h-4 w-4 text-brand-400" />
                    <div>
                      <div className="text-sm font-medium">Backup all chats & memories</div>
                      <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Save a complete offline copy of your chats and My Memory as a JSON file.
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={handleBackup}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-500"
                  >
                    <Download className="h-3.5 w-3.5" /> Export Backup
                  </button>
                </div>
                {backupMsg && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                    <Check className="h-3.5 w-3.5" /> {backupMsg}
                  </p>
                )}
              </div>

              <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                <Trash2 className="h-3.5 w-3.5" />
                Up to {settings.maxMessagesPerConversation} messages are saved per chat to keep storage light and snappy.
              </div>
            </>
          )}
        </div>

        <div className={`flex justify-end border-t px-5 py-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <button
            onClick={onClose}
            className="rounded-xl bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
