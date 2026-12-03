[CmdletBinding()]
param(
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$watcherScript = Join-Path $PSScriptRoot 'presence-watcher.js'
$hiddenVbs = Join-Path $PSScriptRoot 'presence-hidden.vbs'
$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'THALAIVAR AI.lnk'
$taskName = 'THALAIVAR AI'
$presencePidFile = Join-Path (Split-Path -Parent $PSScriptRoot) 'data\presence.pid'

function Stop-PresenceWatcher {
  try {
    $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue
    foreach ($proc in $procs) {
      $cmd = [string]$proc.CommandLine
      if ($cmd -match 'presence-watcher\.js') {
        try { Stop-Process -Id $proc.ProcessId -Force -ErrorAction Stop } catch {}
      }
    }
  } catch {}
  try {
    $ws = Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" -ErrorAction SilentlyContinue
    foreach ($proc in $ws) {
      $cmd = [string]$proc.CommandLine
      if ($cmd -match 'presence-hidden\.vbs') {
        try { Stop-Process -Id $proc.ProcessId -Force -ErrorAction Stop } catch {}
      }
    }
  } catch {}
  Remove-Item -LiteralPath $presencePidFile -Force -ErrorAction SilentlyContinue
}

function Stop-LegacyWatchdog {
  try {
    $procs = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue
    foreach ($proc in $procs) {
      $cmd = [string]$proc.CommandLine
      if ($cmd -match 'start-thalaivar\.ps1' -and $cmd -match '-Watch') {
        try { Stop-Process -Id $proc.ProcessId -Force -ErrorAction Stop } catch {}
      }
    }
    $ws = Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" -ErrorAction SilentlyContinue
    foreach ($proc in $ws) {
      $cmd = [string]$proc.CommandLine
      if ($cmd -match 'start-hidden\.vbs') {
        try { Stop-Process -Id $proc.ProcessId -Force -ErrorAction Stop } catch {}
      }
    }
  } catch {}
}

if ($Uninstall) {
  try {
    $existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($existingTask) {
      try { Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue } catch {}
      Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction Stop
      Write-Output "Removed scheduled task: $taskName"
    }
  } catch {
    Write-Warning ("Could not remove scheduled task '{0}': {1}" -f $taskName, $_.Exception.Message)
  }
  Stop-PresenceWatcher
  Stop-LegacyWatchdog
  if (Test-Path -LiteralPath $shortcutPath) {
    Remove-Item -LiteralPath $shortcutPath -Force
    Write-Output "Removed autostart shortcut: $shortcutPath"
  } else {
    Write-Output 'Autostart shortcut was not installed.'
  }
  Write-Output 'THALAIVAR will no longer start with Windows. You can still start it manually with start-thalaivar.ps1.'
  exit 0
}

if (-not (Test-Path -LiteralPath $watcherScript)) {
  throw "Presence watcher not found: $watcherScript"
}
if (-not (Test-Path -LiteralPath $hiddenVbs)) {
  throw "Presence launcher not found: $hiddenVbs"
}

Stop-PresenceWatcher
Stop-LegacyWatchdog

$wscript = Get-Command wscript.exe -ErrorAction SilentlyContinue
$binary = $env:ComSpec
$arguments = ''
if ($wscript) {
  $binary = $wscript.Source
  $arguments = "//B //Nologo `"$hiddenVbs`""
} else {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { throw 'Node.js was not found on PATH.' }
  $binary = $node.Source
  $arguments = "`"$watcherScript`""
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $binary
$shortcut.Arguments = $arguments
$shortcut.WindowStyle = 7
$shortcut.WorkingDirectory = Split-Path -Parent $PSScriptRoot
$shortcut.Description = 'Watch the M2028 website and start THALAIVAR AI only while it is open'
$shortcut.Save()

Write-Output "Installed autostart shortcut: $shortcutPath"

try {
  $action = New-ScheduledTaskAction -Execute $binary -Argument $arguments -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
  $logonTrigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $keepAliveTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
  $triggers = @($logonTrigger, $keepAliveTrigger)
  try {
    $unlockCim = Get-CimClass -Namespace 'Root/Microsoft/Windows/TaskScheduler' -ClassName 'MSFT_TaskSessionStateChangeTrigger' -ErrorAction Stop
    $unlockTrigger = New-CimInstance -CimClass $unlockCim -Property @{
      Enabled = $true
      StateChange = [uint32]8
      UserId = "$env:USERDOMAIN\$env:USERNAME"
    } -ClientOnly -ErrorAction Stop
    $triggers += $unlockTrigger
  } catch {}
  $settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -DontStopOnIdleEnd `
    -Hidden `
    -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew
  $desc = 'Watches the M2028 website and starts THALAIVAR AI only while a site tab is open. When the site closes, THALAIVAR and Ollama are shut down to free laptop resources.'
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Settings $settings -Description $desc -Force -ErrorAction Stop | Out-Null
  Write-Output "Installed scheduled task: $taskName (keeps the website watcher alive at logon and after unlock)"
  try { Start-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue } catch {}
} catch {
  Write-Warning ("Could not register scheduled task '{0}' ({1}); the Startup shortcut remains active." -f $taskName, $_.Exception.Message)
}

Write-Output 'THALAIVAR now runs only while the M2028 website is open. Open the site to wake it up; close the site to shut it down.'
