[CmdletBinding()]
param(
  [switch]$Status
)

$ErrorActionPreference = 'Stop'
$startScript = Join-Path $PSScriptRoot 'start-thalaivar.ps1'
$stopScript = Join-Path $PSScriptRoot 'stop-thalaivar.ps1'

function Show-Notice([string]$Text, [string]$Title = 'THALAIVAR AI') {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $icon = New-Object System.Windows.Forms.NotifyIcon
    $icon.Icon = [System.Drawing.SystemIcons]::Information
    $icon.Visible = $true
    $icon.ShowBalloonTip(5000, $Title, $Text, [System.Windows.Forms.ToolTipIcon]::Info)
    Start-Sleep -Milliseconds 1400
    $icon.Dispose()
  } catch {
    # notifications are optional
  }
}

function Get-AiProcesses {
  @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -match '^(ollama|llama-server|cloudflared)\.exe$' -or
    ($_.Name -eq 'node.exe' -and $_.CommandLine -match 'server[\\/]server\.js')
  })
}

$running = Get-AiProcesses
if ($Status) {
  if ($running.Count) {
    'running'
    $running | Select-Object ProcessId, Name | Format-Table -AutoSize
  } else {
    'stopped'
  }
  exit 0
}

if ($running.Count) {
  Show-Notice 'Stopping THALAIVAR AI and freeing memory...'
  try {
    & $stopScript
    Show-Notice 'THALAIVAR AI is off. RAM and ports are freed.'
  } catch {
    Show-Notice "Could not stop cleanly: $($_.Exception.Message)"
  }
} else {
  Show-Notice 'Starting THALAIVAR AI. This can take up to a minute...'
  try {
    & $startScript -Warm
    Show-Notice 'THALAIVAR AI is on. Open M2028 and use the AI panel.'
  } catch {
    Show-Notice "Could not start: $($_.Exception.Message)"
  }
}
