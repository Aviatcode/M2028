[CmdletBinding()]
param(
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$startScript = Join-Path $PSScriptRoot 'start-thalaivar.ps1'
$hiddenVbs = Join-Path $PSScriptRoot 'start-hidden.vbs'
$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'THALAIVAR AI.lnk'
$taskName = 'THALAIVAR AI'

if ($Uninstall) {
  if (Test-Path -LiteralPath $shortcutPath) {
    Remove-Item -LiteralPath $shortcutPath -Force
    Write-Output "Removed autostart shortcut: $shortcutPath"
  } else {
    Write-Output 'Autostart shortcut was not installed.'
  }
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
  exit 0
}

if (-not (Test-Path -LiteralPath $startScript)) {
  throw "Start script not found: $startScript"
}

$wscript = Get-Command wscript.exe -ErrorAction SilentlyContinue
$powershell = (Get-Command powershell.exe).Source

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
if ($wscript -and (Test-Path -LiteralPath $hiddenVbs)) {
  $shortcut.TargetPath = $wscript.Source
  $shortcut.Arguments = "`"$hiddenVbs`""
  $shortcut.WindowStyle = 1
} else {
  $shortcut.TargetPath = $powershell
  $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`" -Watch"
  $shortcut.WindowStyle = 7
}
$shortcut.WorkingDirectory = Split-Path -Parent $PSScriptRoot
$shortcut.Description = 'Keep THALAIVAR AI backend, Ollama, and tunnel running automatically'
$shortcut.Save()

Write-Output "Installed autostart shortcut: $shortcutPath"

try {
  if ($wscript -and (Test-Path -LiteralPath $hiddenVbs)) {
    $action = New-ScheduledTaskAction -Execute $wscript.Source -Argument "`"$hiddenVbs`" /wait" -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
  } else {
    $action = New-ScheduledTaskAction -Execute $powershell -Argument "-NonInteractive -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`" -Watch" -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
  }
  $logonTrigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $keepAliveTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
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
    -RestartCount 10 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew
  $desc = 'Keep THALAIVAR AI running whenever signed in (auto-heals after boot, sleep, unlock, or network changes)'
  $registered = $false
  try {
    $startupTrigger = New-ScheduledTaskTrigger -AtStartup
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger ($triggers + @($startupTrigger)) -Settings $settings -Description $desc -Force -ErrorAction Stop | Out-Null
    $registered = $true
  } catch {}
  if (-not $registered) {
    try {
      Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Settings $settings -Description $desc -Force -ErrorAction Stop | Out-Null
    } catch {
      Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($logonTrigger, $keepAliveTrigger) -Settings $settings -Description $desc -Force | Out-Null
    }
  }
  Write-Output "Installed scheduled task: $taskName"
} catch {
  Write-Warning ("Could not register scheduled task '{0}' ({1}); Startup shortcut remains active." -f $taskName, $_.Exception.Message)
}

Write-Output 'THALAIVAR will start at Windows sign-in and automatically keep Ollama, the backend, and the tunnel healthy while your laptop is on.'
