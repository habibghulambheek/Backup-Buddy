import WhisperWorker from '../workers/whisper.worker?worker&inline';
import { cleanTranscript, IDLE_UNLOAD_MS, MAX_RECORDING_SECONDS } from './voiceHelpers';

export type VoicePhase = 'idle' | 'recording' | 'loading' | 'transcribing';

interface PendingRequest {
  resolve: (value: any) => void;
  reject: (reason?: any) => void;
}

class OfflineVoiceService {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private pending = new Map<number, PendingRequest>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private loaded = false;
  private loadedListeners = new Set<(loaded: boolean) => void>();
  private statusCallback: ((phase: VoicePhase, message?: string) => void) | null = null;

  private mediaStream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private recordTimer: ReturnType<typeof setInterval> | null = null;
  private elapsedSeconds = 0;

  isLoaded(): boolean {
    return this.loaded;
  }

  onLoadedChange(cb: (loaded: boolean) => void): () => void {
    this.loadedListeners.add(cb);
    return () => this.loadedListeners.delete(cb);
  }

  private setLoaded(value: boolean) {
    if (this.loaded === value) return;
    this.loaded = value;
    for (const cb of this.loadedListeners) {
      cb(value);
    }
  }

  private clearIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private resetIdleTimer() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.unload();
    }, IDLE_UNLOAD_MS);
  }

  private ensureWorker(): Worker {
    this.clearIdleTimer();
    if (this.worker) return this.worker;

    const worker = new WhisperWorker();
    worker.onmessage = (event: MessageEvent<any>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'status') {
        if (msg.stage === 'loading' && this.statusCallback) {
          this.statusCallback('loading', msg.message);
        } else if (msg.stage === 'transcribing' && this.statusCallback) {
          this.statusCallback('transcribing', msg.message);
        } else if (msg.stage === 'ready') {
          this.setLoaded(true);
        }
        return;
      }

      if (msg.type === 'result') {
        const req = this.pending.get(msg.id);
        if (req) {
          this.pending.delete(msg.id);
          req.resolve(msg);
        }
        return;
      }

      if (msg.type === 'error') {
        const req = this.pending.get(msg.id);
        if (req) {
          this.pending.delete(msg.id);
          req.reject(new Error(msg.error || 'Voice transcription failed.'));
        }
      }
    };

    worker.onerror = (err) => {
      for (const req of this.pending.values()) {
        req.reject(new Error(err.message || 'Offline voice worker crashed.'));
      }
      this.pending.clear();
      this.unload();
    };

    this.worker = worker;
    return worker;
  }

  private postRequest<T = any>(
    message: Record<string, any>,
    transfer?: Transferable[]
  ): Promise<T> {
    const worker = this.ensureWorker();
    const id = this.nextRequestId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      if (transfer && transfer.length > 0) {
        worker.postMessage({ ...message, id }, transfer);
      } else {
        worker.postMessage({ ...message, id });
      }
    });
  }

  private stopMediaTracks() {
    if (this.recordTimer) {
      clearInterval(this.recordTimer);
      this.recordTimer = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.mediaStream = null;
    }
  }

  async startRecording(
    onTick: (seconds: number) => void,
    onAutoStop: () => void
  ): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone recording is not available on this device.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    this.mediaStream = stream;
    this.chunks = [];
    this.elapsedSeconds = 0;

    let mimeType = '';
    if (typeof MediaRecorder !== 'undefined') {
      if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
        mimeType = 'audio/webm;codecs=opus';
      } else if (MediaRecorder.isTypeSupported('audio/webm')) {
        mimeType = 'audio/webm';
      }
    }

    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    this.mediaRecorder = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    recorder.start(250);
    onTick(0);

    // Lazily spawn & warm up Whisper tiny.en WASM in the background while user speaks
    this.clearIdleTimer();
    this.postRequest({ type: 'load' }).catch(() => {
      // Actual error will surface cleanly when transcribing
    });

    this.recordTimer = setInterval(() => {
      this.elapsedSeconds += 1;
      onTick(this.elapsedSeconds);
      if (this.elapsedSeconds >= MAX_RECORDING_SECONDS) {
        if (this.recordTimer) {
          clearInterval(this.recordTimer);
          this.recordTimer = null;
        }
        onAutoStop();
      }
    }, 1000);
  }

  private async decodeTo16kMono(blob: Blob): Promise<Float32Array> {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const audioCtx = new AudioCtx();
    try {
      const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
      const targetRate = 16000;
      const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
      const offline = new OfflineAudioContext(1, frameCount, targetRate);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      // Clone out of rendered buffer so it can be cleanly transferred to Worker
      return new Float32Array(rendered.getChannelData(0));
    } finally {
      await audioCtx.close().catch(() => {});
    }
  }

  async stopAndTranscribe(onPhaseChange: (phase: VoicePhase, message?: string) => void): Promise<string> {
    const recorder = this.mediaRecorder;
    if (!recorder) return '';

    this.statusCallback = onPhaseChange;
    const mimeType = recorder.mimeType || 'audio/webm';

    const blob = await new Promise<Blob>((resolve) => {
      const finalize = () => {
        this.stopMediaTracks();
        this.mediaRecorder = null;
        resolve(new Blob(this.chunks, { type: mimeType }));
      };

      if (recorder.state === 'inactive') {
        finalize();
        return;
      }

      recorder.onstop = finalize;
      try {
        recorder.stop();
      } catch {
        finalize();
      }
    });

    if (blob.size === 0) {
      this.statusCallback = null;
      this.resetIdleTimer();
      return '';
    }

    onPhaseChange(this.loaded ? 'transcribing' : 'loading', this.loaded ? 'Transcribing your speech…' : 'Loading offline voice model…');

    try {
      const audio16k = await this.decodeTo16kMono(blob);
      const result = await this.postRequest<{ ok: boolean; text?: string }>(
        { type: 'transcribe', audio: audio16k },
        [audio16k.buffer]
      );
      this.setLoaded(true);
      this.resetIdleTimer();
      return cleanTranscript(result.text || '');
    } finally {
      this.statusCallback = null;
    }
  }

  cancelRecording() {
    const recorder = this.mediaRecorder;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    this.mediaRecorder = null;
    this.chunks = [];
    this.stopMediaTracks();
    this.elapsedSeconds = 0;
    this.statusCallback = null;
    if (this.worker) {
      this.resetIdleTimer();
    }
  }

  unload() {
    this.clearIdleTimer();
    this.cancelRecording();

    if (this.worker) {
      const oldWorker = this.worker;
      this.worker = null;
      for (const req of this.pending.values()) {
        req.reject(new Error('Voice model unloaded to free memory.'));
      }
      this.pending.clear();
      // Terminate immediately so Windows reclaims 100% of WASM linear memory
      try {
        oldWorker.terminate();
      } catch {
        // ignore
      }
    }
    this.setLoaded(false);
  }
}

export const voiceService = new OfflineVoiceService();
