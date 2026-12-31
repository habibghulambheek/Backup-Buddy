import React, { useState } from 'react';
import { X, Brain, Plus, Trash2, Pencil, Check } from 'lucide-react';
import { MemoryItem } from '../types';

interface MemoryModalProps {
  memories: MemoryItem[];
  maxMemories: number;
  isDark: boolean;
  onClose: () => void;
  onAdd: (content: string) => Promise<string | null>;
  onUpdate: (id: string, content: string) => Promise<string | null>;
  onDelete: (id: string) => void;
  onClear: () => void;
}

export const MemoryModal: React.FC<MemoryModalProps> = ({
  memories,
  maxMemories,
  isDark,
  onClose,
  onAdd,
  onUpdate,
  onDelete,
  onClear,
}) => {
  const [newFact, setNewFact] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFact.trim();
    if (!trimmed) return;
    setError(null);
    const err = await onAdd(trimmed);
    if (err) {
      setError(err);
    } else {
      setNewFact('');
    }
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    const err = await onUpdate(id, trimmed);
    if (err) {
      setError(err);
    } else {
      setEditingId(null);
      setError(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[82vh] w-full max-w-xl flex-col rounded-2xl border shadow-2xl ${
          isDark ? 'border-slate-800 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className={`flex items-center justify-between border-b px-5 py-4 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-brand-500/15 p-2 text-brand-400">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold">My Memory</h3>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {memories.length} of {maxMemories} slots used · Stored privately on your laptop
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`rounded-lg p-1.5 ${isDark ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-100'}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 pb-3">
          <p className={`mb-3 text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            BackupBuddy automatically keeps these short facts in mind across all your conversations.
            For example: <em>&quot;My name is Habib&quot;</em> or <em>&quot;Explain things in simple steps.&quot;</em>
          </p>

          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              type="text"
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              placeholder="Add something you want BackupBuddy to remember..."
              maxLength={240}
              className={`flex-1 rounded-xl border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 ${
                isDark
                  ? 'border-slate-700 bg-slate-950 text-slate-100 placeholder-slate-500'
                  : 'border-slate-300 bg-slate-50 text-slate-900 placeholder-slate-400'
              }`}
            />
            <button
              type="submit"
              disabled={!newFact.trim()}
              className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </form>

          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-4">
          {memories.length === 0 ? (
            <div
              className={`rounded-xl border border-dashed py-10 text-center text-xs ${
                isDark ? 'border-slate-800 text-slate-500' : 'border-slate-300 text-slate-400'
              }`}
            >
              No memories saved yet. Add one above, click <strong>Remember</strong> on any message, or type <code>/remember ...</code> in chat.
            </div>
          ) : (
            <div className="space-y-2">
              {memories.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-start gap-2 rounded-xl border p-3 ${
                    isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  {editingId === m.id ? (
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit(m.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className={`flex-1 rounded-lg border px-2 py-1 text-sm focus:outline-none ${
                          isDark ? 'border-brand-500/50 bg-slate-900 text-white' : 'border-brand-400 bg-white text-slate-900'
                        }`}
                      />
                      <button onClick={() => handleSaveEdit(m.id)} className="text-emerald-400 hover:text-emerald-300">
                        <Check className="h-4 w-4" />
                      </button>
                      <button onClick={() => setEditingId(null)} className="text-slate-400 hover:text-slate-200">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="flex-1 text-sm leading-snug">{m.content}</p>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingId(m.id);
                            setEditDraft(m.content);
                          }}
                          title="Edit"
                          className={`rounded-md p-1 ${isDark ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' : 'text-slate-500 hover:bg-slate-200'}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => onDelete(m.id)}
                          title="Delete"
                          className="rounded-md p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`flex items-center justify-between border-t px-5 py-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          {memories.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-rose-400">Delete all memories?</span>
                <button
                  onClick={() => {
                    onClear();
                    setConfirmClear(false);
                  }}
                  className="rounded-lg bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-500"
                >
                  Yes, clear
                </button>
                <button
                  onClick={() => setConfirmClear(false)}
                  className={`rounded-lg px-2 py-1 ${isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-200'}`}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmClear(true)}
                className="text-xs text-rose-400 hover:text-rose-300"
              >
                Clear all memories
              </button>
            )
          ) : (
            <span />
          )}
          <button
            onClick={onClose}
            className={`rounded-xl px-4 py-1.5 text-sm font-medium ${
              isDark ? 'bg-slate-800 text-slate-100 hover:bg-slate-700' : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
            }`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
