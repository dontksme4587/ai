#requires -Version 5.1
[CmdletBinding()]
param([ValidateRange(1,1048576)][int]$LargeMB=10)
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath $PSScriptRoot).Parent.Parent.FullName
$dirs='node_modules dist build .next .vite coverage .cache __pycache__ .pytest_cache .ruff_cache .mypy_cache .venv venv .tox .nox .turbo .parcel-cache .npm .pnpm-store .git .idea logs'.Split(' ')
$items=New-Object 'System.Collections.Generic.List[object]'
function Add-SyncFinding([string]$kind,[string]$name,[string]$action) {
 $items.Add([pscustomobject]@{Kind=$kind;Path=$name;Action=$action})
}
function Read-SyncTree([string]$path,[bool]$external) {
 try {$entries=Get-ChildItem -LiteralPath $path -Force -ErrorAction Stop}
 catch {Add-SyncFinding '未能扫描' $path '检查权限或占位状态';return}
 foreach($f in $entries){
  $r=if($external){$f.FullName}else{$f.FullName.Substring($root.Length+1)}
  $temp=$r -match '^99_临时文件(\\|$)'
  $hist=$r -match '^90_历史版本\\'
  $n=$f.Name
  if($f.PSIsContainer){
   if(!$external -and ($r -eq '99_临时文件' -or $dirs -contains $n -or $r -match '(^|\\)\.vscode\\(\.cache|cache|ipch)$')){
    $msg=if($temp -and $r -ne '99_临时文件'){'由 99 整体覆盖'}else{'客户端排除此目录'}
    Add-SyncFinding '目录' $r $msg
   }
   if($f.Attributes -band [IO.FileAttributes]::ReparsePoint){Add-SyncFinding '跳过链接' $r '核查链接或云占位，未递归';continue}
   Read-SyncTree $f.FullName $external
   continue
  }
  if($n -match '\.(db|db3|sqlite3?|duckdb|accdb|mdb)(-(wal|shm|journal)|\.wal)?$'){
   $msg=if($external){'项目外，仅本机保存'}else{'禁止同步，单机运行'}
   if($n -match '-(wal|shm|journal)$|\.wal$'){$msg+='，旁文件提示可能有事务，不证明正在写入'}
   Add-SyncFinding '数据库候选' $r $msg
  }
  if($external){continue}
  if($hist -and $n -match '\.(zip|tar|gz|tgz|7z|rar|bz2|xz|zst|whl|jar|nupkg|war|ear)$'){Add-SyncFinding '历史压缩包' $r '人工核对依赖与里程碑，未解压'}
  $lock=$n -match '^~\$|\.swp$|^\.~lock\.|\.lck$|^\.lock$'
  $junk=$n -match '\.(log|tmp|temp|bak|part|pid|py[co]|tsbuildinfo)$|^(\.DS_Store|Thumbs\.db|desktop\.ini)$' -or $r -match '(^|\\)\.vscode\\\.browse\.VC\.db'
  if($junk -or $lock){
   $kind=if($lock){'锁文件'}else{'临时或缓存'}
   $msg=if($temp){'由 99 整体覆盖'}else{'客户端忽略此文件'}
   Add-SyncFinding $kind $r $msg
  }
  if(($temp -or $junk -or $lock -or $r -match '(^|\\)(logs|\.cache|\.vite|__pycache__|\.next|coverage|dist|build)\\') -and $f.Length -ge $LargeMB*1MB){
   Add-SyncFinding '大临时文件' $r ("{0:N1} MiB，核查同步范围" -f ($f.Length/1MB))
  }
  if($n -in @('README.md','start.py') -or $n -match '\.(bat|cmd|ps1)$|(?:start|launch|启动).*\.(py|js|mjs)$'){
   if($f.Attributes -band ([IO.FileAttributes]::Offline -bor [IO.FileAttributes]::ReparsePoint)){Add-SyncFinding '未读文本' $r '云占位或链接';continue}
   try {
    $hits=Select-String -LiteralPath $f.FullName -Encoding UTF8 -Pattern '(?i)(?<![A-Za-z0-9])[a-z]:[\\/]'
    if($hits){Add-SyncFinding '盘符引用' $r ('行 '+($hits.LineNumber -join ',')+'，复用时检查')}
   }catch{Add-SyncFinding '未读文本' $r '检查权限'}
  }
 }
}
Write-Output "只读扫描 $root  大临时文件阈值 $LargeMB MiB。仅列候选，不能证明客户端已排除。"
Read-SyncTree $root $false
if($env:LOCALAPPDATA){
 $local=Join-Path $env:LOCALAPPDATA 'P001\development-02'
 if(Test-Path -LiteralPath $local -PathType Container){Read-SyncTree $local $true}
}
foreach($row in ($items | Sort-Object Kind,Path)){Write-Output ("[{0}] {1} | {2}" -f $row.Kind,$row.Path,$row.Action)}
Write-Output ('命中统计 '+(($items | Group-Object Kind | ForEach-Object {"$($_.Name)=$($_.Count)"}) -join '，'))
Write-Output '数据库按名称识别，不打开库。活动状态须另行确认。包管理锁文件应保留。'

