'use strict';

const os = require('os');

const MODEL_CATALOG = [
  {
    id: 'gemma3:1b',
    name: 'Gemma 3 (1B)',
    tag: 'Ultra-Light',
    diskSizeGB: 0.8,
    estimatedRamGB: 1.4,
    minRamGB: 4,
    supportsThinking: false,
    description: 'Fastest & lightest option. Best for older laptops or heavy multitasking.',
  },
  {
    id: 'qwen2.5:1.5b',
    name: 'Qwen 2.5 (1.5B)',
    tag: 'Light',
    diskSizeGB: 1.0,
    estimatedRamGB: 1.7,
    minRamGB: 6,
    supportsThinking: false,
    description: 'Very crisp, snappy replies for everyday writing and Q&A.',
  },
  {
    id: 'qwen3:1.7b',
    name: 'Qwen 3 (1.7B)',
    tag: 'Recommended',
    diskSizeGB: 1.4,
    estimatedRamGB: 2.0,
    minRamGB: 7,
    supportsThinking: true,
    description: 'Best trade-off between RAM safety and smart reasoning. Supports Fast & Deep Think modes.',
  },
  {
    id: 'llama3.2:3b',
    name: 'Llama 3.2 (3B)',
    tag: 'Larger (16GB+)',
    diskSizeGB: 2.0,
    estimatedRamGB: 3.1,
    minRamGB: 12,
    supportsThinking: false,
    description: 'Richer answers for laptops with 12–16 GB RAM or when heavy apps are closed.',
  },
];

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Compute hardware capabilities and safe anti-hang defaults for Ollama.
 * Accepts optional overrides for deterministic unit testing.
 */
function getHardwareProfile(overrides = {}) {
  const totalBytes =
    typeof overrides.totalMemoryBytes === 'number' ? overrides.totalMemoryBytes : os.totalmem();
  const freeBytes =
    typeof overrides.freeMemoryBytes === 'number' ? overrides.freeMemoryBytes : os.freemem();
  const cpus = Array.isArray(overrides.cpus) ? overrides.cpus : os.cpus();

  const totalRamGB = round2(totalBytes / 1024 ** 3);
  const freeRamGB = round2(freeBytes / 1024 ** 3);
  const logicalCores = Math.max(2, cpus.length || 4);
  const physicalCores =
    typeof overrides.physicalCores === 'number'
      ? Math.max(2, overrides.physicalCores)
      : Math.max(2, Math.floor(logicalCores / 2));
  const cpuModel = (cpus[0] && cpus[0].model) || 'CPU';

  let tier;
  let recommendedModel;
  let alternateRecommended = null;
  let numCtx;
  let numThread;
  let numPredict;
  let maxSafeRamGB;

  if (totalRamGB < 7) {
    tier = 'ultra-light';
    recommendedModel = 'gemma3:1b';
    numCtx = 2048;
    numThread = Math.max(2, Math.floor(physicalCores * 0.6));
    numPredict = 768;
    maxSafeRamGB = 1.6;
  } else if (totalRamGB < 14) {
    tier = 'balanced-8gb';
    recommendedModel = 'qwen3:1.7b';
    alternateRecommended = 'gemma3:1b';
    numCtx = 4096;
    numThread = Math.max(2, Math.min(physicalCores - 1, Math.round(physicalCores * 0.65)));
    numPredict = 1024;
    maxSafeRamGB = 2.3;
  } else {
    tier = 'high-ram';
    recommendedModel = 'qwen3:1.7b';
    alternateRecommended = 'llama3.2:3b';
    numCtx = 8192;
    numThread = Math.max(4, Math.floor(physicalCores * 0.7));
    numPredict = 1536;
    maxSafeRamGB = 4.0;
  }

  let ramStatus = 'ok';
  let ramMessage = 'Plenty of laptop RAM free';
  if (freeRamGB < 1.2) {
    ramStatus = 'critical';
    ramMessage = 'Laptop RAM is low — close heavy browser tabs or use Fast Mode to stay smooth.';
  } else if (freeRamGB < 2.2) {
    ramStatus = 'tight';
    ramMessage = 'Laptop RAM is slightly tight — BackupBuddy is using safe low-RAM settings.';
  }

  const catalog = MODEL_CATALOG.map((model) => ({
    ...model,
    safeForDevice: model.estimatedRamGB <= maxSafeRamGB,
    recommended: model.id === recommendedModel,
  }));

  return {
    cpuModel: cpuModel.trim(),
    logicalCores,
    physicalCores,
    totalRamGB,
    freeRamGB,
    usedRamPercent: totalRamGB > 0 ? Math.min(100, Math.round(((totalRamGB - freeRamGB) / totalRamGB) * 100)) : 0,
    tier,
    recommendedModel,
    alternateRecommended,
    numCtx,
    numThread,
    numPredict,
    maxSafeRamGB,
    ramStatus,
    ramMessage,
    platform: process.platform,
    catalog,
  };
}

/**
 * Apply user safety preset ("eco" | "auto" | "performance") on top of hardware profile.
 */
function resolveInferenceOptions(hardwareProfile, preset = 'auto') {
  const baseCtx = hardwareProfile.numCtx;
  const baseThread = hardwareProfile.numThread;
  const basePredict = hardwareProfile.numPredict;

  if (preset === 'eco') {
    return {
      numCtx: Math.min(2048, baseCtx),
      numThread: Math.max(2, baseThread - 1),
      numPredict: Math.min(768, basePredict),
      keepAlive: '2m',
    };
  }

  if (preset === 'performance') {
    return {
      numCtx: Math.min(8192, baseCtx === 2048 ? 4096 : baseCtx),
      numThread: Math.min(hardwareProfile.logicalCores, Math.max(baseThread, hardwareProfile.physicalCores)),
      numPredict: Math.min(2048, basePredict + 512),
      keepAlive: '10m',
    };
  }

  return {
    numCtx: baseCtx,
    numThread: baseThread,
    numPredict: basePredict,
    keepAlive: '5m',
  };
}

function modelSupportsThinking(modelId) {
  if (!modelId) return false;
  const lower = String(modelId).toLowerCase();
  return lower.startsWith('qwen3') || lower.includes('deepseek-r1');
}

module.exports = {
  MODEL_CATALOG,
  getHardwareProfile,
  resolveInferenceOptions,
  modelSupportsThinking,
};
