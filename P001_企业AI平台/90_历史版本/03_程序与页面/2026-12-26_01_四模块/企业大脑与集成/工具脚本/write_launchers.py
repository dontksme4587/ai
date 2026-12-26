# -*- coding: utf-8 -*-
"""生成双击启动/停止 BAT 与 PS1：BAT 正文 100% 纯 ASCII（CRLF），避免任何控制台代码页问题。"""
from pathlib import Path

ROOT = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")

start_ps1 = r'''$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = if ((Split-Path -Leaf $Here) -eq '服务') { Split-Path -Parent $Here } else { $Here }
$ServiceDir = Join-Path $Root '服务'
$LogDir = Join-Path $ServiceDir 'logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$ManifestPath = Join-Path $ServiceDir 'demo_pids.json'
$Url = 'http://127.0.0.1:18860/'
$HealthUrl = 'http://127.0.0.1:18860/demo/v1/health'

function Show-Fatal([string]$msg) {
    Write-Host ""
    Write-Host "启动失败：$msg" -ForegroundColor Red
    try {
        # 8 秒自动关闭的非阻塞提示窗，避免无人值守或脚本调用时永久等待点击
        $ws = New-Object -ComObject WScript.Shell
        [void]$ws.Popup("产销演示启动失败：$msg。详细日志见 服务\logs\ 目录（本提示 8 秒后自动关闭）。", 8, "启动演示失败", 48)
    } catch {}
    exit 1
}

function Get-CmdLine([int]$procId) {
    try { return (Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction Stop).CommandLine } catch { return '' }
}

function Stop-OwnedPid([int]$procId) {
    if ($procId -eq $PID) { return }
    $cmd = Get-CmdLine $procId
    if ($cmd -and $cmd.Contains('01-大脑与集成')) {
        Write-Host "停止占用演示端口的旧演示进程 PID=$procId"
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    }
}

# 1) 已启动且健康：直接打开浏览器，不重复拉起（启动幂等）
try {
    $h = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 3
    if ($h -and $h.ok -eq $true) {
        Write-Host "演示服务已在运行且健康就绪，直接打开浏览器：$Url" -ForegroundColor Green
        Start-Process $Url
        exit 0
    }
} catch {}

# 2) 检查端口占用：仅清理命令行属于 01-大脑与集成 的本任务旧进程；绝不动外部进程
$watchPorts = @(18860, 18861, 18862, 18863, 18864, 18865, 18869)
$allListen = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue)
foreach ($pt in $watchPorts) {
    $conns = @($allListen | Where-Object { $_.LocalPort -eq $pt })
    foreach ($c in $conns) {
        $owner = [int]$c.OwningProcess
        $cmd = Get-CmdLine $owner
        if ($cmd -and $cmd.Contains('01-大脑与集成')) {
            Stop-OwnedPid $owner
        } else {
            Show-Fatal "端口 $pt 被非本演示目录进程占用 (PID=$owner)，为保护其他服务不强制停止。请手动处理后再双击启动。"
        }
    }
}
if (Test-Path $ManifestPath) {
    try {
        $old = Get-Content $ManifestPath -Raw | ConvertFrom-Json
        foreach ($pr in $old.processes) { Stop-OwnedPid ([int]$pr.pid) }
    } catch {}
}
Start-Sleep -Milliseconds 1200

# 3) 隐藏窗口后台启动全部演示进程（主服务内部拉起 18860-18865 六个端口与 127.0.0.1:18869 隔离建模后端）
$py = 'C:\sjw-agent-studio\企业AI大脑-并行实施\研发库27-20261215-v1\A\.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { Show-Fatal "找不到 Python 解释器：$py" }
$scriptPath = Join-Path $ServiceDir 'demo_server.py'
$outLog = Join-Path $LogDir 'master_stdout.log'
$errLog = Join-Path $LogDir 'master_stderr.log'
try {
    $p = Start-Process -FilePath $py -ArgumentList @('-X', 'utf8', $scriptPath) `
        -WorkingDirectory $ServiceDir -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $outLog -RedirectStandardError $errLog
} catch {
    Show-Fatal "后台启动命令失败：$($_.Exception.Message)"
}
Write-Host "已拉起演示主进程 PID=$($p.Id)，正在等待页面、子模块与隔离建模种子全部就绪…" -ForegroundColor Cyan

# 4) 轮询健康与依赖就绪（最多 240 秒）
$deadline = (Get-Date).AddSeconds(240)
$ready = $false
$lastErr = ''
while ((Get-Date) -lt $deadline) {
    if ($p.HasExited) {
        $errTail = ''
        if (Test-Path $errLog) { $errTail = (Get-Content $errLog -Tail 25 -ErrorAction SilentlyContinue) -join "`n" }
        Show-Fatal "演示主进程提前退出 (ExitCode=$($p.ExitCode))。`n$errTail"
    }
    try {
        $h = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 4
        if ($h -and $h.ok -eq $true) {
            $allSub = $true
            foreach ($sp in 18861..18865) {
                try { $r = Invoke-WebRequest -Uri "http://127.0.0.1:$sp/__demo_health" -TimeoutSec 3 -UseBasicParsing; if ($r.StatusCode -ne 200) { $allSub = $false } }
                catch { $allSub = $false }
            }
            if ($allSub) { $ready = $true; break }
        }
    } catch { $lastErr = $_.Exception.Message }
    Start-Sleep -Seconds 2
}

if (-not $ready) {
    $srvLog = Join-Path $LogDir 'demo_server.log'
    $tail = if (Test-Path $srvLog) { (Get-Content $srvLog -Tail 25) -join "`n" } else { $lastErr }
    Show-Fatal "等待演示服务与建模后端就绪超时。`n$tail"
}

# 5) 写启动结果回执并打开默认浏览器（master_pid 取 18860 实际监听进程 PID，与 PID 清单一致）
$realMaster = $p.Id
$l18860 = @(Get-NetTCPConnection -State Listen -LocalPort 18860 -ErrorAction SilentlyContinue)
if ($l18860.Count -gt 0) { $realMaster = [int]$l18860[0].OwningProcess }
$ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' } | Select-Object -ExpandProperty IPAddress)
$lanIp = @('192.168.124.5') + @($ips | Where-Object { $_ -like '192.168.*' }) | Select-Object -First 1
if (-not $lanIp) { $lanIp = $ips | Select-Object -First 1 }
$lanUrl = if ($lanIp) { "http://${lanIp}:18860/" } else { 'http://192.168.124.5:18860/' }
$receipt = @{
    ok = $true; master_pid = $realMaster; launcher_pid = $p.Id; opened_at = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    local_url = $Url; lan_url = $lanUrl
} | ConvertTo-Json -Depth 4
Set-Content -LiteralPath (Join-Path $ServiceDir 'last_start_receipt.json') -Value $receipt -Encoding UTF8
Write-Host "演示服务已全部就绪！本机入口：$Url  局域网入口：$lanUrl" -ForegroundColor Green
Start-Process $Url
exit 0
'''

stop_ps1 = r'''$ErrorActionPreference = 'Continue'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = if ((Split-Path -Leaf $Here) -eq '服务') { Split-Path -Parent $Here } else { $Here }
$ServiceDir = Join-Path $Root '服务'
$ManifestPath = Join-Path $ServiceDir 'demo_pids.json'

function Get-CmdLine([int]$procId) {
    try { return (Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction Stop).CommandLine } catch { return '' }
}

# 候选 PID 只来自：PID 清单 + 端口监听者 + 命令行属于本演示专属标识的 python 进程（之后仍逐个做命令行硬校验）
$candidate = New-Object 'System.Collections.Generic.HashSet[int]'
if (Test-Path $ManifestPath) {
    try {
        $m = Get-Content $ManifestPath -Raw | ConvertFrom-Json
        foreach ($pr in $m.processes) { [void]$candidate.Add([int]$pr.pid) }
    } catch {}
}
$watchPorts = @(18860, 18861, 18862, 18863, 18864, 18865, 18869)
$allListen = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue)
foreach ($pt in $watchPorts) {
    foreach ($c in @($allListen | Where-Object { $_.LocalPort -eq $pt })) {
        [void]$candidate.Add([int]$c.OwningProcess)
    }
}
$allPy = @(Get-CimInstance Win32_Process -Filter "Name like 'python%'" -ErrorAction SilentlyContinue)
foreach ($pr in $allPy) {
    $cmd = $pr.CommandLine
    if ($cmd -and $cmd.Contains('01-大脑与集成') -and (($cmd -like '*demo_server.py*') -or ($cmd -like '*brain_clean_v1*') -or ($cmd -like '*01-大脑与集成\服务\app.py*'))) {
        [void]$candidate.Add([int]$pr.ProcessId)
    }
}

$stopped = @()
$skipped = @()
$procsInfo = @()
foreach ($pidNum in @($candidate)) {
    $cmd = Get-CmdLine ([int]$pidNum)
    if (-not $cmd) { continue }
    $procsInfo += [pscustomobject]@{ Pid = [int]$pidNum; Cmd = $cmd; IsMaster = ($cmd -like '*demo_server.py*') }
}
$procsInfo = @($procsInfo | Sort-Object IsMaster -Descending)

foreach ($info in $procsInfo) {
    $cmd = Get-CmdLine $info.Pid
    if (-not $cmd) { continue }
    $belongsToRoot = $cmd.Contains('01-大脑与集成')
    $isDemoProc = $cmd -and (($cmd -like '*demo_server.py*') -or ($cmd -like '*brain_clean_v1*') -or ($cmd -like '*01-大脑与集成\服务\app.py*'))
    if ($belongsToRoot -and $isDemoProc) {
        if ($cmd -match '1860[0-5]|18632|55434' -and $cmd -notmatch '1886') {
            $skipped += "PID=$($info.Pid) 命令行含保留端口标识，跳过"
            continue
        }
        Stop-Process -Id $info.Pid -Force -ErrorAction SilentlyContinue
        $stopped += "PID=$($info.Pid)"
    } else {
        $skipped += "PID=$($info.Pid) 命令行不属于本演示目录，未停止"
    }
}

Start-Sleep -Seconds 2
$still = @()
$allListen2 = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue)
foreach ($pt in $watchPorts) {
    if ($allListen2 | Where-Object { $_.LocalPort -eq $pt }) { $still += $pt }
}
$report = @{
    stopped_at = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    stopped = $stopped; skipped = $skipped; ports_still_listening = $still
} | ConvertTo-Json -Depth 5
Set-Content -LiteralPath (Join-Path $ServiceDir 'last_stop_report.json') -Value $report -Encoding UTF8

Write-Host "停止完成：$($stopped -join ', ')" -ForegroundColor Green
if ($skipped.Count) { Write-Host "跳过非本演示进程：$($skipped -join '; ')" -ForegroundColor Yellow }
if ($still.Count) { Write-Host "注意：以下端口仍在监听：$($still -join ', ')" -ForegroundColor Yellow }
else { Write-Host "18860-18865 与内部建模端口均已释放。18600-18605、18632、PG 55434 未受影响。" -ForegroundColor Cyan }
exit 0
'''

PS_EXE = r'%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe'
bat_start = f'''@echo off\r
setlocal\r
set "SCRIPT=%~dp0launch_start.ps1"\r
"{PS_EXE}" -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%"\r
set "RC=%ERRORLEVEL%"\r
if not "%RC%"=="0" (\r
  echo Start script failed with exit code %RC%. Window stays open for details.\r
  pause\r
)\r
exit /b %RC%\r
'''
bat_stop = f'''@echo off\r
setlocal\r
set "SCRIPT=%~dp0launch_stop.ps1"\r
"{PS_EXE}" -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%"\r
exit /b %ERRORLEVEL%\r
'''

assert bat_start.isascii() and bat_stop.isascii()

ps_bytes_start = b"\xef\xbb\xbf" + start_ps1.encode("utf-8")
ps_bytes_stop = b"\xef\xbb\xbf" + stop_ps1.encode("utf-8")
(ROOT / "启动演示.ps1").write_bytes(ps_bytes_start)
(ROOT / "停止演示.ps1").write_bytes(ps_bytes_stop)
(ROOT / "launch_start.ps1").write_bytes(ps_bytes_start)
(ROOT / "launch_stop.ps1").write_bytes(ps_bytes_stop)
(ROOT / "启动演示.bat").write_bytes(bat_start.encode("ascii"))
(ROOT / "停止演示.bat").write_bytes(bat_stop.encode("ascii"))
print("ASCII-safe launchers written OK")
