[CmdletBinding()]
param(
  [int]$Port = 0,
  [string]$Model = '',
  [switch]$Warm,
  [switch]$Watch,
  [switch]$Once
)

$ErrorActionPreference = 'Stop'
$scriptDir = $PSScriptRoot
$backendDir = Split-Path -Parent $scriptDir
$dataDir = Join-Path $backendDir 'data'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$logPath = Join-Path $dataDir 'autostart.log'
$urlFile = Join-Path $dataDir 'tunnel-url.txt'
$publishedFile = Join-Path $dataDir 'tunnel-published.txt'
$pidFile = Join-Path $dataDir 'tunnel.pid'
$tunnelFailFile = Join-Path $dataDir 'tunnel-failures.txt'
$tunnelRestartFile = Join-Path $dataDir 'tunnel-restarted-at.txt'
$tunnelCooldownFile = Join-Path $dataDir 'tunnel-cooldown-until.txt'
$backendPidFile = Join-Path $dataDir 'backend.pid'
$checkMutexName = 'Local\M2028_THALAIVAR_CHECK'
$watchMutexName = 'Local\M2028_THALAIVAR_WATCHDOG'
$tunnelMinRestartSeconds = 90
$tunnelProbeFailLimit = 2
$script:warmedThisRun = $false

function Trim-LogFile([string]$Path, [int]$MaxBytes = 131072, [int]$TailLines = 200) {
  if (-not (Test-Path -LiteralPath $Path)) { return }
  try {
    if ((Get-Item -LiteralPath $Path).Length -gt $MaxBytes) {
      $tail = Get-Content -LiteralPath $Path -Tail $TailLines
      Set-Content -LiteralPath $Path -Value $tail
    }
  } catch {}
}

function Prune-DataLogs {
  Trim-LogFile -Path $logPath -MaxBytes 131072 -TailLines 200
  Trim-LogFile -Path (Join-Path $dataDir 'tunnel.log') -MaxBytes 131072 -TailLines 200
  $cutoff = (Get-Date).AddHours(-2)
  foreach ($pattern in @('backend-*.log', 'ollama-*.log', 'cloudflared-*.log')) {
    Get-ChildItem -LiteralPath $dataDir -Filter $pattern -ErrorAction SilentlyContinue |
      Where-Object { $_.LastWriteTime -lt $cutoff } |
      ForEach-Object { try { Remove-Item -LiteralPath $_.FullName -ErrorAction Stop } catch {} }
  }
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

$envValues = Read-DotEnv (Join-Path $backendDir '.env')
if (-not $Port) {
  $Port = 8787
  if ($envValues['THALAIVAR_PORT'] -match '^\d+$') { $Port = [int]$envValues['THALAIVAR_PORT'] }
}
if (-not $Model) {
  $Model = 'thalaivar'
  if ($envValues['OLLAMA_MODEL']) { $Model = $envValues['OLLAMA_MODEL'] }
}
$apiToken = [string]$envValues['THALAIVAR_API_TOKEN']

function Read-Trimmed([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    return (Get-Content -LiteralPath $Path -Raw).Trim()
  }
  return ''
}

function Select-StreamLogs([string]$Prefix) {
  $outLog = Join-Path $dataDir ("{0}.out.log" -f $Prefix)
  $errLog = Join-Path $dataDir ("{0}.err.log" -f $Prefix)
  $locked = $false
  foreach ($path in @($outLog, $errLog)) {
    if (Test-Path -LiteralPath $path) {
      try {
        [System.IO.File]::Open($path, 'Open', 'ReadWrite', 'None').Dispose()
      } catch {
        $locked = $true
      }
    }
  }
  if ($locked) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $outLog = Join-Path $dataDir ("{0}-{1}.out.log" -f $Prefix, $stamp)
    $errLog = Join-Path $dataDir ("{0}-{1}.err.log" -f $Prefix, $stamp)
  } else {
    Trim-LogFile -Path $outLog -MaxBytes 262144 -TailLines 200
    Trim-LogFile -Path $errLog -MaxBytes 262144 -TailLines 200
  }
  Prune-DataLogs
  return @{ Out = $outLog; Err = $errLog }
}

function Start-HiddenConsoleProcess {
  param(
    [Parameter(Mandatory=$true)][string]$FilePath,
    [string]$Arguments = '',
    [string]$WorkingDirectory = '',
    [Parameter(Mandatory=$true)][string]$StdOut,
    [Parameter(Mandatory=$true)][string]$StdErr
  )
  $comspec = $env:ComSpec
  if (-not $comspec) { $comspec = Join-Path $env:SystemRoot 'System32\cmd.exe' }
  $inner = '"' + $FilePath + '"'
  if ($Arguments) { $inner += ' ' + $Arguments }
  $inner += ' >> "' + $StdOut + '" 2>> "' + $StdErr + '"'
  $cmdArgs = '/d /s /c "' + $inner + '"'
  $startArgs = @{
    FilePath = $comspec
    ArgumentList = $cmdArgs
    WindowStyle = 'Hidden'
  }
  if ($WorkingDirectory) { $startArgs['WorkingDirectory'] = $WorkingDirectory }
  Start-Process @startArgs
}

function Test-Port([string]$HostName = '127.0.0.1', [int]$PortNumber = 8787, [int]$TimeoutMs = 1500) {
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

function Test-Ollama {
  try {
    $response = Invoke-WebRequest -Uri 'http://127.0.0.1:11434/api/tags' -UseBasicParsing -TimeoutSec 3
    return ($response.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Test-BackendProcess {
  try {
    $nodeProcs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue
    foreach ($proc in $nodeProcs) {
      if ($proc.CommandLine -and $proc.CommandLine -match 'server[\\/]server\.js') { return $true }
    }
  } catch {}
  return $false
}

function Test-Backend {
  try {
    $headers = @{}
    if ($apiToken) { $headers['Authorization'] = "Bearer $apiToken" }
    $response = Invoke-WebRequest -Uri ("http://127.0.0.1:{0}/api/health" -f $Port) -UseBasicParsing -Headers $headers -TimeoutSec 8
    return ($response.StatusCode -eq 200)
  } catch {
    $status = 0
    try {
      if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
        $status = [int]$_.Exception.Response.StatusCode
      }
    } catch {}
    if ($status -eq 401 -or $status -eq 403) { return $true }
    return ((Test-Port -PortNumber $Port) -and (Test-BackendProcess))
  }
}

function Test-Tunnel([string]$Url) {
  if (-not $Url) { return $false }
  $headers = @{}
  if ($apiToken) { $headers['Authorization'] = "Bearer $apiToken" }
  for ($attempt = 0; $attempt -lt 2; $attempt++) {
    try {
      $response = Invoke-WebRequest -Uri ("{0}/api/health" -f $Url.TrimEnd('/')) -UseBasicParsing -Headers $headers -TimeoutSec 6
      if ($response.StatusCode -eq 200) { return $true }
    } catch {}
    if ($attempt -eq 0) { Start-Sleep -Seconds 2 }
  }
  return $false
}

function Ensure-Ollama([switch]$NoWait) {
  if (Test-Ollama) { return $true }
  for ($w = 0; $w -lt 60; $w++) {
    $setupProcs = @(Get-Process -Name 'OllamaSetup*' -ErrorAction SilentlyContinue)
    if ($setupProcs.Count -eq 0) { break }
    if ($w -eq 0) { Write-Log 'Waiting for OllamaSetup upgrade to finish before starting Ollama.' }
    Start-Sleep -Seconds 2
  }
  if (Test-Ollama) { return $true }
  if (Get-Process -Name 'ollama' -ErrorAction SilentlyContinue) {
    for ($i = 0; $i -lt 20; $i++) {
      Start-Sleep -Seconds 2
      if (Test-Ollama) { return $true }
    }
  }
  if (Test-Ollama) { return $true }
  $ollama = Get-Command ollama -ErrorAction SilentlyContinue
  if (-not $ollama) {
    Write-Log 'Ollama command not found. Install Ollama first.'
    return $false
  }
  $logs = Select-StreamLogs 'ollama'
  Write-Log 'Ollama API is down; starting "ollama serve".'
  Start-HiddenConsoleProcess -FilePath $ollama.Source -Arguments 'serve' -StdOut $logs.Out -StdErr $logs.Err
  if ($NoWait) { return $true }
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    if (Test-Ollama) {
      Write-Log 'Ollama is reachable.'
      return $true
    }
  }
  Write-Log 'Ollama did not become reachable.'
  return $false
}

function Ensure-Backend {
  if (Test-Backend) { return @{ Ok = $true; Started = $false } }
  if (Test-BackendProcess) {
    for ($i = 0; $i -lt 10; $i++) {
      Start-Sleep -Seconds 1
      if (Test-Backend) { return @{ Ok = $true; Started = $false } }
    }
    Write-Log 'Backend process is running but health is slow; leaving it alone.'
    return @{ Ok = $false; Started = $false }
  }
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    Write-Log 'Node.js was not found on PATH.'
    return @{ Ok = $false; Started = $false }
  }
  $logs = Select-StreamLogs 'backend'
  Write-Log 'Starting THALAIVAR backend.'
  Start-HiddenConsoleProcess -FilePath $node.Source -Arguments 'server/server.js' -WorkingDirectory $backendDir -StdOut $logs.Out -StdErr $logs.Err
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Backend) {
      Write-Log 'Backend is healthy.'
      return @{ Ok = $true; Started = $true }
    }
  }
  Write-Log 'THALAIVAR backend did not become healthy.'
  return @{ Ok = $false; Started = $false }
}

function Invoke-Warmup {
  $headers = @{}
  if ($apiToken) { $headers['Authorization'] = "Bearer $apiToken" }
  $body = @{ model = $Model } | ConvertTo-Json -Compress
  try {
    $warm = Invoke-RestMethod -Uri ("http://127.0.0.1:{0}/api/warmup" -f $Port) -Method Post -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 300
    Write-Log ("Warmup complete: {0}" -f $warm.model)
  } catch {
    Write-Log ("Warmup failed: {0}" -f $_.Exception.Message)
  }
}

function Write-BackendPid {
  try {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $conn) { return }
    $info = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $conn.OwningProcess) -ErrorAction SilentlyContinue
    if ($info -and $info.Name -eq 'node.exe' -and $info.CommandLine -match 'server[\\/]server\.js') {
      Set-Content -LiteralPath $backendPidFile -Value ([string]$conn.OwningProcess) -Encoding ASCII
    }
  } catch {}
}

function Invoke-HiddenPowerShell([string]$ScriptFile, [switch]$Wait) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'powershell.exe'
  $psi.Arguments = "-NonInteractive -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptFile`""
  $psi.WorkingDirectory = $backendDir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  if ($Wait) {
    $proc = [System.Diagnostics.Process]::Start($psi)
    if (-not $proc.WaitForExit(240000)) {
      try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch {}
      return -1
    }
    return $proc.ExitCode
  }
  $proc = [System.Diagnostics.Process]::Start($psi)
  return $proc.Id
}

function Get-TrackedTunnelProcess {
  $trackedPidRaw = Read-Trimmed $pidFile
  if ($trackedPidRaw -match '^\d+$') {
    $proc = Get-Process -Id ([int]$trackedPidRaw) -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'cloudflared') { return $proc }
  }
  return $null
}

function Get-TunnelFatalReason {
  $latest = Get-ChildItem -LiteralPath $dataDir -Filter 'cloudflared*.err.log' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $latest) { return '' }
  try {
    $tail = (Get-Content -LiteralPath $latest.FullName -Tail 30 -ErrorAction Stop) -join "`n"
  } catch {
    return ''
  }
  if ($tail -match 'Unauthorized: Tunnel not found') { return 'tunnel was revoked by Cloudflare' }
  if ($tail -match 'failed to parse quick Tunnel ID') { return 'quick tunnel registration is invalid' }
  if ($tail -match 'failed to request quick Tunnel') { return 'quick tunnel registration failed' }
  if ($tail -match 'Your quick Tunnel has been closed') { return 'quick tunnel was closed' }
  return ''
}

function Test-TrackedTunnelAlive {
  $proc = Get-TrackedTunnelProcess
  if (-not $proc) { return $false }
  if (Get-TunnelFatalReason) { return $false }
  return $true
}

function Get-TunnelFailures {
  try {
    $raw = Read-Trimmed $tunnelFailFile
    if ($raw -match '^\d+$') { return [int]$raw }
  } catch {}
  return 0
}

function Set-TunnelFailures([int]$Count) {
  try { Set-Content -LiteralPath $tunnelFailFile -Value ([string]$Count) -Encoding ASCII } catch {}
}

function Invoke-TunnelHeal([string]$Reason) {
  $tunnelScript = Join-Path $scriptDir 'start-tunnel.ps1'
  if (-not (Test-Path -LiteralPath $tunnelScript)) { return $true }

  $publishOnly = ($Reason -eq 'tunnel URL is not published yet')
  if (-not $publishOnly -and (Test-Path -LiteralPath $tunnelCooldownFile)) {
    try {
      $until = [DateTime]::Parse((Get-Content -LiteralPath $tunnelCooldownFile -Raw).Trim())
      if ((Get-Date) -lt $until) { return $false }
    } catch {}
    Remove-Item -LiteralPath $tunnelCooldownFile -Force -ErrorAction SilentlyContinue
  }
  if (-not $publishOnly) {
    $last = [DateTime]::MinValue
    try {
      if (Test-Path -LiteralPath $tunnelRestartFile) {
        $last = [DateTime]::Parse((Get-Content -LiteralPath $tunnelRestartFile -Raw).Trim())
      }
    } catch {}
    $since = ((Get-Date) - $last).TotalSeconds
    if ($since -ge 0 -and $since -lt $tunnelMinRestartSeconds) {
      Write-Log ("Tunnel restart requested ({0}) but waiting {1:N0}s to avoid Cloudflare rate limits." -f $Reason, ($tunnelMinRestartSeconds - $since))
      return $false
    }
  }

  if (-not $publishOnly) {
    Set-Content -LiteralPath $tunnelRestartFile -Value (Get-Date).ToString('o') -Encoding ASCII
  }
  Write-Log ("Healing THALAIVAR tunnel: {0}" -f $Reason)
  try {
    $code = Invoke-HiddenPowerShell -ScriptFile $tunnelScript -Wait
    if ($code -eq 0) {
      Write-Log 'Tunnel healed.'
      Set-TunnelFailures 0
      return $true
    }
    Write-Log ("Tunnel script exited with code {0}." -f $code)
  } catch {
    Write-Log ("Tunnel heal failed: {0}" -f $_.Exception.Message)
  }
  return $false
}

function Ensure-Tunnel {
  $tunnelScript = Join-Path $scriptDir 'start-tunnel.ps1'
  if (-not (Test-Path -LiteralPath $tunnelScript)) { return $true }

  $existingUrl = Read-Trimmed $urlFile
  $publishedUrl = Read-Trimmed $publishedFile
  $fatal = Get-TunnelFatalReason

  if (-not (Test-TrackedTunnelAlive)) {
    $reason = 'cloudflared is not running'
    if ($fatal) { $reason = $fatal }
    return (Invoke-TunnelHeal $reason)
  }
  if (-not $existingUrl) {
    return (Invoke-TunnelHeal 'tunnel URL is missing')
  }
  if ($publishedUrl -ne $existingUrl) {
    return (Invoke-TunnelHeal 'tunnel URL is not published yet')
  }

  $freshGrace = $false
  if (Test-Path -LiteralPath $urlFile) {
    try {
      $ageSec = ((Get-Date) - (Get-Item -LiteralPath $urlFile).LastWriteTime).TotalSeconds
      $freshGrace = ($ageSec -ge 0 -and $ageSec -lt 90)
    } catch {}
  }
  if ($freshGrace) { return $true }

  if (Test-Tunnel $existingUrl) {
    Set-TunnelFailures 0
    return $true
  }

  $fails = (Get-TunnelFailures) + 1
  Set-TunnelFailures $fails
  Write-Log ("Tunnel probe failed ({0}/{1})." -f $fails, $tunnelProbeFailLimit)
  if ($fails -ge $tunnelProbeFailLimit) {
    return (Invoke-TunnelHeal 'remote health checks keep failing')
  }
  return $true
}

function Invoke-CheckCycle {
  Prune-DataLogs
  if (-not (Ensure-Ollama)) {
    Write-Log 'Ollama is still unavailable; will retry.'
    return $false
  }
  $backend = Ensure-Backend
  if (-not $backend.Ok) {
    Write-Log 'Backend is not healthy; will retry.'
    return $false
  }
  Write-BackendPid
  $tunnelOk = Ensure-Tunnel
  if ($Warm -and -not $script:warmedThisRun) {
    Invoke-Warmup
    $script:warmedThisRun = $true
  }
  return [bool]$tunnelOk
}

if ($Watch) {
  $createdNew = $false
  $mutex = New-Object System.Threading.Mutex($true, $watchMutexName, [ref]$createdNew)
  if (-not $createdNew) {
    $mutex.Dispose()
    exit 0
  }
  try {
    Write-Log 'Starting THALAIVAR watchdog.'
    while ($true) {
      try {
        Invoke-CheckCycle
      } catch {
        Write-Log ("Watchdog cycle error: {0}" -f $_.Exception.Message)
      }
      Start-Sleep -Seconds 60
    }
  } catch {
    Write-Log ("Watchdog fatal error: {0}" -f $_.Exception.Message)
    exit 1
  } finally {
    try { $mutex.ReleaseMutex() } catch {}
    try { $mutex.Dispose() } catch {}
  }
  exit 0
}

$checkMutex = New-Object System.Threading.Mutex($false, $checkMutexName)
$haveLock = $false
try {
  $haveLock = $checkMutex.WaitOne(10000)
} catch [System.Threading.AbandonedMutexException] {
  $haveLock = $true
} catch {
  $haveLock = $false
}
if (-not $haveLock) {
  $checkMutex.Dispose()
  exit 0
}

try {
  $ok = Invoke-CheckCycle
  if ($ok) { exit 0 }
  Write-Log 'Start check did not fully succeed; the presence watcher will retry.'
  exit 1
} catch {
  Write-Log ("Check error: {0}" -f $_.Exception.Message)
  exit 1
} finally {
  try { $checkMutex.ReleaseMutex() } catch {}
  try { $checkMutex.Dispose() } catch {}
}
