$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $repoRoot 'venv\Scripts\python.exe'
$pythonw = Join-Path $repoRoot 'venv\Scripts\pythonw.exe'
$taskName = 'MapIt-SubmissionWatcher'
$user = "$env:USERDOMAIN\$env:USERNAME"

if (-not (Test-Path $python) -or -not (Test-Path $pythonw)) {
    throw 'The repository venv must contain Scripts\python.exe and pythonw.exe.'
}
if (-not (Test-Path (Join-Path $repoRoot '.env'))) {
    throw '.env is required to configure the Worker URL and ingest secret.'
}
$envContent = Get-Content (Join-Path $repoRoot '.env')
if (-not ($envContent -match '^\s*MAPIT_WORKER_URL\s*=\s*.+') -or
    -not ($envContent -match '^\s*MAPIT_INGEST_SECRET\s*=\s*.+')) {
    throw '.env must define MAPIT_WORKER_URL and MAPIT_INGEST_SECRET.'
}
Push-Location $repoRoot
try {
    & $python -c "from dotenv import load_dotenv; load_dotenv(); import os; assert os.getenv('MAPIT_WORKER_URL') and os.getenv('MAPIT_INGEST_SECRET'); import scripts.submission_watcher"
    if ($LASTEXITCODE -ne 0) {
        throw 'The selected venv cannot import the watcher or required project dependencies.'
    }
}
finally {
    Pop-Location
}

$action = New-ScheduledTaskAction `
    -Execute $pythonw `
    -Argument '-m scripts.submission_watcher' `
    -WorkingDirectory $repoRoot
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Principal $principal `
    -Settings $settings `
    -Description 'Map-It user submission queue watcher' `
    -Force | Out-Null

Start-ScheduledTask -TaskName $taskName
Write-Output "Installed and started $taskName"
