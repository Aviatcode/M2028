[CmdletBinding()]
param(
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$startScript = Join-Path $PSScriptRoot 'start-thalaivar.ps1'
$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'THALAIVAR AI.lnk'

if ($Uninstall) {
  if (Test-Path -LiteralPath $shortcutPath) {
    Remove-Item -LiteralPath $shortcutPath -Force
    Write-Output "Removed autostart shortcut: $shortcutPath"
  } else {
    Write-Output 'Autostart shortcut was not installed.'
  }
  exit 0
}

if (-not (Test-Path -LiteralPath $startScript)) {
  throw "Start script not found: $startScript"
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = (Get-Command powershell.exe).Source
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`""
$shortcut.WorkingDirectory = Split-Path -Parent $PSScriptRoot
$shortcut.WindowStyle = 7
$shortcut.Description = 'Start THALAIVAR backend and warm the local Ollama model'
$shortcut.Save()

Write-Output "Installed autostart shortcut: $shortcutPath"
Write-Output 'It runs at Windows sign-in. THALAIVAR only works while this laptop is on and signed in.'
