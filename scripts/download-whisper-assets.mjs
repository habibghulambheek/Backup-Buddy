/**
 * Build-time helper to bundle 100% offline Whisper tiny.en (quantized q8)
 * model files and pure-WASM onnxruntime-web runtime into assets/whisper/.
 *
 * Run once before building/packaging:
 *   npm run prepare:whisper
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const MODEL_ID = 'onnx-community/whisper-tiny.en';
const OUT_ROOT = path.join(ROOT, 'assets', 'whisper');
const OUT_MODEL_DIR = path.join(OUT_ROOT, 'models', MODEL_ID);
const OUT_WASM_DIR = path.join(OUT_ROOT, 'ort-wasm');

const REQUIRED_ONNX = new Set([
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
]);

function findOrtWasmDist() {
  const candidates = [
    path.join(ROOT, 'node_modules', 'onnxruntime-web', 'dist'),
    path.join(ROOT, 'node_modules', '@huggingface', 'transformers', 'node_modules', 'onnxruntime-web', 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error('Could not find onnxruntime-web/dist. Run npm install first.');
}

function copyOrtWasmFiles() {
  const srcDir = findOrtWasmDist();
  fs.mkdirSync(OUT_WASM_DIR, { recursive: true });

  const entries = fs.readdirSync(srcDir);
  // Keep only pure WASM runtime files (no maps, no d.ts, no giant ort.all bundles, no webgpu/jsep extras)
  const selected = entries.filter((name) => {
    if (!name.startsWith('ort-wasm')) return false;
    if (name.endsWith('.map') || name.endsWith('.d.ts')) return false;
    // Skip jsep/asyncify webgpu variants to keep the installer lean
    if (name.includes('.jsep.') || name.includes('.asyncify.')) return false;
    return name.endsWith('.wasm') || name.endsWith('.mjs') || name.endsWith('.js');
  });

  if (selected.length === 0) {
    throw new Error(`No ort-wasm*.wasm/.mjs files found in ${srcDir}`);
  }

  let totalBytes = 0;
  console.log(`\nCopying ONNX Runtime WASM files from ${srcDir}`);
  for (const name of selected.sort()) {
    const src = path.join(srcDir, name);
    const dest = path.join(OUT_WASM_DIR, name);
    fs.copyFileSync(src, dest);
    const size = fs.statSync(dest).size;
    totalBytes += size;
    console.log(`  - ort-wasm/${name} (${(size / 1024 / 1024).toFixed(2)} MB)`);
  }
  return totalBytes;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'BackupBuddy-AssetBundler/1.0' } });
  if (!res.ok) throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  return res.json();
}

async function downloadFile(url, destPath, expectedSize = 0) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  if (fs.existsSync(destPath)) {
    const existingSize = fs.statSync(destPath).size;
    if (existingSize > 0 && (!expectedSize || existingSize === expectedSize)) {
      console.log(`  [skip] ${path.relative(OUT_ROOT, destPath)} (${(existingSize / 1024 / 1024).toFixed(2)} MB)`);
      return existingSize;
    }
  }

  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'BackupBuddy-AssetBundler/1.0' },
  });
  if (!res.ok) throw new Error(`Download failed for ${url}: HTTP ${res.status}`);

  const tmpPath = `${destPath}.tmp`;
  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, destPath);
  console.log(`  [done] ${path.relative(OUT_ROOT, destPath)} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
  return buf.length;
}

async function downloadModelFiles() {
  console.log(`\nChecking HuggingFace repository: ${MODEL_ID}`);
  const rootTree = await fetchJson(`https://huggingface.co/api/models/${MODEL_ID}/tree/main`);
  const onnxTree = await fetchJson(`https://huggingface.co/api/models/${MODEL_ID}/tree/main/onnx`);

  const filesToDownload = [];

  for (const item of rootTree) {
    if (item.type !== 'file') continue;
    const p = item.path;
    if (p.endsWith('.json') || p.endsWith('.txt')) {
      filesToDownload.push({ path: p, size: item.size || 0 });
    }
  }

  for (const item of onnxTree) {
    if (item.type !== 'file') continue;
    if (REQUIRED_ONNX.has(item.path)) {
      filesToDownload.push({ path: item.path, size: item.size || 0 });
    }
  }

  for (const req of REQUIRED_ONNX) {
    if (!filesToDownload.some((f) => f.path === req)) {
      throw new Error(`Required quantized ONNX file missing from HuggingFace repo: ${req}`);
    }
  }

  let totalBytes = 0;
  for (const f of filesToDownload) {
    const url = `https://huggingface.co/${MODEL_ID}/resolve/main/${f.path}`;
    const dest = path.join(OUT_MODEL_DIR, f.path);
    totalBytes += await downloadFile(url, dest, f.size);
  }
  return totalBytes;
}

async function main() {
  const wasmBytes = copyOrtWasmFiles();
  const modelBytes = await downloadModelFiles();
  const totalMB = ((wasmBytes + modelBytes) / 1024 / 1024).toFixed(2);
  console.log(`\nAll offline Whisper tiny.en WASM assets ready!`);
  console.log(`  WASM runtime : ${(wasmBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`  Model (q8)   : ${(modelBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`  Total bundled: ${totalMB} MB`);
  console.log(`  Location     : ${OUT_ROOT}`);
}

main().catch((err) => {
  console.error('\nAsset bundling failed:', err.message);
  process.exit(1);
});
