import React, { useState } from 'react';
import { CheckCircle2, Download, RefreshCw, ShieldCheck, ExternalLink, AlertCircle } from 'lucide-react';
import { EngineStatus, HardwareProfile, InstalledModel, PullProgress } from '../types';
import { BrandIcon } from './BrandIcon';

interface SetupWizardProps {
  engine: EngineStatus;
  hardware: HardwareProfile;
  installedModels: InstalledModel[];
  pullProgress: PullProgress | null;
  onRetryEngine: () => Promise<void>;
  onInstallOllama: () => Promise<void>;
  onPullModel: (modelId: string) => Promise<void>;
  onCancelPull: () => void;
  onFinish: () => void;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  engine,
  hardware,
  installedModels,
  pullProgress,
  onRetryEngine,
  onInstallOllama,
  onPullModel,
  onCancelPull,
  onFinish,
}) => {
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const engineOk = engine.running;
  const hasModel = installedModels.length > 0;
  const recommended =
    hardware.catalog.find((m) => m.id === hardware.recommendedModel) || hardware.catalog[0];

  const handleInstall = async () => {
    setBusy(true);
    setStatusNote(null);
    await onInstallOllama();
    setStatusNote(
      engine.bundledInstallerPath
        ? 'Ollama installer launched! Finish the installer, then click "Check Again".'
        : 'Opened the official Ollama download page. Install it once, then click "Check Again".'
    );
    setBusy(false);
  };

  const handleRetry = async () => {
    setBusy(true);
    setStatusNote(null);
    await onRetryEngine();
    setBusy(false);
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-slate-100">
      <div className="w-full max-w-xl rounded-3xl border border-slate-800 bg-slate-900/90 p-7 shadow-2xl">
        <div className="flex items-center gap-3.5">
          <BrandIcon size={46} />
          <div>
            <h1 className="text-2xl font-semibold text-white">Welcome to BackupBuddy</h1>
            <p className="text-sm text-slate-400">Quick 1-time setup — works 100% offline forever after.</p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {/* Step 1: Engine */}
          <div
            className={`rounded-2xl border p-4 ${
              engineOk ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-slate-700 bg-slate-950/60'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                {engineOk ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                ) : (
                  <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                    1
                  </div>
                )}
                <div>
                  <div className="text-sm font-semibold">Local AI Engine (Ollama)</div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {engineOk
                      ? 'Running quietly in the background on your laptop.'
                      : engine.installed
                      ? 'Ollama is installed but stopped. Click Start Engine below.'
                      : 'Install Ollama once so BackupBuddy can run AI models privately offline.'}
                  </p>
                </div>
              </div>
            </div>

            {!engineOk && (
              <div className="mt-3 flex flex-wrap items-center gap-2 pl-8">
                {!engine.installed && (
                  <button
                    onClick={handleInstall}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-500 disabled:opacity-50"
                  >
                    {engine.bundledInstallerPath ? (
                      <>
                        <Download className="h-3.5 w-3.5" /> Install Ollama (Offline)
                      </>
                    ) : (
                      <>
                        <ExternalLink className="h-3.5 w-3.5" /> Get Ollama for Windows
                      </>
                    )}
                  </button>
                )}
                <button
                  onClick={handleRetry}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  {engine.installed ? 'Start Engine' : 'Check Again'}
                </button>
              </div>
            )}

            {statusNote && (
              <div className="mt-2.5 flex items-center gap-2 pl-8 text-xs text-brand-300">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{statusNote}</span>
              </div>
            )}
            {engine.error && !engineOk && (
              <p className="mt-2 pl-8 text-xs text-rose-400">{engine.error}</p>
            )}
          </div>

          {/* Step 2: Model */}
          <div
            className={`rounded-2xl border p-4 ${
              hasModel
                ? 'border-emerald-500/40 bg-emerald-500/5'
                : engineOk
                ? 'border-slate-700 bg-slate-950/60'
                : 'border-slate-800 bg-slate-950/30 opacity-60'
            }`}
          >
            <div className="flex items-start gap-3">
              {hasModel ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              ) : (
                <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                  2
                </div>
              )}
              <div className="flex-1">
                <div className="text-sm font-semibold">Safe Offline Brain</div>
                {hasModel ? (
                  <p className="mt-0.5 text-xs text-slate-400">
                    Ready! Found installed model: <strong className="text-emerald-300">{installedModels[0].name}</strong>
                  </p>
                ) : (
                  <>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Based on your laptop ({hardware.totalRamGB} GB RAM), we recommend{' '}
                      <strong className="text-white">{recommended.name}</strong> ({recommended.diskSizeGB} GB download, ~{recommended.estimatedRamGB} GB RAM — won&apos;t freeze your laptop).
                    </p>
                    {pullProgress ? (
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-xs text-brand-300">
                          <span>{pullProgress.status}</span>
                          <span>{pullProgress.percent}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-brand-500 transition-all"
                            style={{ width: `${pullProgress.percent}%` }}
                          />
                        </div>
                        <button
                          onClick={onCancelPull}
                          className="mt-2 text-xs text-rose-400 hover:text-rose-300"
                        >
                          Cancel download
                        </button>
                      </div>
                    ) : (
                      engineOk && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            onClick={() => onPullModel(recommended.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-500"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download {recommended.name} ({recommended.diskSizeGB} GB)
                          </button>
                          {recommended.id !== 'gemma3:1b' && (
                            <button
                              onClick={() => onPullModel('gemma3:1b')}
                              className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                            >
                              Or Ultra-Light Gemma 3 (0.8 GB)
                            </button>
                          )}
                        </div>
                      )
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-brand-400" />
            100% private — no account required
          </span>
          <button
            onClick={onFinish}
            disabled={!engineOk || !hasModel}
            className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Start Chatting
          </button>
        </div>
      </div>
    </div>
  );
};
