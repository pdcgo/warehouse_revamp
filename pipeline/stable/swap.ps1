<#
  The swap step of pipeline/stable.yaml (a-stable-build-is-app-development-exe-in-bin):

    1. refuse when the port is held by anything but the stable exe - before touching the running one;
    2. stop the running stable exe - ONLY that one: the process whose image is <Dir>\app_development.exe, by the PID in
       app.pid and then by that path. The dev server (:8080), the e2e, audit and Storybook servers run other images,
       so they are never touched;
    3. move the current exe (and its COMMIT) into prev\ - one previous build is kept - and put the new one in place;
    4. write start.cmd, then start it DETACHED, so it outlives the pipeline run: a step's processes
       live in the pipeline's job object, which stops every one of them when the step ends (san_ops_pipeline: nothing
       outlives its step), so the launcher is created by WMI (Win32_Process.Create) - outside that job - with its
       window hidden. Its output goes to app.log. start.cmd SETS NOTHING: the exe reads its settings from the
       config.yaml beside it (written by the step before this script, pipeline/stable/write_config.sh), never from the
       environment, so the launcher has no variable to leak into a window that runs it by hand (it was the stable.env
       lines it used to `set` that sent a later `san dev run` in the same window to :8095 and warehouse_stable). A
       stable.env left by an older run is removed;
    5. wait until it listens on the port, and keep its PID in app.pid for the next run.

  Usage (from the step): powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/stable/swap.ps1 -Dir <build\staging\bin> -Port 8095 -Commit <sha>
#>
param(
    [Parameter(Mandatory = $true)] [string] $Dir,
    [Parameter(Mandatory = $true)] [int] $Port,
    [Parameter(Mandatory = $true)] [string] $Commit
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$exe = Join-Path $Dir 'app_development.exe'
$new = Join-Path $Dir 'app_development.new.exe'
$commitFile = Join-Path $Dir 'COMMIT'
$prevDir = Join-Path $Dir 'prev'
$pidFile = Join-Path $Dir 'app.pid'
$configFile = Join-Path $Dir 'config.yaml'
$staleEnvFile = Join-Path $Dir 'stable.env'
$launcher = Join-Path $Dir 'start.cmd'
$log = Join-Path $Dir 'app.log'

# Every process running the stable exe's image - matched by its full path.
function Get-StableProcess {
    @(Get-CimInstance Win32_Process -Filter "Name = 'app_development.exe'" |
            Where-Object { $_.ExecutablePath -and ($_.ExecutablePath -ieq $exe) })
}

# The process listening on the port, or $null.
function Get-Listener {
    $l = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $l) {
        return $null
    }

    Get-CimInstance Win32_Process -Filter "ProcessId = $($l.OwningProcess)"
}

function Show-LogTail {
    if (Test-Path -LiteralPath $log) {
        Write-Output "--- the end of $log"
        Get-Content -LiteralPath $log -Tail 20
    }
}

if (-not (Test-Path -LiteralPath $new)) {
    throw "no $new - the build job makes it"
}

if (-not (Test-Path -LiteralPath $configFile)) {
    throw "no $configFile - the swap step writes it first (pipeline/stable/write_config.sh)"
}

# 1. The port: free, or the stable exe's own.
$holder = Get-Listener
if ($holder -and -not ($holder.ExecutablePath -ieq $exe)) {
    throw "port $Port is held by $($holder.Name) (pid $($holder.ProcessId), $($holder.ExecutablePath)) - not the stable exe. Free it, or run with STABLE_PORT=<another port>."
}

# 2. Stop the running stable exe.
if (Test-Path -LiteralPath $pidFile) {
    $id = 0
    [void][int]::TryParse((Get-Content -LiteralPath $pidFile -TotalCount 1), [ref] $id)
    $p = if ($id -gt 0) { Get-CimInstance Win32_Process -Filter "ProcessId = $id" } else { $null }
    if ($p -and ($p.ExecutablePath -ieq $exe)) {
        Stop-Process -Id $id -Force
        Write-Output "stopped the stable exe, pid $id (app.pid)"
    }

    Remove-Item -LiteralPath $pidFile -Force
}

foreach ($p in Get-StableProcess) {
    Stop-Process -Id $p.ProcessId -Force
    Write-Output "stopped the stable exe, pid $($p.ProcessId)"
}

$deadline = (Get-Date).AddSeconds(20)
while (@(Get-StableProcess).Count -gt 0 -or (Get-Listener)) {
    if ((Get-Date) -gt $deadline) {
        throw "the stable exe did not stop within 20 s"
    }

    Start-Sleep -Milliseconds 250
}

# 3. The current build into prev\, the new one in its place.
New-Item -ItemType Directory -Force -Path $prevDir | Out-Null
if (Test-Path -LiteralPath $exe) {
    Move-Item -LiteralPath $exe -Destination (Join-Path $prevDir 'app_development.exe') -Force
    if (Test-Path -LiteralPath $commitFile) {
        Move-Item -LiteralPath $commitFile -Destination (Join-Path $prevDir 'COMMIT') -Force
    }

    Write-Output "kept the previous exe in $prevDir"
}

Move-Item -LiteralPath $new -Destination $exe -Force
Set-Content -LiteralPath $commitFile -Value $Commit -Encoding ASCII

# 4. The launcher (plain ASCII: cmd reads it in the console's code page), then the detached start. It sets nothing -
#    the exe reads config.yaml beside it - and `setlocal` keeps even its `cd` inside it: a window that runs it by hand
#    keeps its own variables and folder.
$lines = @(
    '@echo off',
    'rem Written by pipeline/stable.yaml (its swap step). The exe reads its settings from config.yaml beside it - never',
    'rem from this window''s environment - and this file sets nothing, so running it changes no variable of the window.',
    'rem The pipeline starts it; to start the same build again by hand, stop the running one first (only one may hold',
    'rem the port).',
    'setlocal',
    'cd /d "%~dp0"'
)
$lines += "echo ---- %DATE% %TIME% start commit $Commit>> `"%~dp0app.log`""
$lines += "`"%~dp0app_development.exe`" >> `"%~dp0app.log`" 2>&1"
Set-Content -LiteralPath $launcher -Value $lines -Encoding ASCII

# A stable.env from a run before config.yaml: nothing reads it any more.
if (Test-Path -LiteralPath $staleEnvFile) {
    Remove-Item -LiteralPath $staleEnvFile -Force
    Write-Output "removed $staleEnvFile - the exe reads config.yaml now"
}

$startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
$created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine               = "cmd.exe /d /c `"`"$launcher`"`""
    CurrentDirectory          = $Dir
    ProcessStartupInformation = $startup
}
if ($created.ReturnValue -ne 0) {
    throw "Win32_Process.Create refused the launcher (return value $($created.ReturnValue))"
}

# 5. Up when it listens; its PID for the next run.
$deadline = (Get-Date).AddSeconds(90)
while ($true) {
    $holder = Get-Listener
    if ($holder -and ($holder.ExecutablePath -ieq $exe)) {
        Set-Content -LiteralPath $pidFile -Value $holder.ProcessId -Encoding ASCII
        Write-Output "started $exe - pid $($holder.ProcessId), listening on :$Port, detached (launcher pid $($created.ProcessId)); output in $log"
        break
    }

    $launcherAlive = Get-CimInstance Win32_Process -Filter "ProcessId = $($created.ProcessId)"
    if (-not $launcherAlive -and @(Get-StableProcess).Count -eq 0) {
        Show-LogTail
        throw "the stable exe exited before it listened on :$Port"
    }

    if ((Get-Date) -gt $deadline) {
        Show-LogTail
        throw "the stable exe did not listen on :$Port within 90 s"
    }

    Start-Sleep -Milliseconds 500
}
