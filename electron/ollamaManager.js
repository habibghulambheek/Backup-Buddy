'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';

class OllamaManager {
  constructor(baseUrl = DEFAULT_OLLAMA_URL) {
    this.baseUrl = baseUrl;
    this.childProcess = null;
    this.spawnedByApp = false;
    this.activeChatController = null;
    this.activePullController = null;
    this.activeModel = null;
  }

  findBundledInstaller() {
    const candidates = [];
    if (process.resourcesPath) {
      candidates.push(path.join(process.resourcesPath, 'offline-bundle', 'OllamaSetup.exe'));
      candidates.push(path.join(path.dirname(process.execPath), 'OllamaSetup.exe'));
    }
    candidates.push(path.join(__dirname, '..', 'offline-bundle', 'OllamaSetup.exe'));
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return null;
  }

  findOllamaBinary() {
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const candidates = [
      path.join(localAppData, 'Programs', 'Ollama', 'ollama.exe'),
      path.join(programFiles, 'Ollama', 'ollama.exe'),
      '/usr/local/bin/ollama',
      '/opt/homebrew/bin/ollama',
    ];
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which';
      const out = execFileSync(cmd, ['ollama'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 2000,
      });
      const first = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find(Boolean);
      if (first && fs.existsSync(first)) return first;
    } catch {
      // not on PATH
    }
    return null;
  }

  async isRunning(timeoutMs = 1500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { signal: controller.signal });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async ensureRunning({ maxWaitMs = 15000 } = {}) {
    if (await this.isRunning()) {
      return {
        running: true,
        installed: true,
        spawnedByApp: this.spawnedByApp,
        binaryPath: this.findOllamaBinary(),
        bundledInstallerPath: this.findBundledInstaller(),
      };
    }

    const binaryPath = this.findOllamaBinary();
    if (!binaryPath) {
      return {
        running: false,
        installed: false,
        spawnedByApp: false,
        binaryPath: null,
        bundledInstallerPath: this.findBundledInstaller(),
      };
    }

    // Spawn Ollama silently with safe low-RAM environment limits
    try {
      this.childProcess = spawn(binaryPath, ['serve'], {
        windowsHide: true,
        detached: false,
        stdio: 'ignore',
        env: {
          ...process.env,
          OLLAMA_MAX_LOADED_MODELS: '1',
          OLLAMA_NUM_PARALLEL: '1',
          OLLAMA_KEEP_ALIVE: '5m',
        },
      });
      this.spawnedByApp = true;
      this.childProcess.on('exit', () => {
        this.childProcess = null;
        this.spawnedByApp = false;
      });
    } catch (err) {
      return {
        running: false,
        installed: true,
        spawnedByApp: false,
        binaryPath,
        bundledInstallerPath: this.findBundledInstaller(),
        error: err.message,
      };
    }

    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      if (await this.isRunning(1000)) {
        return {
          running: true,
          installed: true,
          spawnedByApp: this.spawnedByApp,
          binaryPath,
          bundledInstallerPath: this.findBundledInstaller(),
        };
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    return {
      running: false,
      installed: true,
      spawnedByApp: this.spawnedByApp,
      binaryPath,
      bundledInstallerPath: this.findBundledInstaller(),
      error: 'Ollama did not finish starting in time. Please click Retry.',
    };
  }

  async listModels() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { signal: controller.signal });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.models || []).map((m) => ({
        name: m.name,
        sizeGB: Math.round(((m.size || 0) / 1024 ** 3) * 100) / 100,
        modifiedAt: m.modified_at || null,
        family: (m.details && m.details.family) || '',
        parameterSize: (m.details && m.details.parameter_size) || '',
      }));
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async pullModel(modelName, onProgress) {
    this.cancelPull();
    const controller = new AbortController();
    this.activePullController = controller;

    try {
      const res = await fetch(`${this.baseUrl}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelName, stream: true }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `Download failed (HTTP ${res.status})`);
      }

      await this._readNdjsonStream(res.body, (json) => {
        if (json.error) throw new Error(json.error);
        const total = Number(json.total || 0);
        const completed = Number(json.completed || 0);
        const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
        if (onProgress) {
          onProgress({
            model: modelName,
            status: json.status || 'Downloading...',
            completed,
            total,
            percent,
          });
        }
      });

      return { ok: true, model: modelName };
    } finally {
      if (this.activePullController === controller) {
        this.activePullController = null;
      }
    }
  }

  cancelPull() {
    if (this.activePullController) {
      this.activePullController.abort();
      this.activePullController = null;
    }
  }

  stopGeneration() {
    if (this.activeChatController) {
      this.activeChatController.abort();
      this.activeChatController = null;
      return true;
    }
    return false;
  }

  async streamChat({
    model,
    messages,
    options = {},
    think = false,
    keepAlive = '5m',
    onChunk,
    onDone,
    onError,
  }) {
    this.stopGeneration();
    const controller = new AbortController();
    this.activeChatController = controller;
    this.activeModel = model;

    let fullContent = '';
    let fullThinking = '';
    let aborted = false;

    const payload = {
      model,
      messages,
      stream: true,
      keep_alive: keepAlive,
      options: {
        num_ctx: options.numCtx || 4096,
        num_thread: options.numThread || 4,
        num_predict: options.numPredict || 1024,
        temperature: typeof options.temperature === 'number' ? options.temperature : 0.7,
      },
    };
    if (typeof think === 'boolean') {
      payload.think = think;
    }

    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(errText || `Ollama returned HTTP ${res.status}`);
      }

      let meta = {};
      await this._readNdjsonStream(res.body, (json) => {
        if (json.error) throw new Error(json.error);
        const msg = json.message || {};
        const deltaContent = msg.content || '';
        const deltaThinking = msg.thinking || '';

        if (deltaThinking) fullThinking += deltaThinking;
        if (deltaContent) fullContent += deltaContent;

        if (deltaContent || deltaThinking) {
          if (onChunk) {
            onChunk({
              deltaContent,
              deltaThinking,
              content: fullContent,
              thinking: fullThinking,
            });
          }
        }
        if (json.done) {
          meta = {
            evalCount: json.eval_count || 0,
            promptEvalCount: json.prompt_eval_count || 0,
            totalDurationMs: json.total_duration ? Math.round(json.total_duration / 1e6) : 0,
          };
        }
      });

      if (onDone) {
        onDone({ content: fullContent, thinking: fullThinking, aborted: false, ...meta });
      }
      return { content: fullContent, thinking: fullThinking, aborted: false, ...meta };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        aborted = true;
        if (onDone) {
          onDone({ content: fullContent, thinking: fullThinking, aborted: true });
        }
        return { content: fullContent, thinking: fullThinking, aborted: true };
      }
      if (onError) onError(err);
      throw err;
    } finally {
      if (this.activeChatController === controller) {
        this.activeChatController = null;
      }
    }
  }

  async runOneShot({ model, messages, numPredict = 200, numCtx = 2048, numThread = 4 }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          think: false,
          keep_alive: '5m',
          options: {
            num_ctx: numCtx,
            num_thread: numThread,
            num_predict: numPredict,
            temperature: 0.3,
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) return '';
      const data = await res.json();
      return (data.message && data.message.content) || '';
    } catch {
      return '';
    } finally {
      clearTimeout(timer);
    }
  }

  async unloadModel(modelName) {
    const target = modelName || this.activeModel;
    if (!target) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: target, keep_alive: 0 }),
        signal: controller.signal,
      });
      if (target === this.activeModel) this.activeModel = null;
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async shutdown() {
    this.stopGeneration();
    this.cancelPull();
    if (this.activeModel) {
      await this.unloadModel(this.activeModel);
    }
    if (this.childProcess && this.spawnedByApp) {
      try {
        this.childProcess.kill();
      } catch {
        // ignore
      }
      this.childProcess = null;
      this.spawnedByApp = false;
    }
  }

  async _readNdjsonStream(body, onLine) {
    if (!body) return;
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        const parsed = JSON.parse(line);
        onLine(parsed);
      }
    }

    const tail = buffer.trim();
    if (tail) {
      onLine(JSON.parse(tail));
    }
  }
}

module.exports = {
  OllamaManager,
  DEFAULT_OLLAMA_URL,
};
