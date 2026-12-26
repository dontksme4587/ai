$ErrorActionPreference = 'Continue'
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
