<p align="center">
  <img src="assets/itch-cover-630x500.png" alt="BackupBuddy — 100% Offline AI & Voice" width="460" />
</p>

<h1 align="center">BackupBuddy</h1>

<p align="center">
  A lightweight, <strong>100% offline</strong> AI chat &amp; English voice-to-text desktop app for Windows.<br />
  Built to run smoothly on <strong>8 GB RAM laptops</strong> without a dedicated GPU or internet connection.
</p>

<p align="center">
  <a href="https://habib-ghulam-bheek.itch.io/backup-buddy">
    <strong>Download for Windows on itch.io &rarr;</strong>
  </a>
</p>

---

## Download

Get the latest Windows installer (`BackupBuddy-Setup-1.0.0.exe`, ~116 MB — includes built-in offline English voice-to-text):

- **itch.io**: https://habib-ghulam-bheek.itch.io/backup-buddy

### Quick Install (3 Easy Steps)

1. Download **`BackupBuddy-Setup-1.0.0.exe`** from the link above.
2. Double-click the installer and click **Next → Install → Finish**.
   - *Note*: Because this is an independent personal build without a paid code-signing certificate, Windows may show a blue **"Windows protected your PC"** screen. Click **More info → Run anyway**.
3. Open **BackupBuddy** from your Desktop.
   - On first launch, a simple 2-step setup wizard helps install **Ollama** (if you don't have it yet) and pick the safest AI model for your laptop's RAM. Internet is only needed once during this step — after that, turn off Wi-Fi and everything works 100% offline!

---

## Features

- **100% Private & Offline**: Chats, memories, and voice transcription stay on your laptop. Zero accounts, zero telemetry, zero external network requests at runtime.
- **Built-In Offline English Voice-to-Text**: Click the **Mic** button to speak in English using quantized **Whisper `tiny.en` (`q8`)** running in pure WebAssembly (WASM) — bundled directly inside the installer with no extra downloads.
  - Lazy-loaded on click (**0 MB RAM** while only typing) and auto-unloaded after 3 minutes of inactivity or via **Free RAM Now**.
  - 2-minute recording cap with live timer, cancel button, and editable transcript insertion (never auto-sends).
  - Plain-English microphone error guidance with a 1-click button to open Windows Microphone Privacy Settings.
- **Auto-Starting Engine**: Opening BackupBuddy silently launches `ollama serve` in the background with no terminal windows. *"Start automatically when Windows turns on"* is **OFF by default** (toggleable in Settings).
- **8 GB RAM Anti-Hang Protection**:
  - Automatically caps CPU threads (leaves cores free so Windows stays responsive), context window (`4096` tokens on 8 GB RAM), and loaded models (`OLLAMA_MAX_LOADED_MODELS=1`).
  - Auto-unloads idle models from RAM (`keep_alive: 5m`) and includes a **Free RAM Now** button in Settings and the System Tray.
  - **Eco / Auto-Safe / Performance** presets and live free-RAM indicator.
- **Smart Memory & Conversation Management**:
  - **My Memory**: Save up to **30** cross-chat facts (via the **My Memory** panel, the **Remember** button on any message, or `/remember <fact>`). First-person facts like `"I am Habib"` are automatically normalized into `<user_profile>` third-person facts so small models never confuse your identity with BackupBuddy's.
  - **Past Conversations**: Stores up to **50 unpinned chats** by default (configurable: `25 / 50 / 100 / Unlimited`), **unlimited pinned chats**, search, inline rename, Markdown/TXT export, and full JSON backup.
  - **Rolling Summaries**: Long chats (>12 messages) automatically summarize older turns so context stays coherent without exceeding the safe token budget.
- **Polished Offline UI**: Light/Dark theme, streaming Markdown + offline syntax-highlighted code blocks with 1-click Copy, **Fast / Deep Think** toggle (for `qwen3:1.7b`), Edit & Resend, Retry, and Stop Generating.

---

## Safe Model Recommendations

| Laptop RAM | Recommended Model | Est. Disk | Est. RAM | Default Context |
| :--- | :--- | :--- | :--- | :--- |
| **4 – 6 GB** | `gemma3:1b` *(Ultra-Light)* | ~0.8 GB | ~1.4 GB | `2048` tokens |
| **8 GB** | **`qwen3:1.7b`** *(Default)* | ~1.4 GB | ~2.0 GB | `4096` tokens |
| **16 GB+** | `qwen3:1.7b` or `llama3.2:3b` | ~1.4–2.0 GB | ~2.0–3.1 GB | `8192` tokens |

> Avoid 7B–8B models on 8 GB RAM laptops — they exhaust memory and cause heavy paging/freezing.

---

## System Requirements

- **OS**: Windows 10 / 11 (64-bit)
- **RAM**: 8 GB recommended (4 GB+ supported with `gemma3:1b` / Eco mode)
- **Disk**: ~2 GB free (app + one lightweight Ollama model)
- **AI Engine**: [Ollama](https://ollama.com/download/windows) (guided on first launch if not installed)

---

## Build From Source (Developers)

### Prerequisites
- Node.js 20+ and npm
- [Ollama](https://ollama.com/download/windows) installed locally for live chat testing

### Setup & Run

```powershell
# 1. Install dependencies
npm install

# 2. Download & bundle offline Whisper tiny.en (q8) model + WASM runtime (~53.6 MB)
npm run prepare:whisper

# 3. Run unit tests
npm test

# 4. Build the React frontend & launch BackupBuddy
npm run build
npm start
```

### Package Windows Installers

```powershell
# Builds release/BackupBuddy-Setup-1.0.0.exe and release/BackupBuddy-Portable-1.0.0.exe
$env:CSC_IDENTITY_AUTO_DISCOVERY='false'
npm run dist

# Refresh release/BackupBuddy-Share-Kit/ with plain-English HOW-TO-INSTALL.txt
powershell -ExecutionPolicy Bypass -File scripts/build-offline-kit.ps1

# Optional: include local ~/.ollama/models for a 100% air-gapped USB kit
powershell -ExecutionPolicy Bypass -File scripts/build-offline-kit.ps1 -BundleLocalModel
```

### Verify Offline Whisper Transcription

`scripts/verify-whisper-offline.js` runs the bundled Whisper `tiny.en` WASM worker inside Electron with all external `http://` / `https://` requests strictly blocked, confirming zero network access and accurate English transcription.

---

## Project Structure

```text
backupbuddy/
├── assets/                   # App icons & itch.io cover (whisper/ downloaded via prepare:whisper)
├── electron/
│   ├── main.js               # Window, tray, IPC, bb-local:// offline protocol, mic permissions
│   ├── preload.js            # Secure contextBridge API
│   ├── hardware.js           # RAM/CPU detection & anti-hang guardrails
│   ├── ollamaManager.js      # Silent Ollama auto-start, streaming, pull & RAM unload
│   ├── database.js           # Pure-WASM SQLite (sql.js) atomic local storage
│   ├── contextManager.js     # Token budgeting, rolling summaries & <user_profile> memory isolation
│   ├── whisperAssets.js      # Offline Whisper path resolver & asset verifier
│   └── voiceHelpers.js       # Recording limits, transcript cleanup & Windows mic errors
├── src/
│   ├── App.tsx               # App lifecycle, setup gate, IPC state & voice unload hook
│   ├── components/           # Sidebar, ChatView, MessageBubble, SetupWizard, Memory & Settings modals
│   ├── services/             # Offline voice recorder & lazy-loaded worker manager
│   └── workers/              # Inline Whisper tiny.en WASM Web Worker
├── scripts/                  # Icon generator, Whisper asset bundler, offline kit & verifier
└── tests/                    # Node built-in unit tests (core + voice)
```

---

## Privacy

BackupBuddy stores all data locally in `%APPDATA%\BackupBuddy\backupbuddy.db`. Once Ollama and your chosen model are installed, you can disconnect from the internet permanently.
