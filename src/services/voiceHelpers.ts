export const MAX_RECORDING_SECONDS = 120;
export const IDLE_UNLOAD_MS = 3 * 60 * 1000;

export interface MicErrorInfo {
  title: string;
  detail: string;
  canOpenWindowsSettings: boolean;
}

export function cleanTranscript(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .replace(/\[(?:blank[_\s]*audio|inaudible|music|silence|applause|laughter|no\s*speech)\]/gi, ' ')
    .replace(/\((?:silence|inaudible|music|applause|laughter|no\s*speech|blank[_\s]*audio)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mergeTranscriptIntoDraft(existingDraft: string, transcript: string): string {
  const cleanNew = cleanTranscript(transcript);
  if (!cleanNew) return existingDraft || '';
  const current = String(existingDraft || '');
  if (!current.trim()) return cleanNew;
  const needsSpace = !/\s$/.test(current);
  return `${current}${needsSpace ? ' ' : ''}${cleanNew}`;
}

export function formatRecordingTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatMicError(err: unknown): MicErrorInfo {
  const e = err as { name?: string; message?: string } | null;
  const name = e?.name || '';
  const message = e?.message || '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /permission denied/i.test(message)) {
    return {
      title: 'Microphone access is blocked',
      detail:
        'Open Windows Settings → Privacy & security → Microphone, turn on "Microphone access" and "Let desktop apps access your microphone", then click the Mic button again.',
      canOpenWindowsSettings: true,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /requested device not found/i.test(message)) {
    return {
      title: 'No microphone was found',
      detail:
        'Plug in a microphone or headset, make sure it is enabled in Windows Sound settings, and try again.',
      canOpenWindowsSettings: false,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      title: 'Microphone is busy',
      detail:
        'Another app (such as Zoom, Teams, or Discord) is currently using your microphone. Close that app and try again.',
      canOpenWindowsSettings: false,
    };
  }

  return {
    title: 'Could not start voice recording',
    detail: message || 'Please check your microphone connection and try again.',
    canOpenWindowsSettings: false,
  };
}
