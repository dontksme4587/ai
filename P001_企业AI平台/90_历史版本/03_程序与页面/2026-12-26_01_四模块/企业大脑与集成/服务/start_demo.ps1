# 启动独立演示服务（隐藏窗口，默认 18860，自动选 18860–18866 空闲端口）
param([int]$Port = 0)
$ErrorActionPreference = 'Stop'
$svc = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $svc
$venv = 'C:\sjw-agent-studio\企业AI大脑-并行实施\研发库27-20261215-v1\A\.venv\Scripts\python.exe'
$logdir = Join-Path $root '日志'
New-Item -ItemType Directory -Force -Path $logdir | Out-Null
$existing = Get-NetTCPConnection -LocalPort 18860 -State Listen -ErrorAction SilentlyContinue
if ($existing) { Write-Output "already listening on 18860 pid=$($existing.OwningProcess)"; exit 0 }
$args = @("`"$svc\app.py`"")
if ($Port -gt 0) { $args += @('--port', "$Port") }
Start-Process -FilePath $venv -ArgumentList $args -WindowStyle Hidden -WorkingDirectory $svc `
  -RedirectStandardOutput (Join-Path $logdir 'demo_service.stdout.log') -RedirectStandardError (Join-Path $logdir 'demo_service.stderr.log') | Out-Null
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  $c = Get-NetTCPConnection -LocalPort 18860 -State Listen -ErrorAction SilentlyContinue
  if ($c) { $c.OwningProcess | Set-Content (Join-Path $svc 'demo_service.pid'); Write-Output "listening 18860 pid=$($c.OwningProcess)"; exit 0 }
}
Write-Output 'start failed; see stderr log'
Get-Content (Join-Path $logdir 'demo_service.stderr.log') -Tail 20 -ErrorAction SilentlyContinue
exit 1