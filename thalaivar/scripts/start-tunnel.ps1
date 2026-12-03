[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$scriptDir = $PSScriptRoot
$backendDir = Split-Path -Parent $scriptDir
$repoRoot = Split-Path -Parent $backendDir
$dataDir = Join-Path $backendDir 'data'
$tunnelGistId = 'ad96bb04ec7472abd05bd6a9d960a585'
$tunnelFileName = 'thalaivar-tunnel.json'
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
if ($envValues['THALAIVAR_TUNNEL_GIST_ID']) { $tunnelGistId = [string]$envValues['THALAIVAR_TUNNEL_GIST_ID'] }
$apiToken = [string]$envValues['THALAIVAR_API_TOKEN']
$tunnelToken = [string]$envValues['THALAIVAR_TUNNEL_TOKEN']
$fixedUrl = ([string]$envValues['THALAIVAR_TUNNEL_URL']).Trim().TrimEnd('/')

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

function Start-HiddenCloudflared {
  param(
    [Parameter(Mandatory=$true)][string]$CloudflaredPath,
    [Parameter(Mandatory=$true)][string[]]$CloudflaredArgs,
    [Parameter(Mandatory=$true)][hashtable]$Logs
  )
  $before = @(Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
  $comspec = $env:ComSpec
  if (-not $comspec) { $comspec = Join-Path $env:SystemRoot 'System32\cmd.exe' }
  $argLine = ($CloudflaredArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
  $inner = '"' + $CloudflaredPath + '" ' + $argLine + ' >> "' + $Logs.Out + '" 2>> "' + $Logs.Err + '"'
  $cmdArgs = '/d /s /c "' + $inner + '"'
  Start-Process -FilePath $comspec -ArgumentList $cmdArgs -WindowStyle Hidden | Out-Null
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    $proc = Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue |
      Where-Object { $before -notcontains $_.Id } |
      Select-Object -First 1
    if ($proc) { return $proc }
  }
  throw 'cloudflared did not start.'
}

function Find-GhCli {
  $candidates = @(
    "$env:ProgramFiles\GitHub CLI\gh.exe",
    "${env:ProgramFiles(x86)}\GitHub CLI\gh.exe",
    "$env:LOCALAPPDATA\Programs\GitHub CLI\gh.exe"
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  $cmd = Get-Command gh -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return ''
}

function Invoke-HiddenTool([string]$FileName, [string[]]$ArgsList, [string]$StdinText = '') {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FileName
  $escapedArgs = foreach ($arg in $ArgsList) {
    if ($arg -match '[\s"]') { '"' + ($arg -replace '"', '\"') + '"' } else { $arg }
  }
  $psi.Arguments = ($escapedArgs -join ' ')
  $psi.WorkingDirectory = $repoRoot
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  if ($StdinText) { $psi.RedirectStandardInput = $true }
  $psi.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'
  $proc = [System.Diagnostics.Process]::Start($psi)
  if ($StdinText) {
    $proc.StandardInput.Write($StdinText)
    $proc.StandardInput.Close()
  }
  $stdout = $proc.StandardOutput.ReadToEnd()
  $stderr = $proc.StandardError.ReadToEnd()
  $proc.WaitForExit()
  return @{
    ExitCode = $proc.ExitCode
    Stdout = $stdout.Trim()
    Output = (($stdout + "`n" + $stderr).Trim())
  }
}

function Get-GitHubToken {
  if ($env:GH_TOKEN) { return $env:GH_TOKEN.Trim() }
  if ($envValues['GH_TOKEN']) { return ([string]$envValues['GH_TOKEN']).Trim() }

  $gh = Find-GhCli
  if ($gh) {
    $res = Invoke-HiddenTool $gh @('auth', 'token')
    if ($res.ExitCode -eq 0 -and $res.Stdout) { return $res.Stdout }
  }

  $git = Get-Command git -ErrorAction SilentlyContinue
  if ($git) {
    $credRes = Invoke-HiddenTool $git.Source @('credential', 'fill') "protocol=https`nhost=github.com`n`n"
    if ($credRes.ExitCode -eq 0 -and $credRes.Stdout) {
      foreach ($line in ($credRes.Stdout -split "`r?`n")) {
        if ($line -match '^password=(.+)$') { return $Matches[1].Trim() }
      }
    }
  }
  return ''
}

function Publish-Url([string]$Url) {
  if (-not $tunnelGistId) {
    Write-Log 'Gist ID not configured; tunnel address not published.'
    return $false
  }
  $jsonPath = Join-Path $dataDir 'tunnel-address.json'
  $payload = @{
    url = $Url
    updated = (Get-Date).ToUniversalTime().ToString('o')
  } | ConvertTo-Json -Compress
  Set-Content -LiteralPath $jsonPath -Value $payload -Encoding ASCII -NoNewline

  $token = Get-GitHubToken
  if (-not $token) {
    Write-Log 'GitHub authentication token unavailable for tunnel Gist update.'
    return $false
  }

  $filesObj = @{}
  $filesObj[$tunnelFileName] = @{ content = $payload }
  $body = @{ files = $filesObj } | ConvertTo-Json -Depth 4 -Compress

  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $headers = @{
    Authorization = "Bearer $token"
    Accept = 'application/vnd.github+json'
    'User-Agent' = 'THALAIVAR-M2028'
  }
  for ($attempt = 1; $attempt -le 3; $attempt++) {
    try {
      Invoke-RestMethod -Method Patch -Uri ("https://api.github.com/gists/{0}" -f $tunnelGistId) -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 20 | Out-Null
      Set-Content -LiteralPath $publishedFile -Value $Url -Encoding ASCII
      Write-Log 'Tunnel address published to Gist.'
      return $true
    } catch {
      if ($attempt -eq 3) {
        Write-Log ("Tunnel address publish failed: {0}" -f $_.Exception.Message)
        return $false
      }
      Start-Sleep -Seconds 2
    }
  }
  return $false
}

function Get-OwnCloudflaredProcesses {
  $targets = @()
  $trackedPidRaw = Read-Trimmed $pidFile
  if ($trackedPidRaw -match '^\d+$') {
    $tracked = Get-Process -Id ([int]$trackedPidRaw) -ErrorAction SilentlyContinue
    if ($tracked -and $tracked.ProcessName -eq 'cloudflared') { $targets += $tracked }
  }
  try {
    $procs = Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue
    foreach ($proc in $procs) {
      $cmd = [string]$proc.CommandLine
      if ($cmd -match [regex]::Escape("127.0.0.1:$port")) {
        $existing = $targets | Where-Object { $_.Id -eq $proc.ProcessId }
        if (-not $existing) {
          $targets += (Get-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue)
        }
      }
    }
  } catch {}
  return @($targets | Where-Object { $_ })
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

  if ($tunnelToken -and $fixedUrl) {
    if ($trackedProc) {
      Write-Log 'Stable tunnel process is already running.'
      Set-Content -LiteralPath $urlFile -Value $fixedUrl -Encoding ASCII
      if ($publishedUrl -ne $fixedUrl) { Publish-Url $fixedUrl | Out-Null }
      exit 0
    }
    foreach ($proc in (Get-OwnCloudflaredProcesses)) {
      try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch {}
    }
    Start-Sleep -Seconds 2
    $logs = Select-LogPair
    Write-Log 'Starting cloudflared stable tunnel.'
    $process = Start-HiddenCloudflared -CloudflaredPath $cloudflared -CloudflaredArgs @('--no-autoupdate', 'tunnel', 'run', '--token', $tunnelToken) -Logs $logs
    Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ASCII
    Write-Log ("cloudflared PID: {0}" -f $process.Id)
    Start-Sleep -Seconds 5
    Set-Content -LiteralPath $urlFile -Value $fixedUrl -Encoding ASCII
    Write-Log ("Tunnel URL: {0}" -f $fixedUrl)
    Publish-Url $fixedUrl | Out-Null
    exit 0
  }

  $freshGrace = $false
  if (Test-Path -LiteralPath $urlFile) {
    try {
      $ageSec = ((Get-Date) - (Get-Item -LiteralPath $urlFile).LastWriteTime).TotalSeconds
      $freshGrace = ($ageSec -ge 0 -and $ageSec -lt 75)
    } catch {}
  }
  if ($trackedProc -and $existingUrl -and ($freshGrace -or (Test-Tunnel $existingUrl))) {
    Remove-Item -LiteralPath (Join-Path $dataDir 'tunnel-cooldown-until.txt') -Force -ErrorAction SilentlyContinue
    if ($publishedUrl -ne $existingUrl) {
      Write-Log ("Publishing existing healthy tunnel: {0}" -f $existingUrl)
      Publish-Url $existingUrl | Out-Null
    }
    exit 0
  }

  Write-Log 'Checking THALAIVAR tunnel.'
  $owned = @(Get-OwnCloudflaredProcesses)
  if ($owned.Count -gt 0) {
    Write-Log 'Stopping stale cloudflared processes.'
    foreach ($proc in $owned) {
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
  $process = Start-HiddenCloudflared -CloudflaredPath $cloudflared -CloudflaredArgs @('--no-autoupdate', 'tunnel', '--url', ("http://127.0.0.1:{0}" -f $port)) -Logs $logs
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
    $errTail = ''
    if (Test-Path -LiteralPath $logs.Err) {
      try { $errTail = (Get-Content -LiteralPath $logs.Err -Tail 20 -ErrorAction Stop) -join "`n" } catch {}
    }
    if ($errTail -match 'status 429' -or $errTail -match 'Tunnelstore request failed') {
      $cooldownFile = Join-Path $dataDir 'tunnel-cooldown-until.txt'
      $until = (Get-Date).AddMinutes(10)
      Set-Content -LiteralPath $cooldownFile -Value $until.ToString('o') -Encoding ASCII
      Write-Log ("Cloudflare is rate-limiting new quick tunnels; next attempt after {0}." -f $until.ToString('HH:mm'))
    }
    Write-Log 'Tunnel URL was not found.'
    exit 1
  }
  Set-Content -LiteralPath $urlFile -Value $url -Encoding ASCII
  Remove-Item -LiteralPath (Join-Path $dataDir 'tunnel-cooldown-until.txt') -Force -ErrorAction SilentlyContinue
  Write-Log ("Tunnel URL: {0}" -f $url)
  if (-not (Test-Tunnel $url -Attempts 1 -TimeoutSec 3)) {
    Write-Log 'Publishing new tunnel URL immediately for auto-discovery.'
  }
  Publish-Url $url | Out-Null
  exit 0
} catch {
  Write-Log ("Tunnel error: {0}" -f $_.Exception.Message)
  exit 1
}
