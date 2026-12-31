import React, { useMemo, useState } from 'react';
import { marked } from 'marked';
import hljs from 'highlight.js';
import {
  Check,
  Copy,
  BookmarkPlus,
  RotateCcw,
  Pencil,
  ChevronDown,
  ChevronRight,
  Brain,
  X,
  Send,
} from 'lucide-react';
import { ChatMessage } from '../types';
import { BrandIcon } from './BrandIcon';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const renderer = new marked.Renderer();
renderer.html = ({ text }) => escapeHtml(text);
renderer.code = ({ text, lang }) => {
  const language = lang && hljs.getLanguage(lang) ? lang : '';
  let highlighted: string;
  try {
    highlighted = language
      ? hljs.highlight(text, { language }).value
      : hljs.highlightAuto(text).value;
  } catch {
    highlighted = escapeHtml(text);
  }
  const encoded = encodeURIComponent(text);
  const label = language || 'code';
  return `
    <div class="bb-code-wrapper">
      <div class="bb-code-header">
        <span>${escapeHtml(label)}</span>
        <button type="button" class="bb-copy-code-btn" data-code="${encoded}">Copy</button>
      </div>
      <pre><code class="hljs">${highlighted}</code></pre>
    </div>
  `;
};

marked.setOptions({
  renderer,
  breaks: true,
  gfm: true,
});

interface MessageBubbleProps {
  message: ChatMessage;
  isStreaming?: boolean;
  isLastAssistant?: boolean;
  isDark: boolean;
  onRemember: (text: string) => void;
  onRegenerate?: () => void;
  onEditResend?: (newContent: string) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isStreaming = false,
  isLastAssistant = false,
  isDark,
  onRemember,
  onRegenerate,
  onEditResend,
}) => {
  const [copied, setCopied] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const [showThinking, setShowThinking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const isUser = message.role === 'user';

  const renderedHtml = useMemo(() => {
    if (isUser) return '';
    try {
      return marked.parse(message.content || '') as string;
    } catch {
      return escapeHtml(message.content || '');
    }
  }, [isUser, message.content]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message.content || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleRemember = () => {
    const clean = (message.content || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!clean) return;
    onRemember(clean);
    setRemembered(true);
    setTimeout(() => setRemembered(false), 2000);
  };

  const handleMarkdownClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('bb-copy-code-btn')) {
      const encoded = target.getAttribute('data-code') || '';
      const raw = decodeURIComponent(encoded);
      await navigator.clipboard.writeText(raw);
      const original = target.textContent;
      target.textContent = 'Copied!';
      setTimeout(() => {
        target.textContent = original || 'Copy';
      }, 1500);
    }
  };

  const submitEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed || !onEditResend) return;
    setEditing(false);
    onEditResend(trimmed);
  };

  if (isUser) {
    return (
      <div className="group flex justify-end">
        <div className="max-w-[78%] flex flex-col items-end gap-1.5">
          {editing ? (
            <div className="w-full min-w-[300px] sm:min-w-[420px] rounded-2xl border border-brand-500/50 bg-slate-900 p-3 shadow-sm">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                className="w-full resize-none bg-transparent text-sm text-slate-100 focus:outline-none"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitEdit();
                  } else if (e.key === 'Escape') {
                    setEditing(false);
                    setDraft(message.content);
                  }
                }}
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  onClick={() => {
                    setEditing(false);
                    setDraft(message.content);
                  }}
                  className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" /> Cancel
                </button>
                <button
                  onClick={submitEdit}
                  className="flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1 text-xs font-medium text-white hover:bg-brand-500"
                >
                  <Send className="h-3 w-3" /> Save & Send
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`rounded-2xl rounded-tr-sm px-4 py-2.5 text-[0.945rem] leading-relaxed whitespace-pre-wrap ${
                isDark
                  ? 'bg-brand-600/90 text-white'
                  : 'bg-brand-600 text-white'
              }`}
            >
              {message.content}
            </div>
          )}

          {!editing && (
            <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                onClick={handleCopy}
                title="Copy message"
                className={`rounded-md p-1 transition-colors ${
                  isDark ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' : 'text-slate-500 hover:bg-slate-200 hover:text-slate-800'
                }`}
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              {onEditResend && (
                <button
                  onClick={() => {
                    setDraft(message.content);
                    setEditing(true);
                  }}
                  title="Edit & resend"
                  className={`rounded-md p-1 transition-colors ${
                    isDark ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' : 'text-slate-500 hover:bg-slate-200 hover:text-slate-800'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={handleRemember}
                title="Save to My Memory"
                className={`rounded-md p-1 transition-colors ${
                  isDark ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' : 'text-slate-500 hover:bg-slate-200 hover:text-slate-800'
                }`}
              >
                {remembered ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="group flex items-start gap-3">
      <BrandIcon size={30} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        {message.thinking && (
          <div className="mb-2">
            <button
              onClick={() => setShowThinking((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                isDark
                  ? 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-brand-500/40'
                  : 'border-slate-300 bg-slate-100 text-slate-600 hover:border-brand-500/50'
              }`}
            >
              <Brain className="h-3.5 w-3.5 text-brand-400" />
              <span>{isStreaming && !message.content ? 'Thinking deeply...' : 'Thought process'}</span>
              {showThinking ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
            {showThinking && (
              <div
                className={`mt-1.5 rounded-xl border p-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  isDark
                    ? 'border-slate-800 bg-slate-900/60 text-slate-400'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                {message.thinking}
              </div>
            )}
          </div>
        )}

        <div
          className={`bb-markdown ${isDark ? 'text-slate-100' : 'text-slate-800'}`}
          onClick={handleMarkdownClick}
          dangerouslySetInnerHTML={{
            __html:
              renderedHtml ||
              (isStreaming
                ? '<span class="inline-flex items-center gap-1 text-slate-400">Thinking…</span>'
                : ''),
          }}
        />

        {isStreaming && (
          <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-brand-400 align-middle" />
        )}

        {!isStreaming && (
          <div className="mt-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              onClick={handleCopy}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors ${
                isDark
                  ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  : 'text-slate-500 hover:bg-slate-200 hover:text-slate-800'
              }`}
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              onClick={handleRemember}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors ${
                isDark
                  ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  : 'text-slate-500 hover:bg-slate-200 hover:text-slate-800'
              }`}
            >
              {remembered ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
              <span>{remembered ? 'Saved!' : 'Remember'}</span>
            </button>
            {isLastAssistant && onRegenerate && (
              <button
                onClick={onRegenerate}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors ${
                  isDark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    : 'text-slate-500 hover:bg-slate-200 hover:text-slate-800'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
