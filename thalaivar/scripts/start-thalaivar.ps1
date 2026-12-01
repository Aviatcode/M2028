[CmdletBinding()]
param(
  [int]$Port = 0,
  [string]$Model = ''
)

$ErrorActionPreference = 'Stop'
$scriptDir = $PSScriptRoot
$backendDir = Split-Path -Parent $scriptDir
$dataDir = Join-Path $backendDir 'data'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$logPath = Join-Path $dataDir 'autostart.log'

function Write-Log([string]$Message) {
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

try {
  Write-Log 'Starting THALAIVAR autostart.'

  if (-not (Test-Ollama)) {
    $ollama = Get-Command ollama -ErrorAction SilentlyContinue
    if (-not $ollama) {
      Write-Log 'Ollama command not found. Install Ollama first.'
      exit 1
    }
    Write-Log 'Ollama API is down; starting "ollama serve".'
    Start-Process -FilePath $ollama.Source -ArgumentList 'serve' -WindowStyle Hidden `
      -RedirectStandardOutput (Join-Path $dataDir 'ollama.out.log') `
      -RedirectStandardError (Join-Path $dataDir 'ollama.err.log')
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Seconds 2
      if (Test-Ollama) { break }
    }
  }

  if (-not (Test-Ollama)) {
    Write-Log 'Ollama did not become reachable.'
    exit 1
  }
  Write-Log 'Ollama is reachable.'

  if (-not (Test-Backend)) {
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) {
      Write-Log 'Node.js was not found on PATH.'
      exit 1
    }
    Write-Log 'Starting THALAIVAR backend.'
    Start-Process -FilePath $node.Source -ArgumentList 'server/server.js' -WorkingDirectory $backendDir -WindowStyle Hidden `
      -RedirectStandardOutput (Join-Path $dataDir 'backend.out.log') `
      -RedirectStandardError (Join-Path $dataDir 'backend.err.log')
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Seconds 1
      if (Test-Backend) { break }
    }
  }

  if (-not (Test-Backend)) {
    Write-Log 'THALAIVAR backend did not become healthy.'
    exit 1
  }
  Write-Log 'Backend is healthy.'

  $headers = @{}
  if ($apiToken) { $headers['Authorization'] = "Bearer $apiToken" }
  $body = @{ model = $Model } | ConvertTo-Json -Compress
  try {
    $warm = Invoke-RestMethod -Uri ("http://127.0.0.1:{0}/api/warmup" -f $Port) -Method Post -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 300
    Write-Log ("Warmup complete: {0}" -f $warm.model)
  } catch {
    Write-Log ("Warmup failed: {0}" -f $_.Exception.Message)
  }

  $tunnelScript = Join-Path $scriptDir 'start-tunnel.ps1'
  if (Test-Path -LiteralPath $tunnelScript) {
    Write-Log 'Launching tunnel.'
    $tunnelProcess = Start-Process -FilePath 'powershell.exe' -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$tunnelScript`"" -WindowStyle Hidden -PassThru
    Write-Log ("Tunnel launcher PID: {0}" -f $tunnelProcess.Id)
  } else {
    Write-Log 'Tunnel script not found.'
  }
  Write-Log 'Autostart complete.'
  exit 0
} catch {
  Write-Log ("Autostart error: {0}" -f $_.Exception.Message)
  exit 1
}
