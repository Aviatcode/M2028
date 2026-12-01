[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$scriptDir = $PSScriptRoot
$backendDir = Split-Path -Parent $scriptDir
$repoRoot = Split-Path -Parent $backendDir
$dataDir = Join-Path $backendDir 'data'
$tunnelBranch = 'tunnel-address'
$logPath = Join-Path $dataDir 'tunnel.log'
$urlFile = Join-Path $dataDir 'tunnel-url.txt'
$publishedFile = Join-Path $dataDir 'tunnel-published.txt'
$pidFile = Join-Path $dataDir 'tunnel.pid'

New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

function Write-Log([string]$Message) {
  if (Test-Path -LiteralPath $logPath) {
    try {
      if ((Get-Item -LiteralPath $logPath).Length -gt 131072) {
        $tail = Get-Content -LiteralPath $logPath -Tail 200
        Set-Content -LiteralPath $logPath -Value $tail
      }
    } catch {}
  }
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

function Find-Cloudflared {
  $candidates = @(
    "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe",
    "$env:ProgramFiles\cloudflared\cloudflared.exe",
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  $command = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  return ''
}

$envValues = Read-DotEnv (Join-Path $backendDir '.env')
$port = 8787
if ($envValues['THALAIVAR_PORT'] -match '^\d+$') { $port = [int]$envValues['THALAIVAR_PORT'] }
$apiToken = [string]$envValues['THALAIVAR_API_TOKEN']

function Test-Tunnel([string]$Url, [int]$Attempts = 2, [int]$TimeoutSec = 10) {
  if (-not $Url) { return $false }
  for ($attempt = 0; $attempt -lt $Attempts; $attempt++) {
    try {
      $headers = @{}
      if ($apiToken) { $headers['Authorization'] = "Bearer $apiToken" }
      $response = Invoke-WebRequest -Uri ("{0}/api/health" -f $Url.TrimEnd('/')) -UseBasicParsing -Headers $headers -TimeoutSec $TimeoutSec
      if ($response.StatusCode -eq 200) { return $true }
    } catch {}
    if ($attempt + 1 -lt $Attempts) { Start-Sleep -Seconds 2 }
  }
  return $false
}

function Read-Trimmed([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    return (Get-Content -LiteralPath $Path -Raw).Trim()
  }
  return ''
}

function Select-LogPair {
  $outLog = Join-Path $dataDir 'cloudflared.out.log'
  $errLog = Join-Path $dataDir 'cloudflared.err.log'
  $locked = $false
  foreach ($path in @($outLog, $errLog)) {
    if (Test-Path -LiteralPath $path) {
      try {
        Remove-Item -LiteralPath $path -ErrorAction Stop
      } catch {
        $locked = $true
      }
    }
  }
  if ($locked) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $outLog = Join-Path $dataDir ("cloudflared-{0}.out.log" -f $stamp)
    $errLog = Join-Path $dataDir ("cloudflared-{0}.err.log" -f $stamp)
  }
  Get-ChildItem -LiteralPath $dataDir -Filter 'cloudflared-*.log' -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddHours(-2) } |
    ForEach-Object { try { Remove-Item -LiteralPath $_.FullName -ErrorAction Stop } catch {} }
  return @{ Out = $outLog; Err = $errLog }
}

function Invoke-HiddenGit([string]$GitPath, [string[]]$GitArgs) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $GitPath
  $escapedArgs = foreach ($arg in $GitArgs) {
    if ($arg -match '[\s"]') { '"' + ($arg -replace '"', '\"') + '"' } else { $arg }
  }
  $psi.Arguments = ($escapedArgs -join ' ')
  $psi.WorkingDirectory = $repoRoot
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'
  $proc = [System.Diagnostics.Process]::Start($psi)
  $stdout = $proc.StandardOutput.ReadToEnd()
  $stderr = $proc.StandardError.ReadToEnd()
  $proc.WaitForExit()
  return @{
    ExitCode = $proc.ExitCode
    Output = (($stdout + "`n" + $stderr).Trim())
  }
}

function Publish-Url([string]$Url) {
  $git = Get-Command git -ErrorAction SilentlyContinue
  if (-not $git) {
    Write-Log 'git not found; tunnel address not published.'
    return
  }
  $jsonPath = Join-Path $dataDir 'tunnel-address.json'
  $payload = @{
    url = $Url
    updated = (Get-Date).ToUniversalTime().ToString('o')
  } | ConvertTo-Json -Compress
  Set-Content -LiteralPath $jsonPath -Value $payload -Encoding ASCII -NoNewline
  $hashRes = Invoke-HiddenGit $git.Source @('-C', $repoRoot, 'hash-object', '-w', $jsonPath)
  $hash = $hashRes.Output
  if ($hashRes.ExitCode -ne 0 -or -not $hash) { throw ("git hash-object failed: {0}" -f $hash) }

  $indexFile = Join-Path $dataDir ('tunnel-{0}.index' -f [guid]::NewGuid().ToString('N'))
  $previousIndex = $env:GIT_INDEX_FILE
  try {
    $env:GIT_INDEX_FILE = $indexFile
    $readRes = Invoke-HiddenGit $git.Source @('-C', $repoRoot, 'read-tree', '--empty')
    if ($readRes.ExitCode -ne 0) { throw ("git read-tree failed: {0}" -f $readRes.Output) }
    $addRes = Invoke-HiddenGit $git.Source @('-C', $repoRoot, 'update-index', '--add', '--cacheinfo', '100644', $hash, 'thalaivar-tunnel.json')
    if ($addRes.ExitCode -ne 0) { throw ("git update-index failed: {0}" -f $addRes.Output) }
    $treeRes = Invoke-HiddenGit $git.Source @('-C', $repoRoot, 'write-tree')
    $tree = $treeRes.Output
    if ($treeRes.ExitCode -ne 0 -or -not $tree) { throw ("git write-tree failed: {0}" -f $tree) }
  } finally {
    if ($null -eq $previousIndex) { Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue }
    else { $env:GIT_INDEX_FILE = $previousIndex }
    Remove-Item -LiteralPath $indexFile -Force -ErrorAction SilentlyContinue
  }

  $commitRes = Invoke-HiddenGit $git.Source @('-C', $repoRoot, '-c', 'user.name=THALAIVAR', '-c', 'user.email=thalaivar@localhost', 'commit-tree', $tree, '-m', 'Update THALAIVAR tunnel address')
  $commit = $commitRes.Output
  if ($commitRes.ExitCode -ne 0 -or -not $commit) { throw ("git commit-tree failed: {0}" -f $commit) }
  $pushRes = Invoke-HiddenGit $git.Source @('-C', $repoRoot, 'push', '--force', '--quiet', 'origin', ("{0}:refs/heads/{1}" -f $commit, $tunnelBranch))
  if ($pushRes.ExitCode -ne 0) { throw ("git push failed: {0}" -f $pushRes.Output) }
  Set-Content -LiteralPath $publishedFile -Value $Url -Encoding ASCII
  Write-Log 'Tunnel address published.'
}

try {
  $cloudflared = Find-Cloudflared
  if (-not $cloudflared) {
    Write-Log 'cloudflared was not found.'
    exit 1
  }

  $existingUrl = Read-Trimmed $urlFile
  $publishedUrl = Read-Trimmed $publishedFile
  $trackedPidRaw = Read-Trimmed $pidFile
  $trackedProc = $null
  if ($trackedPidRaw -match '^\d+$') {
    $candidate = Get-Process -Id ([int]$trackedPidRaw) -ErrorAction SilentlyContinue
    if ($candidate -and $candidate.ProcessName -eq 'cloudflared') {
      $trackedProc = $candidate
    }
  }
  $processes = @(Get-Process -Name cloudflared -ErrorAction SilentlyContinue)
  if ($trackedProc -and (Test-Tunnel $existingUrl)) {
    if ($publishedUrl -ne $existingUrl) {
      Write-Log ("Publishing existing healthy tunnel: {0}" -f $existingUrl)
      try { Publish-Url $existingUrl } catch { Write-Log ("Tunnel address publish failed: {0}" -f $_.Exception.Message) }
    }
    exit 0
  }

  Write-Log 'Checking THALAIVAR tunnel.'
  if ($processes.Count -gt 0) {
    Write-Log 'Stopping stale cloudflared processes.'
    foreach ($proc in $processes) {
      try {
        Stop-Process -Id $proc.Id -Force -ErrorAction Stop
      } catch {
        Write-Log ("Could not stop cloudflared PID {0}: {1}" -f $proc.Id, $_.Exception.Message)
      }
    }
    Start-Sleep -Seconds 2
  }

  $logs = Select-LogPair
  Write-Log 'Starting cloudflared quick tunnel.'
  $process = Start-Process -FilePath $cloudflared -ArgumentList @('tunnel', '--url', ("http://127.0.0.1:{0}" -f $port), '--no-autoupdate') -WindowStyle Hidden -RedirectStandardOutput $logs.Out -RedirectStandardError $logs.Err -PassThru
  Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ASCII
  Write-Log ("cloudflared PID: {0}" -f $process.Id)

  $url = ''
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Path -LiteralPath $logs.Err) {
      $match = Select-String -LiteralPath $logs.Err -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -Last 1
      if ($match) {
        $url = $match.Matches[0].Value
        break
      }
    }
    if ($process.HasExited) {
      Write-Log ("cloudflared exited early with code {0}." -f $process.ExitCode)
      break
    }
  }
  if (-not $url) {
    Write-Log 'Tunnel URL was not found.'
    exit 1
  }
  Set-Content -LiteralPath $urlFile -Value $url -Encoding ASCII
  Write-Log ("Tunnel URL: {0}" -f $url)
  if (-not (Test-Tunnel $url -Attempts 1 -TimeoutSec 3)) {
    Write-Log 'Publishing new tunnel URL immediately for auto-discovery.'
  }
  try {
    Publish-Url $url
  } catch {
    Write-Log ("Tunnel address publish failed: {0}" -f $_.Exception.Message)
    exit 1
  }
  exit 0
} catch {
  Write-Log ("Tunnel error: {0}" -f $_.Exception.Message)
  exit 1
}
