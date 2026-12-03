[CmdletBinding()]
param()

$ErrorActionPreference = 'Continue'
$scriptDir = $PSScriptRoot
$backendDir = Split-Path -Parent $scriptDir
$dataDir = Join-Path $backendDir 'data'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$logPath = Join-Path $dataDir 'autostart.log'
$backendPidFile = Join-Path $dataDir 'backend.pid'
$tunnelPidFile = Join-Path $dataDir 'tunnel.pid'

function Trim-LogFile([string]$Path, [int]$MaxBytes = 131072, [int]$TailLines = 200) {
  if (-not (Test-Path -LiteralPath $Path)) { return }
  try {
    if ((Get-Item -LiteralPath $Path).Length -gt $MaxBytes) {
      $tail = Get-Content -LiteralPath $Path -Tail $TailLines
      Set-Content -LiteralPath $Path -Value $tail
    }
  } catch {}
}

function Write-Log([string]$Message) {
  Trim-LogFile -Path $logPath -MaxBytes 131072 -TailLines 200
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Add-Content -LiteralPath $logPath -Value $line
}

function Read-DotEnv([string]$Path) {
  $values = @{}
  if (-not (Test-Path -LiteralPath $Path)) { return $values }
  foreach ($line in Get-Content -LiteralPath $Path) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
    $index = $trimmed.IndexOf('=')
    if ($index -lt 1) { continue }
    $key = $trimmed.Substring(0, $index).Trim()
    $value = $trimmed.Substring($index + 1).Trim()
    if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
      $value = $value.Substring(1, $value.Length - 2)
    }
    $values[$key] = $value
  }
  return $values
}

function Read-Trimmed([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    return (Get-Content -LiteralPath $Path -Raw).Trim()
  }
  return ''
}

function Test-Port([string]$HostName = '127.0.0.1', [int]$PortNumber = 8787, [int]$TimeoutMs = 1000) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $client.BeginConnect($HostName, $PortNumber, $null, $null)
    if (-not $iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) { return $false }
    $client.EndConnect($iar)
    return $true
  } catch {
    return $false
  } finally {
    try { $client.Close() } catch {}
  }
}

$envValues = Read-DotEnv (Join-Path $backendDir '.env')
$port = 8787
if ($envValues['THALAIVAR_PORT'] -match '^\d+$') { $port = [int]$envValues['THALAIVAR_PORT'] }
$model = 'thalaivar'
if ($envValues['OLLAMA_MODEL']) { $model = [string]$envValues['OLLAMA_MODEL'] }
$stopOllama = $true
if ($envValues['THALAIVAR_STOP_OLLAMA'] -match '^(0|false|no|off)$') { $stopOllama = $false }

Write-Log 'No M2028 website is open; stopping THALAIVAR.'

try {
  $body = @{ model = $model; keep_alive = 0 } | ConvertTo-Json -Compress
  Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/generate' -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 15 | Out-Null
  Write-Log ("Unloaded Ollama model '{0}' from memory." -f $model)
} catch {}

$tunnelTargets = @()
$trackedTunnelPid = Read-Trimmed $tunnelPidFile
if ($trackedTunnelPid -match '^\d+$') {
  $tracked = Get-Process -Id ([int]$trackedTunnelPid) -ErrorAction SilentlyContinue
  if ($tracked -and $tracked.ProcessName -eq 'cloudflared') { $tunnelTargets += $tracked }
}
try {
  $tunnelProcs = Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue
  foreach ($proc in $tunnelProcs) {
    $cmd = [string]$proc.CommandLine
    if ($cmd -match [regex]::Escape("127.0.0.1:$port")) {
      $target = Get-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue
      if ($target) { $tunnelTargets += $target }
    }
  }
} catch {}
foreach ($proc in ($tunnelTargets | Where-Object { $_ } | Sort-Object Id -Unique)) {
  try {
    Stop-Process -Id $proc.Id -Force -ErrorAction Stop
    Write-Log ("Stopped cloudflared PID {0}." -f $proc.Id)
  } catch {
    Write-Log ("Could not stop cloudflared PID {0}: {1}" -f $proc.Id, $_.Exception.Message)
  }
}
Remove-Item -LiteralPath $tunnelPidFile -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath (Join-Path $dataDir 'tunnel-restarted-at.txt') -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath (Join-Path $dataDir 'tunnel-failures.txt') -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath (Join-Path $dataDir 'warmup-at.txt') -Force -ErrorAction SilentlyContinue

$stoppedBackend = $false
$trackedBackendPid = Read-Trimmed $backendPidFile
if ($trackedBackendPid -match '^\d+$') {
  $info = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $trackedBackendPid) -ErrorAction SilentlyContinue
  if ($info -and $info.Name -eq 'node.exe' -and $info.CommandLine -match 'server[\\/]server\.js') {
    try {
      Stop-Process -Id ([int]$trackedBackendPid) -Force -ErrorAction Stop
      $stoppedBackend = $true
      Write-Log ("Stopped THALAIVAR backend PID {0}." -f $trackedBackendPid)
    } catch {
      Write-Log ("Could not stop backend PID {0}: {1}" -f $trackedBackendPid, $_.Exception.Message)
    }
  }
}
try {
  $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($conn in $connections) {
    $info = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $conn.OwningProcess) -ErrorAction SilentlyContinue
    if ($info -and $info.Name -eq 'node.exe' -and $info.CommandLine -match 'server[\\/]server\.js') {
      try {
        Stop-Process -Id ([int]$conn.OwningProcess) -Force -ErrorAction Stop
        $stoppedBackend = $true
        Write-Log ("Stopped THALAIVAR backend PID {0}." -f $conn.OwningProcess)
      } catch {
        Write-Log ("Could not stop backend PID {0}: {1}" -f $conn.OwningProcess, $_.Exception.Message)
      }
    }
  }
} catch {}
Remove-Item -LiteralPath $backendPidFile -Force -ErrorAction SilentlyContinue

$ollamaStillRunning = $false
if ($stopOllama) {
  try {
    $ollamaProcesses = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'ollama*' })
    $tray = @($ollamaProcesses | Where-Object { $_.ProcessName -eq 'ollama app' })
    foreach ($proc in $tray) {
      try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch {}
    }
    if ($tray.Count -gt 0) { Start-Sleep -Milliseconds 700 }
    $servers = @($ollamaProcesses | Where-Object { $_.ProcessName -eq 'ollama' })
    foreach ($proc in $servers) {
      try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch {}
    }
    Start-Sleep -Seconds 1
    $remaining = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'ollama*' })
    $ollamaStillRunning = $remaining.Count -gt 0
    if ($ollamaStillRunning) {
      foreach ($proc in $remaining) {
        try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch {}
      }
      Start-Sleep -Milliseconds 700
      $remaining = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'ollama*' })
      $ollamaStillRunning = $remaining.Count -gt 0
    }
    if ($ollamaStillRunning) {
      Write-Log 'Ollama is still running after the stop request.'
    } else {
      Write-Log 'Stopped Ollama.'
    }
  } catch {
    Write-Log ("Could not stop Ollama: {0}" -f $_.Exception.Message)
    $ollamaStillRunning = $true
  }
}

Start-Sleep -Milliseconds 500
$backendStillUp = Test-Port -PortNumber $port

if ($backendStillUp) {
  Write-Log 'THALAIVAR backend is still listening; the stop will be retried.'
  exit 1
}
if ($stopOllama -and $ollamaStillRunning) {
  Write-Log 'Ollama is still running; the stop will be retried.'
  exit 1
}

Write-Log 'THALAIVAR is fully stopped. Laptop resources are free.'
exit 0
