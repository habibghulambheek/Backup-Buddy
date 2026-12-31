'use strict';

const fs = require('fs');
const path = require('path');

const WHISPER_MODEL_ID = 'onnx-community/whisper-tiny.en';

const MIME_TYPES = {
  '.wasm': 'application/wasm',
  '.mjs': 'application/javascript',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.onnx': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

function getWhisperAssetsRoot({ isPackaged = false, resourcesPath = '', baseDir = '' } = {}) {
  if (isPackaged && resourcesPath) {
    return path.join(resourcesPath, 'whisper');
  }
  const rootBase = baseDir || path.join(__dirname, '..');
  return path.join(rootBase, 'assets', 'whisper');
}

/**
 * Safely map a custom protocol URL like:
 *   bb-local://models/onnx-community/whisper-tiny.en/config.json
 *   bb-local://ort-wasm/ort-wasm-simd-threaded.wasm
 * to an absolute local file path strictly within rootDir.
 */
function resolveWhisperProtocolPath(requestUrl, rootDir) {
  if (typeof requestUrl !== 'string') return null;
  // Reject raw or percent-encoded path traversal segments before URL normalization strips them
  if (/(^|[\\/])\.\.([\\/]|$)/.test(requestUrl) || /%2e%2e/i.test(requestUrl)) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'bb-local:') return null;

  const bucket = parsed.hostname;
  if (bucket !== 'models' && bucket !== 'ort-wasm') return null;

  let decodedRel;
  try {
    decodedRel = decodeURIComponent(parsed.pathname || '');
  } catch {
    return null;
  }

  // Strip leading slashes and reject null bytes or backslashes
  const cleaned = decodedRel.replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0') || cleaned.includes('\\')) return null;

  const allowedRoot = path.resolve(rootDir, bucket);
  const targetPath = path.resolve(allowedRoot, cleaned);

  // Strict directory-traversal protection
  const prefix = allowedRoot.endsWith(path.sep) ? allowedRoot : allowedRoot + path.sep;
  if (!targetPath.startsWith(prefix)) return null;

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  return { filePath: targetPath, contentType };
}

/**
 * Verify all required quantized Whisper tiny.en model files & WASM runtime exist locally.
 */
function verifyBundledWhisperAssets(rootDir) {
  const modelDir = path.join(rootDir, 'models', WHISPER_MODEL_ID);
  const wasmDir = path.join(rootDir, 'ort-wasm');

  const requiredFiles = [
    path.join(modelDir, 'config.json'),
    path.join(modelDir, 'preprocessor_config.json'),
    path.join(modelDir, 'tokenizer.json'),
    path.join(modelDir, 'onnx', 'encoder_model_quantized.onnx'),
    path.join(modelDir, 'onnx', 'decoder_model_merged_quantized.onnx'),
  ];

  const missing = [];
  for (const file of requiredFiles) {
    if (!fs.existsSync(file) || fs.statSync(file).size === 0) {
      missing.push(path.relative(rootDir, file));
    }
  }

  let hasWasm = false;
  let hasMjs = false;
  if (fs.existsSync(wasmDir)) {
    for (const entry of fs.readdirSync(wasmDir)) {
      const full = path.join(wasmDir, entry);
      if (fs.statSync(full).size === 0) continue;
      if (entry.endsWith('.wasm')) hasWasm = true;
      if (entry.endsWith('.mjs') || entry.endsWith('.js')) hasMjs = true;
    }
  }

  if (!hasWasm) missing.push('ort-wasm/*.wasm');
  if (!hasMjs) missing.push('ort-wasm/*.mjs');

  return {
    ok: missing.length === 0,
    modelId: WHISPER_MODEL_ID,
    rootDir,
    missing,
  };
}

module.exports = {
  WHISPER_MODEL_ID,
  getWhisperAssetsRoot,
  resolveWhisperProtocolPath,
  verifyBundledWhisperAssets,
};
