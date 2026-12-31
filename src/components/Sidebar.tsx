import React, { useState } from 'react';
import {
  Plus,
  Search,
  Pin,
  Trash2,
  Pencil,
  Download,
  Brain,
  Settings,
  Check,
  X,
  MessageSquare,
} from 'lucide-react';
import { Conversation } from '../types';
import { BrandIcon } from './BrandIcon';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  searchQuery: string;
  memoryCount: number;
  maxMemories: number;
  engineRunning: boolean;
  isDark: boolean;
  onSearch: (q: string) => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onPinChat: (id: string, pinned: boolean) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
  onExportChat: (id: string) => void;
  onOpenMemory: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeId,
  searchQuery,
  memoryCount,
  maxMemories,
  engineRunning,
  isDark,
  onSearch,
  onNewChat,
  onSelectChat,
  onPinChat,
  onRenameChat,
  onDeleteChat,
  onExportChat,
  onOpenMemory,
  onOpenSettings,
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const pinned = conversations.filter((c) => c.pinned);
  const recent = conversations.filter((c) => !c.pinned);

  const startRename = (c: Conversation) => {
    setRenamingId(c.id);
    setRenameDraft(c.title);
  };

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) onRenameChat(id, trimmed);
    setRenamingId(null);
  };

  const renderItem = (c: Conversation) => {
    const isActive = c.id === activeId;
    const isRenaming = renamingId === c.id;
    const isConfirming = confirmDeleteId === c.id;

    return (
      <div
        key={c.id}
        onClick={() => !isRenaming && onSelectChat(c.id)}
        className={`group flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm cursor-pointer transition-colors ${
          isActive
            ? isDark
              ? 'bg-slate-800/90 text-white font-medium'
              : 'bg-brand-50 text-brand-900 font-medium border border-brand-200/80'
            : isDark
            ? 'text-slate-300 hover:bg-slate-800/50'
            : 'text-slate-700 hover:bg-slate-200/70'
        }`}
      >
        <MessageSquare className={`h-4 w-4 shrink-0 ${isActive ? 'text-brand-400' : 'opacity-50'}`} />

        {isRenaming ? (
          <div className="flex flex-1 items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <input
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(c.id);
                if (e.key === 'Escape') setRenamingId(null);
              }}
              className={`w-full rounded px-1.5 py-0.5 text-xs focus:outline-none ${
                isDark ? 'bg-slate-900 text-white border border-brand-500/50' : 'bg-white text-slate-900 border border-brand-400'
              }`}
            />
            <button onClick={() => commitRename(c.id)} className="text-emerald-400 hover:text-emerald-300">
              <Check className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setRenamingId(null)} className="text-slate-400 hover:text-slate-200">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            {isConfirming ? (
              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={() => {
                    onDeleteChat(c.id);
                    setConfirmDeleteId(null);
                  }}
                  title="Confirm delete"
                  className="rounded bg-rose-600 px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-rose-500"
                >
                  Del
                </button>
                <button
                  onClick={() => setConfirmDeleteId(null)}
                  className="rounded p-0.5 text-slate-400 hover:text-slate-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div
                className="hidden items-center gap-0.5 group-hover:flex"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => onPinChat(c.id, !c.pinned)}
                  title={c.pinned ? 'Unpin' : 'Pin chat'}
                  className={`rounded p-1 hover:bg-slate-700/60 ${c.pinned ? 'text-brand-400' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  <Pin className="h-3 w-3" />
                </button>
                <button
                  onClick={() => startRename(c)}
                  title="Rename"
                  className="rounded p-1 text-slate-400 hover:bg-slate-700/60 hover:text-slate-200"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  onClick={() => onExportChat(c.id)}
                  title="Export Markdown"
                  className="rounded p-1 text-slate-400 hover:bg-slate-700/60 hover:text-slate-200"
                >
                  <Download className="h-3 w-3" />
                </button>
                <button
                  onClick={() => setConfirmDeleteId(c.id)}
                  title="Delete"
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <aside
      className={`flex h-full w-72 shrink-0 flex-col border-r ${
        isDark ? 'border-slate-800/80 bg-slate-900/80' : 'border-slate-200 bg-slate-50'
      }`}
    >
      {/* Header */}
      <div className="p-3.5">
        <div className="mb-3 flex items-center gap-2.5">
          <BrandIcon size={32} />
          <div className="min-w-0">
            <h1 className={`truncate text-base font-semibold leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              BackupBuddy
            </h1>
            <p className={`text-[11px] leading-tight ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Private Offline AI
            </p>
          </div>
        </div>

        <button
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-3 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-500"
        >
          <Plus className="h-4 w-4" />
          New Chat
        </button>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search past chats..."
            className={`w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/40 ${
              isDark
                ? 'border-slate-800 bg-slate-950/70 text-slate-200 placeholder-slate-500'
                : 'border-slate-200 bg-white text-slate-800 placeholder-slate-400'
            }`}
          />
        </div>
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-2">
        {conversations.length === 0 ? (
          <div className={`mt-8 px-4 text-center text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
            {searchQuery ? 'No chats match your search.' : 'Your conversations will appear here.'}
          </div>
        ) : (
          <div className="space-y-4">
            {pinned.length > 0 && (
              <div>
                <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Pinned
                </div>
                <div className="space-y-0.5">{pinned.map(renderItem)}</div>
              </div>
            )}
            {recent.length > 0 && (
              <div>
                <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Recent
                </div>
                <div className="space-y-0.5">{recent.map(renderItem)}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div
        className={`border-t p-2.5 space-y-1 ${
          isDark ? 'border-slate-800/80 bg-slate-900/50' : 'border-slate-200 bg-slate-100/70'
        }`}
      >
        <button
          onClick={onOpenMemory}
          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
            isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-200/80'
          }`}
        >
          <span className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-brand-400" />
            My Memory
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] ${
              isDark ? 'bg-slate-800 text-slate-300' : 'bg-white text-slate-600'
            }`}
          >
            {memoryCount}/{maxMemories}
          </span>
        </button>

        <button
          onClick={onOpenSettings}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
            isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-200/80'
          }`}
        >
          <Settings className="h-4 w-4 text-slate-400" />
          Settings & Safety
        </button>

        <div
          className={`mt-1 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
            isDark ? 'bg-slate-950/60 text-slate-400' : 'bg-white text-slate-500 border border-slate-200/70'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              engineRunning ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-amber-400'
            }`}
          />
          <span className="truncate font-medium">
            {engineRunning ? '100% Offline • Ready' : 'AI Engine Offline'}
          </span>
        </div>
      </div>
    </aside>
  );
};
