param(
  [switch]$BundleLocalModel
)

$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ReleaseDir  = Join-Path $ProjectRoot 'release'
$KitDir      = Join-Path $ReleaseDir 'BackupBuddy-Share-Kit'

$SetupExe    = Join-Path $ReleaseDir 'BackupBuddy-Setup-1.0.0.exe'
$PortableExe = Join-Path $ReleaseDir 'BackupBuddy-Portable-1.0.0.exe'

if (-not (Test-Path $SetupExe)) {
  throw "Could not find $SetupExe. Run 'npm run dist' first."
}

New-Item -ItemType Directory -Force -Path $KitDir | Out-Null

Copy-Item -Force $SetupExe $KitDir
if (Test-Path $PortableExe) {
  Copy-Item -Force $PortableExe $KitDir
}

$Readme = @'
==========================================================
  BackupBuddy — Your Private Offline AI Assistant
  Simple Setup Guide (No Technical Skills Needed)
==========================================================

STEP 1: Install BackupBuddy
  - Double-click: BackupBuddy-Setup-1.0.0.exe
  - Click "Next" -> "Install" -> "Finish".
  - (If Windows shows a blue "Windows protected your PC"
     popup because this is a personal build, click
     "More info" -> "Run anyway".)

STEP 2: First-Time Open
  - Double-click the "BackupBuddy" icon on your Desktop.
  - If your laptop does not have Ollama yet, BackupBuddy
    will show a simple 2-step setup screen with buttons
    to install it and download the safest AI brain for
    your laptop's RAM.
  - (Internet is only needed once during Step 2.)

STEP 3: Enjoy 100% Offline AI!
  - Turn off Wi-Fi anytime — BackupBuddy still works.
  - Your chats and "My Memory" stay privately on your
    own laptop and are never sent anywhere.
  - Opening BackupBuddy automatically starts the AI
    engine in the background with no pop-up windows.

Helpful Tips:
  - Click the Mic button next to the message box to speak
    in English 100% offline — review or edit the text
    before pressing Send.
  - Click "My Memory" to save facts about yourself that
    BackupBuddy should remember in every chat.
  - Or type:  /remember My name is ...
  - Use "Fast" mode for quick answers, or "Deep Think"
    for harder questions.
  - Go to "Settings -> History & Backup" to change how
    many past chats are saved or export a backup file.

==========================================================
'@

Set-Content -Path (Join-Path $KitDir 'HOW-TO-INSTALL.txt') -Value $Readme -Encoding UTF8

if ($BundleLocalModel) {
  $OllamaModelsDir = Join-Path $env:USERPROFILE '.ollama\models'
  if (Test-Path $OllamaModelsDir) {
    $DestModels = Join-Path $KitDir 'ollama-models'
    Write-Host "Copying local Ollama models from $OllamaModelsDir to $DestModels ..."
    Copy-Item -Recurse -Force $OllamaModelsDir $DestModels
    $AirgapNote = @'

----------------------------------------------------------
  100% AIR-GAPPED / NO-INTERNET MODEL COPY INCLUDED
----------------------------------------------------------
To skip downloading the AI model on a new laptop:
1. Install Ollama using OllamaSetup.exe (place it here).
2. Copy the "ollama-models" folder into:
     C:\Users\<YourName>\.ollama\models
3. Open BackupBuddy — it will detect the model instantly!
'@
    Add-Content -Path (Join-Path $KitDir 'HOW-TO-INSTALL.txt') -Value $AirgapNote -Encoding UTF8
  } else {
    Write-Warning "No local Ollama models found at $OllamaModelsDir"
  }
}

Write-Host ""
Write-Host "BackupBuddy Share Kit created at:" -ForegroundColor Green
Write-Host "  $KitDir"
Get-ChildItem $KitDir | Select-Object Name, @{N='SizeMB';E={[math]::Round($_.Length/1MB,2)}} | Format-Table -AutoSize
