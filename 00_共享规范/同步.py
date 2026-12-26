"""Git handoff for the current workspace. No forced updates or automatic merges."""
import os, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
os.chdir(root)
env = os.environ.copy()
for key in ("GIT_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_COMMON_DIR"):
    env.pop(key,None)
url = "git@gitee.com:dontksme/ai-project-workspace.git"
if not (root/".git").exists():
    sys.exit("未找到 Git 仓库。请用 git clone 获取工作区。")
def git(*args):
    p = subprocess.run(["git","-c","core.quotePath=false",*args],env=env,stdout=subprocess.PIPE)
    if p.returncode:
        sys.exit("操作未完成，请检查上方错误。")
    return p.stdout.decode("utf8").strip()

def require(ok,message):
    if not ok:
        sys.exit(message)

mode = sys.argv[1]
require(mode in ("status","start","finish"),"操作无效")
require(git("branch","--show-current")=="main","请先核对所在分支")
require(all(git("remote","get-url",*args,"origin")==url for args in [[],["--push"]]),"远端地址不匹配")
git("fetch","origin","main")
ahead,behind = map(int,git("rev-list","--left-right","--count","HEAD...origin/main").split())
changes = git("status","--porcelain","-uall")
print(f"本机领先 {ahead} 个提交，落后 {behind} 个提交。")
print(changes or "工作目录干净")
if mode=="start":
    require(not changes and not ahead,"本机有未交接的工作，请先核对，未拉取。")
    if behind:
        print(git("merge","--ff-only","origin/main"))
elif mode=="finish":
    require(not behind,"远端有新修改，请先核对，未推送。")
    require(not git("diff","--name-only","--diff-filter=U"),"存在未解决冲突，已停止")
    paths=git("ls-files","--others","--exclude-standard","-z").split(chr(0))
    require(not any(path and path.split("/")[0].startswith("P") and path.split("/")[0]!="P001_企业AI平台" for path in paths),"发现新项目，请先单独确认纳入范围")
    if changes or ahead:
        print(git("log","--oneline","origin/main..HEAD"))
        require(input("请核对清单，确认没有敏感文件、误删或未保存的工作。输入 YES 继续提交推送：").strip()=="YES","已取消")
        require(git("status","--porcelain","-uall")==changes,"文件清单已变化，请重新核对")
        if changes:
            git("add","-A","--",".")
            print(git("commit","-m","工作区交接 "+os.environ.get("COMPUTERNAME","PC")))
        git("push","origin","main")
        git("fetch","origin","main")
require(not git("status","--porcelain") and git("rev-parse","HEAD")==git("rev-parse","origin/main"),"尚未同步一致，请先核对。")
print("本机与 Gitee 一致",git("rev-parse","--short","HEAD"))
