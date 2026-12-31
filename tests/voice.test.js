'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const {
  WHISPER_MODEL_ID,
  getWhisperAssetsRoot,
  resolveWhisperProtocolPath,
  verifyBundledWhisperAssets,
} = require('../electron/whisperAssets');

const {
  MAX_RECORDING_SECONDS,
  IDLE_UNLOAD_MS,
  cleanTranscript,
  mergeTranscriptIntoDraft,
  formatRecordingTime,
  formatMicError,
} = require('../electron/voiceHelpers');

test('whisperAssets resolves bb-local URLs safely and blocks directory traversal', () => {
  const root = path.join('C:', 'fake', 'whisper');

  const modelFile = resolveWhisperProtocolPath(
    `bb-local://models/${WHISPER_MODEL_ID}/config.json`,
    root
  );
  assert.ok(modelFile);
  assert.equal(modelFile.contentType, 'application/json');
  assert.ok(modelFile.filePath.endsWith(path.join('models', 'onnx-community', 'whisper-tiny.en', 'config.json')));

  const wasmFile = resolveWhisperProtocolPath(
    'bb-local://ort-wasm/ort-wasm-simd-threaded.wasm',
    root
  );
  assert.ok(wasmFile);
  assert.equal(wasmFile.contentType, 'application/wasm');

  const onnxFile = resolveWhisperProtocolPath(
    `bb-local://models/${WHISPER_MODEL_ID}/onnx/encoder_model_quantized.onnx`,
    root
  );
  assert.ok(onnxFile);
  assert.equal(onnxFile.contentType, 'application/octet-stream');

  // Block path traversal & unknown buckets/protocols
  assert.equal(resolveWhisperProtocolPath('bb-local://models/../../secret.txt', root), null);
  assert.equal(resolveWhisperProtocolPath('bb-local://models/%2e%2e/%2e%2e/secret.txt', root), null);
  assert.equal(resolveWhisperProtocolPath('bb-local://other/file.js', root), null);
  assert.equal(resolveWhisperProtocolPath('https://huggingface.co/model.onnx', root), null);

  assert.equal(
    getWhisperAssetsRoot({ isPackaged: true, resourcesPath: 'C:\\App\\resources' }),
    path.join('C:\\App\\resources', 'whisper')
  );
});

test('bundled Whisper tiny.en quantized model and WASM runtime files are present and non-empty', () => {
  const root = getWhisperAssetsRoot({ isPackaged: false, baseDir: path.join(__dirname, '..') });
  const result = verifyBundledWhisperAssets(root);
  assert.equal(result.ok, true, `Missing bundled Whisper assets: ${result.missing.join(', ')}`);
});

test('voiceHelpers enforce limits, clean transcripts, format timers, and produce friendly mic errors', () => {
  assert.equal(MAX_RECORDING_SECONDS, 120);
  assert.equal(IDLE_UNLOAD_MS, 180000);

  assert.equal(formatRecordingTime(0), '0:00');
  assert.equal(formatRecordingTime(9), '0:09');
  assert.equal(formatRecordingTime(65), '1:05');
  assert.equal(formatRecordingTime(120), '2:00');

  assert.equal(cleanTranscript('  [BLANK_AUDIO]  Hello   BackupBuddy! (music)  '), 'Hello BackupBuddy!');
  assert.equal(cleanTranscript('[inaudible]'), '');

  assert.equal(mergeTranscriptIntoDraft('', 'Hello world'), 'Hello world');
  assert.equal(mergeTranscriptIntoDraft('Please explain', 'how solar works.'), 'Please explain how solar works.');
  assert.equal(mergeTranscriptIntoDraft('Hi ', 'there.'), 'Hi there.');

  const blocked = formatMicError({ name: 'NotAllowedError', message: 'Permission denied' });
  assert.equal(blocked.canOpenWindowsSettings, true);
  assert.match(blocked.detail, /Windows Settings/i);

  const missing = formatMicError({ name: 'NotFoundError' });
  assert.equal(missing.canOpenWindowsSettings, false);
  assert.match(missing.title, /No microphone/i);

  const busy = formatMicError({ name: 'NotReadableError' });
  assert.match(busy.title, /busy/i);
});
