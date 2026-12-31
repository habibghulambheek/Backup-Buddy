'use strict';

const MAX_RECORDING_SECONDS = 120; // 2-minute hard cap
const IDLE_UNLOAD_MS = 3 * 60 * 1000; // Auto-unload Whisper after 3 minutes of inactivity

/**
 * Clean Whisper tiny.en output by removing common silence/non-speech markers.
 */
function cleanTranscript(raw) {
  if (!raw) return '';
  let text = String(raw);
  // Remove bracketed/parenthesized non-speech tags like [BLANK_AUDIO], [Music], (silence)
  text = text.replace(/\[(?:blank[_\s]*audio|inaudible|music|silence|applause|laughter|no\s*speech)\]/gi, ' ');
  text = text.replace(/\((?:silence|inaudible|music|applause|laughter|no\s*speech|blank[_\s]*audio)\)/gi, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

/**
 * Append a new transcript cleanly into an existing input box draft without auto-sending.
 */
function mergeTranscriptIntoDraft(existingDraft, transcript) {
  const cleanNew = cleanTranscript(transcript);
  if (!cleanNew) return existingDraft || '';
  const current = String(existingDraft || '');
  if (!current.trim()) return cleanNew;
  const needsSpace = !/\s$/.test(current);
  return `${current}${needsSpace ? ' ' : ''}${cleanNew}`;
}

/**
 * Format elapsed seconds as M:SS (e.g., 0 -> "0:00", 75 -> "1:15", 120 -> "2:00").
 */
function formatRecordingTime(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Convert browser/Electron microphone errors into friendly plain-English guidance for Windows users.
 */
function formatMicError(err) {
  const name = (err && err.name) || '';
  const message = (err && err.message) || '';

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

module.exports = {
  MAX_RECORDING_SECONDS,
  IDLE_UNLOAD_MS,
  cleanTranscript,
  mergeTranscriptIntoDraft,
  formatRecordingTime,
  formatMicError,
};
