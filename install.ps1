# M2028 extension installer / updater for Windows (no .exe needed).
#
# Run in PowerShell (this is PowerShell syntax - do NOT use the macOS/Linux
# "curl -fsSL ... | bash" command here, it will not work):
#
#   & ([scriptblock]::Create((irm 'https://aviatcode.github.io/M2028/install.ps1'))) brave
#
# Valid arguments: brave (default), chrome, edge
#
# Optional switches (add after the browser name):
#   -Schedule     Set up a background task that checks for a new version when you sign in, when the
#                 network connects and every 5 minutes, and installs it. The extension (v2.9.1 or
#                 newer) notices the new files and reloads itself, so no clicks are needed.
#                 No admin rights needed; runs only while you're logged in.
#   -Unschedule   Remove that background task.
#   -Quiet        Print less and skip copying the folder path to the clipboard (used by the
#                 scheduled run itself; you can also pass it by hand for a silent update).
#
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads other characters in a saved script, and
# the scheduled copy then fails to run.
#
# This installer NEVER opens a browser or Explorer window. When it finishes it copies the install
# folder path to your clipboard, so the one-time "Load unpacked" step is just: Ctrl+V.
#
# Examples:
#   & ([scriptblock]::Create((irm 'https://aviatcode.github.io/M2028/install.ps1'))) brave -Schedule
#   & ([scriptblock]::Create((irm 'https://aviatcode.github.io/M2028/install.ps1'))) brave -Unschedule
param([string]$Browser = 'brave', [switch]$Schedule, [switch]$Unschedule, [switch]$Quiet)
$IsFile = [bool]$PSCommandPath   # true for the scheduled run (-File); false when pasted as a command
# `exit` would close the user's whole terminal when this is pasted as a command, so we stop with a private exception instead.
function Stop-M2028([int]$code) { if ($IsFile) { exit $code } else { throw 'M2028_STOP' } }
try {
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'   # the progress bar makes downloads very slow in Windows PowerShell

$Base = 'https://aviatcode.github.io/M2028'
# Not inside AppData: Chrome refuses to let a website write there, which is what stops the one-click update on the site.
$Dir  = Join-Path $env:USERPROFILE 'M2028-Extension'
$OldDir = Join-Path $env:LOCALAPPDATA 'M2028-Extension'
$Tmp  = "$Dir.new"
$required = 'manifest.json','background.js','content.js','detect.js','wallpaper-bridge.js','popup.html','popup.js','block-ui.js','blocked.html','blocked.js','options.html','options.js','favicon-32.png','icon-192.png'
$optional = 'video-watch.js','popup.css','options.css','leaf-icons.css','stickers.js','offscreen.html','offscreen.js','index.html','solid-2.js','solid-tabs.js','pom-duo.webp','sussurus1.mp3','icon-512.png','apple-touch-icon.png','favicon.ico'
$TaskName = 'M2028AutoUpdate'

if ($Unschedule) {
  try { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction Stop }
  catch { } # fine if it never existed
  Write-Host "Removed the background auto-update task (if it existed). Manual 'copy install command' updates are back to how they were." -ForegroundColor Green
  return
}

# --- Normalize / validate the browser argument ---
$BrowserNorm = $Browser.Trim().ToLowerInvariant()
if ($BrowserNorm -notin @('brave', 'chrome', 'edge')) {
  Write-Host "Unknown browser '$Browser' - expected brave, chrome, or edge. Defaulting to brave." -ForegroundColor Yellow
  $BrowserNorm = 'brave'
}

function Fail($msg) {
  Write-Host "ERROR: $msg" -ForegroundColor Red
  if (Test-Path $Tmp) { Remove-Item $Tmp -Recurse -Force -ErrorAction SilentlyContinue }
  Stop-M2028 1
}

# The background run: compare the version and build stamp, and stop unless they differ from the installed copy.
# The network is often not ready yet right after waking or joining Wi-Fi, so try for about a minute.
if ($Quiet -and -not $Schedule -and (Test-Path (Join-Path $Dir 'manifest.json'))) {
  $remoteObj = $null
  foreach ($try in 1..6) {
    try { $remoteObj = Invoke-RestMethod -Uri "$Base/manifest.json?t=$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())" -TimeoutSec 20 } catch {}
    if ($remoteObj -and $remoteObj.version) { break }
    if ($try -lt 6) { Start-Sleep -Seconds 10 }
  }
  if (-not $remoteObj -or -not $remoteObj.version) { return }
  $localObj = $null
  try { $localObj = Get-Content (Join-Path $Dir 'manifest.json') -Raw | ConvertFrom-Json } catch {}
  if ($remoteObj.version -eq $localObj.version -and $remoteObj.version_name -eq $localObj.version_name) { return }
}

if (Test-Path $Tmp) { Remove-Item $Tmp -Recurse -Force }
New-Item -ItemType Directory -Path $Tmp -Force | Out-Null
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

Write-Host "Downloading the latest M2028 extension files to a staging folder..."
foreach ($f in $required) {
  $dest = Join-Path $Tmp $f
  try {
    Invoke-WebRequest -UseBasicParsing -Uri "$Base/${f}?t=$stamp" -OutFile $dest -TimeoutSec 60
  } catch {
    Fail "could not download $f ($($_.Exception.Message))"
  }
  # Catch empty or truncated downloads (e.g. a 200 response with no/zero-byte body).
  $item = Get-Item $dest -ErrorAction SilentlyContinue
  if (-not $item -or $item.Length -eq 0) {
    Fail "downloaded $f but it was empty - the file may have moved or the host is serving an error page"
  }
}
foreach ($f in $optional) {
  $dest = Join-Path $Tmp $f
  try {
    Invoke-WebRequest -UseBasicParsing -Uri "$Base/${f}?t=$stamp" -OutFile $dest -TimeoutSec 60
    $item = Get-Item $dest -ErrorAction SilentlyContinue
    if (-not $item -or $item.Length -eq 0) { Remove-Item $dest -Force -ErrorAction SilentlyContinue }
  } catch {
    # Skip a file only when the site does not have it (404). A dropped connection must not delete it from the install.
    if ([int]$_.Exception.Response.StatusCode -ne 404) { Fail "could not download $f ($($_.Exception.Message))" }
    Remove-Item $dest -Force -ErrorAction SilentlyContinue
  }
}

# Validate the manifest is real JSON with the fields a Chromium extension needs
# before we let it anywhere near the installed copy.
try {
  $manifestObj = Get-Content (Join-Path $Tmp 'manifest.json') -Raw | ConvertFrom-Json
} catch {
  Fail "downloaded manifest.json is not valid JSON ($($_.Exception.Message))"
}
if (-not $manifestObj.manifest_version -or -not $manifestObj.version -or -not $manifestObj.name) {
  Fail "downloaded manifest.json is missing manifest_version/version/name - refusing to install a broken manifest"
}
$ver = $manifestObj.version

# Only now do we touch the real install directory - staged files are known-good.
$existed = Test-Path (Join-Path $Dir 'manifest.json')
$prevVer = $null
if ($existed) {
  try { $prevVer = (Get-Content (Join-Path $Dir 'manifest.json') -Raw | ConvertFrom-Json).version } catch {}
}

$BackupDir = "$Dir.bak"
$movedAside = $false
try {
  if ($existed) {
    if (Test-Path $BackupDir) { Remove-Item $BackupDir -Recurse -Force }
    Rename-Item $Dir (Split-Path $BackupDir -Leaf)
    $movedAside = $true
  }
  New-Item -ItemType Directory -Path $Dir -Force | Out-Null
  Copy-Item (Join-Path $Tmp '*') $Dir -Recurse -Force
  # The folder is rebuilt from the download, which does not contain install.ps1 itself. Keep the copy the
  # scheduled task runs, otherwise the updates would silently stop after the first run.
  $oldSelf = Join-Path $BackupDir 'install.ps1'
  if ($existed -and (Test-Path $oldSelf)) {
    $self = Join-Path $Dir 'install.ps1'
    Copy-Item $oldSelf $self -Force
    # ...and bring that copy up to date too, so fixes to the installer reach this computer
    try {
      Invoke-WebRequest -UseBasicParsing -Uri "$Base/install.ps1?t=$stamp" -OutFile "$self.new" -TimeoutSec 60
      $parseErrors = $null; $tokens = $null
      [void][System.Management.Automation.Language.Parser]::ParseFile("$self.new", [ref]$tokens, [ref]$parseErrors)
      if ((Get-Item "$self.new").Length -gt 0 -and -not $parseErrors) { Move-Item "$self.new" $self -Force }
    } catch {}
    Remove-Item "$self.new" -Force -ErrorAction SilentlyContinue
  }
} catch {
  # Roll back to the previous working install on any failure during the swap.
  Write-Host "ERROR: install step failed ($($_.Exception.Message)) - restoring previous version." -ForegroundColor Red
  if (($movedAside -or -not $existed) -and (Test-Path $Dir)) { Remove-Item $Dir -Recurse -Force -ErrorAction SilentlyContinue }
  if ($movedAside -and (Test-Path $BackupDir)) { Rename-Item $BackupDir (Split-Path $Dir -Leaf) }
  Remove-Item $Tmp -Recurse -Force -ErrorAction SilentlyContinue
  Stop-M2028 1
}
if (Test-Path $BackupDir) { Remove-Item $BackupDir -Recurse -Force -ErrorAction SilentlyContinue }
Remove-Item $Tmp -Recurse -Force -ErrorAction SilentlyContinue

if ($existed) {
  Write-Host "Updated M2028 from v$prevVer to v$ver in $Dir." -ForegroundColor Green
  Write-Host "Extension v2.9.1 or newer reloads itself within about a minute. Coming from an older version, click the reload arrow on the M2028 card once." -ForegroundColor Green
} else {
  Write-Host "Installed v$ver to $Dir." -ForegroundColor Green
  Write-Host "This does NOT load it into the browser automatically. Turn on Developer mode, click 'Load unpacked', and select that folder." -ForegroundColor Green
}

# --- Optional: schedule this installer to run in the background, so new versions arrive by
#     themselves. Requires no admin rights; only runs while you're logged in. ---
if ($Schedule) {
  try {
    $selfCopy = Join-Path $Dir 'install.ps1'
    Invoke-WebRequest -UseBasicParsing -Uri "$Base/install.ps1?t=$stamp" -OutFile "$selfCopy.new" -TimeoutSec 60
    Move-Item "$selfCopy.new" $selfCopy -Force
    $psExe = (Get-Process -Id $PID).Path
    if (-not $psExe) { $psExe = 'powershell.exe' }
    # conhost --headless runs it with no window at all (a task that runs this often must not flash one).
    $taskArgs = '--headless "' + $psExe + '" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $selfCopy + '" -Browser ' + $BrowserNorm + ' -Quiet'
    $action = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\conhost.exe') -Argument $taskArgs
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
    $every5 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
    $triggers = @($every5)
    # Extra triggers for "right away": signing in, and Windows reporting that a network connected.
    try {
      $triggers += New-ScheduledTaskTrigger -AtLogOn -User ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
      $class = Get-CimClass -ClassName MSFT_TaskEventTrigger -Namespace 'Root/Microsoft/Windows/TaskScheduler'
      $online = New-CimInstance -CimClass $class -ClientOnly
      $online.Enabled = $true
      $online.Subscription = '<QueryList><Query Id="0" Path="Microsoft-Windows-NetworkProfile/Operational"><Select Path="Microsoft-Windows-NetworkProfile/Operational">*[System[(EventID=10000)]]</Select></Query></QueryList>'
      $triggers += $online
    } catch {}
    $task = @{ TaskName = $TaskName; Action = $action; Settings = $settings; Description = 'Installs new versions of the M2028 extension files. Does not touch the browser itself.'; Force = $true }
    try {
      Register-ScheduledTask @task -Trigger $triggers -ErrorAction Stop | Out-Null
      $how = 'when you sign in, when the network connects and every 5 minutes'
    } catch {
      # Some computers do not let a normal user add the extra triggers: the 5-minute check alone still works.
      Register-ScheduledTask @task -Trigger $every5 -ErrorAction Stop | Out-Null
      $how = 'every 5 minutes'
    }
    Write-Host "Automatic updates are on: checked $how. Run with -Unschedule to turn this off." -ForegroundColor Green
  } catch {
    Write-Host "Could not set up the scheduled task ($($_.Exception.Message)). The install itself still succeeded - you can keep updating manually, or try -Schedule again." -ForegroundColor Yellow
  }
}

if ($Quiet) { return }
if ((Test-Path (Join-Path $OldDir 'manifest.json')) -and ($OldDir -ne $Dir)) {
  Write-Host ''
  Write-Host "Your extension is currently loaded from the old folder: $OldDir" -ForegroundColor Yellow
  Write-Host "Switch once: back up from the extension popup, then on the extensions page click Load unpacked and choose $Dir. Do not click Remove, because that deletes the extension's saved data." -ForegroundColor Yellow
}

# No windows are opened. Put the folder path on the clipboard so "Load unpacked" is just Ctrl+V.
$copied = $false
try { Set-Clipboard -Value $Dir; $copied = $true } catch {}
$url = @{ brave = 'brave://extensions'; edge = 'edge://extensions'; chrome = 'chrome://extensions' }[$BrowserNorm]
Write-Host ''
Write-Host ("Folder: $Dir" + $(if ($copied) { '   (path copied to your clipboard)' } else { '' }))
if (-not $existed) {
  Write-Host "Next (first time only): open $url, switch on Developer mode, click Load unpacked, press Ctrl+V, press Enter, then Select Folder."
}

} catch {
  if ($_.Exception.Message -ne 'M2028_STOP') {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    if ($IsFile) { exit 1 }
  }
}
