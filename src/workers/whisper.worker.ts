/// <reference lib="webworker" />

import { env, pipeline } from '@huggingface/transformers';

const MODEL_ID = 'onnx-community/whisper-tiny.en';

// Strictly 100% offline: never touch HuggingFace or any external CDN at runtime.
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.useBrowserCache = false;
env.localModelPath = 'bb-local://models/';

if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
  // Explicitly point to the lean 10.6 MB pure-WASM SIMD runtime (no 21 MB WebGPU/JSEP needed)
  env.backends.onnx.wasm.wasmPaths = {
    mjs: 'bb-local://ort-wasm/ort-wasm-simd-threaded.mjs',
    wasm: 'bb-local://ort-wasm/ort-wasm-simd-threaded.wasm',
  };
  // Single-thread SIMD: works reliably without COOP/COEP SharedArrayBuffer and keeps CPU responsive on 8 GB laptops
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
}

type WorkerRequest =
  | { type: 'load'; id: number }
  | { type: 'transcribe'; id: number; audio: Float32Array }
  | { type: 'dispose'; id: number };

let transcriberPromise: Promise<any> | null = null;
let transcriberInstance: any = null;

async function ensureTranscriber() {
  if (transcriberInstance) return transcriberInstance;
  if (!transcriberPromise) {
    self.postMessage({ type: 'status', stage: 'loading', message: 'Loading offline voice model…' });
    transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      local_files_only: true,
    })
      .then((inst) => {
        transcriberInstance = inst;
        self.postMessage({ type: 'status', stage: 'ready', message: 'Offline voice model ready' });
        return inst;
      })
      .catch((err) => {
        transcriberPromise = null;
        transcriberInstance = null;
        throw err;
      });
  }
  return transcriberPromise;
}

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  try {
    if (msg.type === 'load') {
      await ensureTranscriber();
      self.postMessage({ type: 'result', id: msg.id, ok: true });
      return;
    }

    if (msg.type === 'transcribe') {
      const transcriber = await ensureTranscriber();
      self.postMessage({ type: 'status', stage: 'transcribing', message: 'Transcribing your speech…' });

      // NOTE: whisper-tiny.en is strictly English-only — do NOT pass language or task options!
      const output = await transcriber(msg.audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false,
      });

      const text = typeof output === 'string' ? output : (output && output.text) || '';
      self.postMessage({ type: 'result', id: msg.id, ok: true, text });
      return;
    }

    if (msg.type === 'dispose') {
      if (transcriberInstance && typeof transcriberInstance.dispose === 'function') {
        await transcriberInstance.dispose();
      }
      transcriberInstance = null;
      transcriberPromise = null;
      self.postMessage({ type: 'result', id: msg.id, ok: true });
    }
  } catch (err: any) {
    self.postMessage({
      type: 'error',
      id: msg.id,
      error: (err && err.message) || String(err || 'Offline voice transcription failed.'),
    });
  }
});
