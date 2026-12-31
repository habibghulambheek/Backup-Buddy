import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Square,
  Zap,
  Brain,
  Cpu,
  Sparkles,
  BookOpen,
  Mail,
  FileText,
  Code2,
  PanelLeft,
  Mic,
  MicOff,
  Loader2,
  X,
  ExternalLink,
} from 'lucide-react';
import { ChatMessage, ContextUsage, Conversation, HardwareProfile } from '../types';
import { MessageBubble } from './MessageBubble';
import { BrandIcon } from './BrandIcon';
import { voiceService, VoicePhase } from '../services/voiceService';
import {
  MAX_RECORDING_SECONDS,
  MicErrorInfo,
  formatMicError,
  formatRecordingTime,
  mergeTranscriptIntoDraft,
} from '../services/voiceHelpers';

interface ChatViewProps {
  conversation: Conversation | null;
  messages: ChatMessage[];
  streamingContent: string;
  streamingThinking: string;
  isStreaming: boolean;
  activeModel: string;
  thinkMode: boolean;
  supportsThinking: boolean;
  contextUsage: ContextUsage | null;
  hardware: HardwareProfile | null;
  sidebarOpen: boolean;
  isDark: boolean;
  onToggleSidebar: () => void;
  onToggleThinkMode: () => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onRemember: (text: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onEditResend: (userMessageId: string, newContent: string) => void;
  onOpenSettings: () => void;
}

const STARTERS = [
  {
    icon: BookOpen,
    title: 'Explain something simply',
    prompt: 'Explain how Wi-Fi works in simple everyday language a beginner can understand.',
  },
  {
    icon: Mail,
    title: 'Draft a polite email',
    prompt: 'Help me write a short, polite email asking for a deadline extension until Friday.',
  },
  {
    icon: FileText,
    title: 'Summarize my notes',
    prompt: 'I will paste my notes in the next message. Please summarize them into 5 clear bullet points.',
  },
  {
    icon: Code2,
    title: 'Help with coding',
    prompt: 'Write a simple Python function that checks whether a word is a palindrome, with an example.',
  },
];

export const ChatView: React.FC<ChatViewProps> = ({
  conversation,
  messages,
  streamingContent,
  streamingThinking,
  isStreaming,
  activeModel,
  thinkMode,
  supportsThinking,
  contextUsage,
  hardware,
  sidebarOpen,
  isDark,
  onToggleSidebar,
  onToggleThinkMode,
  onSend,
  onStop,
  onRemember,
  onRegenerate,
  onEditResend,
  onOpenSettings,
}) => {
  const [input, setInput] = useState('');
  const [voicePhase, setVoicePhase] = useState<VoicePhase>('idle');
  const [voiceStatusMsg, setVoiceStatusMsg] = useState<string>('');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<MicErrorInfo | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autoStoppingRef = useRef(false);

  useEffect(() => {
    return () => {
      voiceService.cancelRecording();
    };
  }, []);

  const stopAndTranscribeVoice = async () => {
    if (autoStoppingRef.current) return;
    autoStoppingRef.current = true;
    setMicError(null);
    setVoicePhase('transcribing');
    setVoiceStatusMsg('Transcribing your speech…');
    try {
      const text = await voiceService.stopAndTranscribe((phase, msg) => {
        setVoicePhase(phase);
        if (msg) setVoiceStatusMsg(msg);
      });
      if (text) {
        setInput((prev) => mergeTranscriptIntoDraft(prev, text));
        // Focus input box so user can review/edit before sending (do NOT auto-send)
        setTimeout(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(el.value.length, el.value.length);
          }
        }, 40);
      } else {
        setMicError({
          title: 'Did not catch any speech',
          detail: 'Try speaking a little closer to your microphone and click the Mic button again.',
          canOpenWindowsSettings: false,
        });
      }
    } catch (err) {
      setMicError(formatMicError(err));
    } finally {
      setVoicePhase('idle');
      setVoiceStatusMsg('');
      setRecordSeconds(0);
      autoStoppingRef.current = false;
    }
  };

  const handleToggleMic = async () => {
    if (voicePhase === 'loading' || voicePhase === 'transcribing' || isStreaming) return;
    if (voicePhase === 'recording') {
      await stopAndTranscribeVoice();
      return;
    }
    setMicError(null);
    setRecordSeconds(0);
    autoStoppingRef.current = false;
    try {
      await voiceService.startRecording(
        (sec) => setRecordSeconds(sec),
        () => {
          stopAndTranscribeVoice();
        }
      );
      setVoicePhase('recording');
    } catch (err) {
      setVoicePhase('idle');
      setMicError(formatMicError(err));
    }
  };

  const handleCancelMic = () => {
    voiceService.cancelRecording();
    setVoicePhase('idle');
    setVoiceStatusMsg('');
    setRecordSeconds(0);
    autoStoppingRef.current = false;
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [messages.length, streamingContent, streamingThinking, isStreaming]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(160, textareaRef.current.scrollHeight)}px`;
    }
  }, [input]);

  const submit = () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    onSend(trimmed);
  };

  const ramColor =
    hardware?.ramStatus === 'critical'
      ? 'bg-rose-400'
      : hardware?.ramStatus === 'tight'
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <main className={`flex h-full min-w-0 flex-1 flex-col ${isDark ? 'bg-slate-950' : 'bg-white'}`}>
      {/* Top Bar */}
      <header
        className={`flex h-14 shrink-0 items-center justify-between border-b px-4 ${
          isDark ? 'border-slate-800/80 bg-slate-950/90' : 'border-slate-200 bg-white/95'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            onClick={onToggleSidebar}
            title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            className={`rounded-lg p-1.5 transition-colors ${
              isDark ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <h2 className={`truncate text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
            {conversation ? conversation.title : 'New Chat'}
          </h2>

          <button
            onClick={onOpenSettings}
            title="Switch AI model or laptop safety settings"
            className={`hidden sm:inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              isDark
                ? 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {activeModel}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {supportsThinking && (
            <button
              onClick={onToggleThinkMode}
              title={
                thinkMode
                  ? 'Deep Think ON: slower, step-by-step reasoning'
                  : 'Fast Mode ON: instant replies (recommended on 8 GB RAM)'
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                thinkMode
                  ? 'border-brand-500/50 bg-brand-500/15 text-brand-400'
                  : isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:border-slate-300'
              }`}
            >
              {thinkMode ? <Brain className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5 text-amber-400" />}
              <span>{thinkMode ? 'Deep Think' : 'Fast'}</span>
            </button>
          )}

          {contextUsage && messages.length > 0 && (
            <div
              title={
                contextUsage.hasSummary
                  ? `Active context: ${contextUsage.usedTokens} / ${contextUsage.maxPromptTokens} tokens (older turns auto-summarized)`
                  : `Active context: ${contextUsage.usedTokens} / ${contextUsage.maxPromptTokens} tokens`
              }
              className={`hidden md:flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] ${
                isDark ? 'bg-slate-900 text-slate-400 border border-slate-800' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <span>Memory</span>
              <div className="h-1.5 w-10 overflow-hidden rounded-full bg-slate-700/40">
                <div
                  className={`h-full rounded-full transition-all ${
                    contextUsage.usagePercent > 85 ? 'bg-amber-400' : 'bg-brand-500'
                  }`}
                  style={{ width: `${Math.max(4, contextUsage.usagePercent)}%` }}
                />
              </div>
              <span>{contextUsage.usagePercent}%</span>
            </div>
          )}

          {hardware && (
            <div
              title={`${hardware.ramMessage} (${hardware.freeRamGB} GB free / ${hardware.totalRamGB} GB total)`}
              className={`hidden lg:flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] ${
                isDark ? 'bg-slate-900 text-slate-400 border border-slate-800' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Cpu className="h-3.5 w-3.5 opacity-70" />
              <span className={`h-2 w-2 rounded-full ${ramColor}`} />
              <span>{hardware.freeRamGB} GB free</span>
            </div>
          )}
        </div>
      </header>

      {/* Low RAM Banner */}
      {hardware?.ramStatus === 'critical' && (
        <div className="border-b border-amber-500/20 bg-amber-500/10 px-4 py-1.5 text-center text-xs text-amber-300">
          {hardware.ramMessage}
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 && !isStreaming ? (
            <div className="flex flex-col items-center justify-center pt-10 text-center">
              <BrandIcon size={58} className="mb-4 shadow-lg shadow-brand-500/20" />
              <h2 className={`text-2xl font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Hi! I&apos;m BackupBuddy
              </h2>
              <p className={`mt-2 max-w-md text-sm leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Your private AI assistant running 100% offline on this laptop. No internet, no accounts, and nothing ever leaves your computer.
              </p>

              <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                {STARTERS.map((s) => {
                  const Icon = s.icon;
                  return (
                    <button
                      key={s.title}
                      onClick={() => onSend(s.prompt)}
                      className={`group flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                        isDark
                          ? 'border-slate-800 bg-slate-900/60 hover:border-brand-500/40 hover:bg-slate-900'
                          : 'border-slate-200 bg-slate-50 hover:border-brand-400 hover:bg-brand-50/40'
                      }`}
                    >
                      <div className="rounded-lg bg-brand-500/15 p-2 text-brand-400">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className={`text-sm font-medium ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                          {s.title}
                        </div>
                        <div className={`mt-0.5 line-clamp-2 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {s.prompt}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className={`mt-6 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${
                  isDark ? 'bg-slate-900 text-slate-400 border border-slate-800' : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-brand-400" />
                Tip: Type <code className="rounded bg-brand-500/15 px-1.5 py-0.5 text-brand-400">/remember My name is ...</code> anytime
              </div>
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <MessageBubble
                  key={m.id}
                  message={m}
                  isDark={isDark}
                  isLastAssistant={m.id === lastAssistantId}
                  onRemember={onRemember}
                  onRegenerate={m.role === 'assistant' ? () => onRegenerate(m.id) : undefined}
                  onEditResend={
                    m.role === 'user' ? (newContent) => onEditResend(m.id, newContent) : undefined
                  }
                />
              ))}

              {isStreaming && (
                <MessageBubble
                  message={{
                    id: 'streaming',
                    conversationId: conversation?.id || '',
                    role: 'assistant',
                    content: streamingContent,
                    thinking: streamingThinking,
                    tokenEstimate: 0,
                    createdAt: Date.now(),
                  }}
                  isStreaming
                  isDark={isDark}
                  onRemember={onRemember}
                />
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="shrink-0 px-4 pb-4 pt-2">
        <div className="mx-auto max-w-3xl">
          {/* Friendly Microphone Error Banner */}
          {micError && (
            <div className="mb-2 flex items-start justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-amber-300">{micError.title}</div>
                <div className={isDark ? 'text-slate-300' : 'text-slate-700'}>{micError.detail}</div>
                {micError.canOpenWindowsSettings && (
                  <button
                    onClick={() => window.backupBuddy.openMicSettings()}
                    className="mt-1 inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/30"
                  >
                    <ExternalLink className="h-3 w-3" /> Open Windows Mic Settings
                  </button>
                )}
              </div>
              <button
                onClick={() => setMicError(null)}
                title="Dismiss"
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Live Recording Indicator */}
          {voicePhase === 'recording' && (
            <div
              className={`mb-2 rounded-xl border px-3.5 py-2 ${
                isDark
                  ? 'border-rose-500/40 bg-rose-500/10 text-slate-100'
                  : 'border-rose-300 bg-rose-50 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                  <span>
                    Listening (English) · {formatRecordingTime(recordSeconds)} / {formatRecordingTime(MAX_RECORDING_SECONDS)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCancelMic}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                      isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={stopAndTranscribeVoice}
                    className="rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-brand-500"
                  >
                    Stop &amp; Transcribe
                  </button>
                </div>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-700/30">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, (recordSeconds / MAX_RECORDING_SECONDS) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Loading / Transcribing Status */}
          {(voicePhase === 'loading' || voicePhase === 'transcribing') && (
            <div
              className={`mb-2 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                isDark
                  ? 'border-brand-500/30 bg-brand-500/10 text-brand-300'
                  : 'border-brand-200 bg-brand-50 text-brand-700'
              }`}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{voiceStatusMsg || (voicePhase === 'loading' ? 'Loading offline voice model…' : 'Transcribing your speech…')}</span>
            </div>
          )}

          <div
            className={`flex items-end gap-2 rounded-2xl border p-2 shadow-sm transition-colors focus-within:border-brand-500/60 ${
              isDark
                ? 'border-slate-800 bg-slate-900/90'
                : 'border-slate-300 bg-white'
            }`}
          >
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={1}
              placeholder="Ask BackupBuddy anything offline... (Enter to send)"
              className={`max-h-40 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm leading-relaxed focus:outline-none ${
                isDark ? 'text-slate-100 placeholder-slate-500' : 'text-slate-900 placeholder-slate-400'
              }`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
            />

            <button
              onClick={handleToggleMic}
              disabled={isStreaming || voicePhase === 'loading' || voicePhase === 'transcribing'}
              title={
                voicePhase === 'recording'
                  ? 'Stop recording and transcribe'
                  : 'Speak in English (100% offline)'
              }
              aria-label={voicePhase === 'recording' ? 'Stop recording' : 'Start offline voice input'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                voicePhase === 'recording'
                  ? 'bg-rose-600 text-white hover:bg-rose-500 animate-pulse'
                  : isDark
                  ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {voicePhase === 'loading' || voicePhase === 'transcribing' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : voicePhase === 'recording' ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            {isStreaming ? (
              <button
                onClick={onStop}
                title="Stop generating"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white transition-colors hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                onClick={submit}
                disabled={!input.trim()}
                title="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition-colors hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className={`mt-1.5 text-center text-[11px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
            BackupBuddy runs locally on your laptop · Click the Mic for offline English voice · <span className="font-medium">/remember</span> saves facts
          </p>
        </div>
      </div>
    </main>
  );
};
