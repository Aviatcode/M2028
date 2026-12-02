[CmdletBinding()]
param(
  [int]$Port = 0,
  [string]$Model = '',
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

function Test-Ollama {
  try {
    $response = Invoke-WebRequest -Uri 'http://127.0.0.1:11434/api/tags' -UseBasicParsing -TimeoutSec 3
    return ($response.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Test-Backend {
  try {
    $headers = @{}
    if ($apiToken) { $headers['Authorization'] = "Bearer $apiToken" }
    $response = Invoke-WebRequest -Uri ("http://127.0.0.1:{0}/api/health" -f $Port) -UseBasicParsing -Headers $headers -TimeoutSec 3
    return ($response.StatusCode -eq 200)
  } catch {
    return $false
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
  $ollama = Get-Command ollama -ErrorAction SilentlyContinue
  if (-not $ollama) {
    Write-Log 'Ollama command not found. Install Ollama first.'
    return $false
  }
  $logs = Select-StreamLogs 'ollama'
  Write-Log 'Ollama API is down; starting "ollama serve".'
  Start-Process -FilePath $ollama.Source -ArgumentList 'serve' -WindowStyle Hidden `
    -RedirectStandardOutput $logs.Out `
    -RedirectStandardError $logs.Err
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

function Wait-OllamaReady([int]$MaxWaitSec = 60) {
  if (Test-Ollama) { return $true }
  $steps = [Math]::Max(1, [int][Math]::Ceiling($MaxWaitSec / 2))
  for ($i = 0; $i -lt $steps; $i++) {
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
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    Write-Log 'Node.js was not found on PATH.'
    return @{ Ok = $false; Started = $false }
  }
  $logs = Select-StreamLogs 'backend'
  Write-Log 'Starting THALAIVAR backend.'
  Start-Process -FilePath $node.Source -ArgumentList 'server/server.js' -WorkingDirectory $backendDir -WindowStyle Hidden `
    -RedirectStandardOutput $logs.Out `
    -RedirectStandardError $logs.Err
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

function Test-TrackedTunnelAlive {
  $trackedPidRaw = Read-Trimmed $pidFile
  $alive = $false
  if ($trackedPidRaw -match '^\d+$') {
    $proc = Get-Process -Id ([int]$trackedPidRaw) -ErrorAction SilentlyContinue
    $alive = [bool]($proc -and $proc.ProcessName -eq 'cloudflared')
  } else {
    $alive = [bool](Get-Process -Name cloudflared -ErrorAction SilentlyContinue)
  }
  if (-not $alive) { return $false }

  $recentCutoff = (Get-Date).AddMinutes(-5)
  $latestErr = Get-ChildItem -LiteralPath $dataDir -Filter 'cloudflared*.err.log' -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -ge $recentCutoff } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if ($latestErr) {
    try {
      $tail = (Get-Content -LiteralPath $latestErr.FullName -Tail 12 -ErrorAction Stop) -join "`n"
      if ($tail -match 'Unauthorized: Tunnel not found|failed to parse quick Tunnel ID') {
        return $false
      }
    } catch {}
  }
  return $true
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
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $null = $proc.StandardOutput.ReadToEnd()
    $null = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()
    return $proc.ExitCode
  }
  $proc = [System.Diagnostics.Process]::Start($psi)
  return $proc.Id
}

function Ensure-Tunnel([switch]$Sync, [switch]$SkipRemoteCheck) {
  $tunnelScript = Join-Path $scriptDir 'start-tunnel.ps1'
  if (-not (Test-Path -LiteralPath $tunnelScript)) { return $true }

  $existingUrl = Read-Trimmed $urlFile
  $publishedUrl = Read-Trimmed $publishedFile
  $freshGrace = $false
  if (Test-Path -LiteralPath $urlFile) {
    try {
      $ageSec = ((Get-Date) - (Get-Item -LiteralPath $urlFile).LastWriteTime).TotalSeconds
      $freshGrace = ($ageSec -ge 0 -and $ageSec -lt 75)
    } catch {}
  }
  if ((Test-TrackedTunnelAlive) -and $existingUrl -and ($publishedUrl -eq $existingUrl)) {
    if ($SkipRemoteCheck -or $freshGrace -or (Test-Tunnel $existingUrl)) {
      return $true
    }
  }

  if ($Sync) {
    Write-Log 'Healing THALAIVAR tunnel.'
    try {
      $code = Invoke-HiddenPowerShell -ScriptFile $tunnelScript -Wait
      return ($code -eq 0)
    } catch {
      Write-Log ("Tunnel sync failed: {0}" -f $_.Exception.Message)
      return $false
    }
  } else {
    Write-Log 'Launching tunnel.'
    $launcherPid = Invoke-HiddenPowerShell -ScriptFile $tunnelScript
    Write-Log ("Tunnel launcher PID: {0}" -f $launcherPid)
    return $true
  }
}

function Start-WatchdogIfNeeded {
  $mutexName = 'Local\M2028_THALAIVAR_WATCHDOG'
  $existing = $null
  try {
    $existing = [System.Threading.Mutex]::OpenExisting($mutexName)
    $existing.Dispose()
    return
  } catch {
    # Not running yet.
  }

  $vbs = Join-Path $scriptDir 'start-hidden.vbs'
  if (Test-Path -LiteralPath $vbs) {
    $wscript = Get-Command wscript.exe -ErrorAction SilentlyContinue
    if ($wscript) {
      Start-Process -FilePath $wscript.Source -ArgumentList "`"$vbs`"" -WindowStyle Hidden | Out-Null
      Write-Log 'Watchdog started (hidden).'
      return
    }
  }
  Start-Process -FilePath 'powershell.exe' -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`" -Watch" -WindowStyle Hidden | Out-Null
  Write-Log 'Watchdog started.'
}

if ($Watch) {
  $createdNew = $false
  $mutex = New-Object System.Threading.Mutex($true, 'Local\M2028_THALAIVAR_WATCHDOG', [ref]$createdNew)
  if (-not $createdNew) {
    $mutex.Dispose()
    exit 0
  }

  try {
    Write-Log 'Starting THALAIVAR watchdog.'
    Prune-DataLogs
    $nextTunnelAt = [DateTime]::MinValue
    $nextTunnelProbeAt = [DateTime]::MinValue
    $nextPruneAt = (Get-Date).AddMinutes(60)
    $tunnelFails = 0
    # Start Ollama, backend, and quick tunnel concurrently at boot/sign-in so total startup takes seconds instead of serializing.
    Ensure-Ollama -NoWait | Out-Null
    $backend = Ensure-Backend
    if ($backend.Ok) {
      if (-not (Test-TrackedTunnelAlive) -or -not (Read-Trimmed $urlFile) -or ((Read-Trimmed $publishedFile) -ne (Read-Trimmed $urlFile))) {
        Ensure-Tunnel | Out-Null
        $nextTunnelAt = (Get-Date).AddSeconds(30)
      } else {
        $nextTunnelProbeAt = (Get-Date).AddSeconds(90)
      }
      if ((Wait-OllamaReady -MaxWaitSec 60) -and $backend.Started) {
        Invoke-Warmup
      }
    }

    try { Register-ObjectEvent -InputObject ([Microsoft.Win32.SystemEvents]) -EventName PowerModeChanged -SourceIdentifier 'TvPower' | Out-Null } catch {}
    try { Register-ObjectEvent -InputObject ([System.Net.NetworkInformation.NetworkChange]) -EventName NetworkAvailabilityChanged -SourceIdentifier 'TvNet' | Out-Null } catch {}
    try { Register-ObjectEvent -InputObject ([System.Net.NetworkInformation.NetworkChange]) -EventName NetworkAddressChanged -SourceIdentifier 'TvAddr' | Out-Null } catch {}

    while ($true) {
      try {
        $evt = Wait-Event -Timeout 120
        $woke = $false
        if ($evt) {
          $events = @(Get-Event -ErrorAction SilentlyContinue)
          $events | Remove-Event -ErrorAction SilentlyContinue
          foreach ($item in $events) {
            if ($item.SourceIdentifier -eq 'TvPower' -and $item.SourceEventArgs.Mode -eq [Microsoft.Win32.PowerModes]::Resume) {
              $woke = $true
            } elseif ($item.SourceIdentifier -eq 'TvNet' -and $item.SourceEventArgs.IsAvailable) {
              $woke = $true
            } elseif ($item.SourceIdentifier -eq 'TvAddr') {
              $woke = $true
            }
          }
          if (-not $woke) {
            Start-Sleep -Seconds 5
            continue
          }
          $nextTunnelAt = [DateTime]::MinValue
          $nextTunnelProbeAt = [DateTime]::MinValue
          Start-Sleep -Seconds 2
        }
        $now = Get-Date
        if ($now -ge $nextPruneAt) {
          Prune-DataLogs
          $nextPruneAt = $now.AddMinutes(60)
        }
        if (Ensure-Ollama) {
          $backend = Ensure-Backend
          if ($backend.Ok) {
            if ($backend.Started) { Invoke-Warmup }
            if ($now -ge $nextTunnelAt) {
              $probeDue = ($now -ge $nextTunnelProbeAt)
              if (Ensure-Tunnel -Sync -SkipRemoteCheck:(-not $probeDue)) {
                $tunnelFails = 0
                $nextTunnelAt = [DateTime]::MinValue
                if ($probeDue) {
                  $nextTunnelProbeAt = $now.AddSeconds(180)
                }
              } else {
                $retryDelays = @(15, 30, 60, 120, 180)
                $idx = [Math]::Min($tunnelFails, $retryDelays.Length - 1)
                $delay = $retryDelays[$idx]
                $tunnelFails = [Math]::Min($retryDelays.Length, $tunnelFails + 1)
                $nextTunnelAt = $now.AddSeconds($delay)
                $nextTunnelProbeAt = [DateTime]::MinValue
              }
            }
          }
        }
      } catch {
        Write-Log ("Watchdog cycle error: {0}" -f $_.Exception.Message)
        Start-Sleep -Seconds 15
      }
    }
  } catch {
    Write-Log ("Watchdog fatal error: {0}" -f $_.Exception.Message)
    exit 1
  } finally {
    try { Get-EventSubscriber | Unregister-Event -Force -ErrorAction SilentlyContinue } catch {}
    try { Get-Event | Remove-Event -ErrorAction SilentlyContinue } catch {}
    try { $mutex.ReleaseMutex() } catch {}
    try { $mutex.Dispose() } catch {}
  }
  exit 0
}

try {
  Write-Log 'Starting THALAIVAR autostart.'
  if (-not (Ensure-Ollama)) { exit 1 }
  Write-Log 'Ollama is reachable.'

  $backend = Ensure-Backend
  if (-not $backend.Ok) { exit 1 }
  Write-Log 'Backend is healthy.'

  Ensure-Tunnel
  if ($backend.Started) { Invoke-Warmup }
  if (-not $Once) {
    Start-WatchdogIfNeeded
  }
  Write-Log 'Autostart complete.'
  exit 0
} catch {
  Write-Log ("Autostart error: {0}" -f $_.Exception.Message)
  exit 1
}
