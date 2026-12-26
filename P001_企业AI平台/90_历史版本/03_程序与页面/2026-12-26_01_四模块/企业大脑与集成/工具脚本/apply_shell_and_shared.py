# -*- coding: utf-8 -*-
"""生成 v4 壳 index.html、演示控制台 console.html、跨端口 shared.js，并对 nav8.js 做最小端口本地化。"""
from pathlib import Path
import hashlib, json

WORK = Path(r"C:\sjw-agent-studio\企业AI平台-产销演示-v1.0\01-大脑与集成")
BASE = WORK.parent / "00-基线"
CUR = WORK / "运行副本"

orig_shell = (BASE / "index.html").read_text(encoding="utf-8")

# 基于基线壳最小替换：动态 hostname、端口 18861-18865、原路由去掉 policy_v01=1 与 base=18464、保留五菜单与设置、加入原型徽标与演示控制台入口
s = orig_shell
s = s.replace(
    "#policy{margin-left:-1px}#policy:before{content:'·'}",
    "#policy{margin-left:-1px}#policy:before{content:'·'}#demoBadge{font-size:12px;color:#1c57c8;background:#eaf2ff;border:1px solid #d5e5ff;border-radius:999px;padding:3px 9px;white-space:nowrap}#demoConsoleBtn{border:1px solid #d9e3f1;padding:7px 12px;color:#215bd0}#consoleMask{position:fixed;inset:0;background:#0e23454d;z-index:20;display:flex;align-items:center;justify-content:center}#consoleMask[hidden]{display:none}#consoleBox{width:min(960px,94vw);height:min(720px,90vh);background:#fff;border-radius:16px;box-shadow:0 24px 70px #0c20404d;display:flex;flex-direction:column;overflow:hidden}#consoleBar{display:flex;align-items:center;justify-content:space-between;padding:10px 16px;border-bottom:1px solid #dde6f2;font-weight:650}#consoleClose{padding:5px 12px;border:1px solid #d9e3f1}#consoleFrame{flex:1;border:0;width:100%}#shellToast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#173f86;color:#fff;padding:9px 16px;border-radius:10px;font-size:13px;z-index:30;display:none}"
)
s = s.replace(
    '<button id="settings"',
    '<span id="demoBadge" title="产销演示环境">原型</span>\n<button id="demoConsoleBtn" type="button">演示控制台</button>\n<button id="settings"',
)
old_js_start = s.index("<script>")
old_js_end = s.index("</script>", old_js_start) + len("</script>")
new_js = r'''<script>
const menu=['brain','policy','flow','auto','ucc'], baseOrigin=location.protocol+'//'+location.hostname, key='workspace.devNotes',frames=new Map(),params=new URLSearchParams(location.search)
const ports=[18861,18862,18863,18864,18865]
const routes=['/数据接入.html','/策略共建页.html','/app','/index.html','/index.html#/calls']
for(const [name,i] of [['trace_id',1],['op',3]]){const v=params.get(name);if(v&&/^[a-zA-Z0-9_-]+$/.test(v))routes[i]=routes[i]+'?'+name+'='+encodeURIComponent(v)}
const notes=document.querySelector('#notes'),settings=document.querySelector('#settings'),panel=document.querySelector('#panel')
const consoleMask=document.querySelector('#consoleMask'),consoleFrame=document.querySelector('#consoleFrame'),demoConsoleBtn=document.querySelector('#demoConsoleBtn')
let toastTimer=null
function showToast(msg){const t=document.querySelector('#shellToast');t.textContent=msg;t.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.style.display='none',3200)}
function setPanel(open){panel.hidden=!open;settings.setAttribute('aria-expanded',String(open))}
function deliver(f){if(f.contentWindow)f.contentWindow.postMessage({wk:'notes',enabled:notes.checked},new URL(f.src).origin)}
function sync(){notes.checked=localStorage.getItem(key)==='1';settings.dataset.on=notes.checked;frames.forEach(deliver)}
notes.onchange=()=>{localStorage.setItem(key,notes.checked?'1':'0');sync()}
settings.onclick=()=>setPanel(panel.hidden)
demoConsoleBtn.onclick=()=>{setPanel(false);if(!consoleFrame.getAttribute('src'))consoleFrame.src=location.protocol+'//'+location.hostname+':18860/console.html';consoleMask.hidden=false}
document.querySelector('#consoleClose').onclick=()=>{consoleMask.hidden=true}
consoleMask.addEventListener('click',e=>{if(e.target===consoleMask)consoleMask.hidden=true})
addEventListener('storage',sync)
addEventListener('keydown',e=>{if(e.key==='Escape'){setPanel(false);consoleMask.hidden=true}})
addEventListener('blur',()=>setPanel(false))
addEventListener('click',e=>{if(!panel.contains(e.target)&&!settings.contains(e.target))setPanel(false)})
function refreshFrames(msg){frames.forEach(f=>{try{f.contentWindow.location.reload()}catch(_){f.src=f.src}try{f.contentWindow.postMessage(Object.assign({type:'demo-scene-changed'},msg||{}),new URL(f.src).origin)}catch(_){}})}
addEventListener('message',e=>{
 if(e.data&&e.data.type==='demo-scene-changed'){refreshFrames(e.data);showToast(e.data.action==='reset_demo'?'演示数据已重置（策略库历史修订未清除）':'已同步演示场景：'+(e.data.scene_label||e.data.scene||''));return}
 if(e.data&&e.data.type==='demo-frames-refresh'){refreshFrames(e.data);return}
 for(const f of frames.values())if(e.source===f.contentWindow&&e.origin===new URL(f.src).origin){
  if(e.data?.wk==='ready')deliver(f)
  if(e.data?.wk==='policy')location.hash='policy'
  if(e.data?.wk==='close')setPanel(false)
 }
})
function route(){
 const k=menu.includes(location.hash.slice(1))?location.hash.slice(1):'brain',i=menu.indexOf(k)
 for(const a of document.querySelectorAll('nav a'))if(a.hash==='#'+k)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 if(!frames.has(k)){
 const f=document.createElement('iframe');f.title=document.querySelector('nav a[aria-current]').textContent
 f.src=baseOrigin+':'+ports[i]+routes[i];f.allow='clipboard-write; fullscreen';f.onload=()=>deliver(f)
 frames.set(k,f);document.querySelector('main').append(f)}
 frames.forEach((f,n)=>{f.hidden=n!==k})
 document.title=frames.get(k).title+' · 企业 AI 平台'
}
sync();route();addEventListener('hashchange',route)
</script>'''
s = s[:old_js_start] + new_js + s[old_js_end:]
s = s.replace("</body>", '<div id="consoleMask" hidden><div id="consoleBox"><div id="consoleBar"><span>演示控制台</span><button id="consoleClose" type="button">关闭</button></div><iframe id="consoleFrame" title="演示控制台"></iframe></div></div><div id="shellToast" role="status"></div></body>')
assert s.count('href="#brain"') == 1 and s.count('id="settings"') == 1
(CUR / "index.html").write_text(s, encoding="utf-8")

# nav8.js 仅将 127.0.0.1:18600 写死父源改为动态 document.referrer 源（局域网/跨端口可用）
nav_p = CUR / "site" / "brain" / "assets" / "nav8.js"
nav_s = nav_p.read_text(encoding="utf-8")
old_nav = "parent.postMessage({wk:'policy'},'http://127.0.0.1:18600')"
new_nav = "parent.postMessage({wk:'policy'},(function(){try{if(document.referrer)return new URL(document.referrer).origin}catch(e){}return location.protocol+'//'+location.hostname+':18860'})())"
assert old_nav in nav_s
nav_s = nav_s.replace(old_nav, new_nav)
nav_p.write_text(nav_s, encoding="utf-8")

# shared.js：保留原开关/resize/ready 机制，改为跨端口同源匹配 + 通用技术旁白标记
shared_js = r'''(function(){var root=document.documentElement;
function hubOrigin(){try{if(document.referrer){var o=new URL(document.referrer);if(o.port==='18860')return o.origin}}catch(_){}
 return location.protocol+'//'+location.hostname+':18860'}
var HUB=hubOrigin();
function apply(enabled){root.classList.toggle('wk-debug',!!enabled)}
function tell(kind){if(window.parent&&window.parent!==window)try{window.parent.postMessage({wk:kind},HUB)}catch(_){}}
apply(false);tell('ready');
function applyFrames(){document.querySelectorAll('iframe').forEach(function(f){if(!f.dataset.wkObserved){f.dataset.wkObserved='1';var ro=new ResizeObserver(function(){tell('resize')});ro.observe(f);f.addEventListener('load',function(){tell('resize')})}try{if(f.contentWindow)f.contentWindow.postMessage({wk:'notes',enabled:root.classList.contains('wk-debug')},new URL(f.src,location.href).origin)}catch(_){}})}
function technicalText(t){return /同源派生|上游模拟资产|接口路径|实现原理|内部 ID|内部ID|调试信息|CATALOG8|contract_version|dict_version|registry_hash|operator_step_ref|metric_result_ref|caliber_version|mat\.master@|p28-iso34|\/api\/v1\/|\/api\/v2\/|\/api\/v3\//.test(t)}
function isErrorNode(el){return !!(el.closest&&el.closest('[role="alert"],.toast,.error,.err,.fail,#toast'))||/写入失败|发布失败|保存失败|校验未通过|操作失败|连接失败/.test((el.textContent||'').slice(0,30))}
function markDevNotes(){
 try{
  if(location.port==='18862'){var b=document.querySelector('#plv01Banner');if(b)b.setAttribute('data-dev-note','')}
  var cands=Array.from(document.querySelectorAll('p,small,div,span,pre,code,li')).filter(function(el){
   if(el.hasAttribute('data-dev-note')||el.closest('[data-dev-note]')||isErrorNode(el))return false;
   if(el.querySelector('button,input,select,textarea'))return false;
   var t=(el.textContent||'').trim();if(!t||t.length>260)return false;
   return technicalText(t);
  }).sort(function(a,b){return (a.textContent||'').length-(b.textContent||'').length});
  cands.forEach(function(el){if(!el.closest('[data-dev-note]'))el.setAttribute('data-dev-note','')});
  applyFrames();
 }catch(_){}
}
window.addEventListener('message',function(e){if((e.source===window.parent||e.source===window)&&e.data&&e.data.wk==='notes'){if(e.source===window.parent&&e.origin!==HUB&&e.origin!==location.origin)return;apply(e.data.enabled);document.querySelectorAll('iframe').forEach(function(f){try{f.contentWindow.postMessage({wk:'notes',enabled:!!e.data.enabled},new URL(f.src,location.href).origin)}catch(_){}})}});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){markDevNotes()});else markDevNotes();
var timer=null;
try{var mo=new MutationObserver(function(){if(timer)clearTimeout(timer);timer=setTimeout(markDevNotes,350)});mo.observe(document.documentElement,{childList:true,subtree:true})}catch(_){}
})();'''
(CUR / "shared.js").write_text(shared_js, encoding="utf-8")

console_html = r'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>演示控制台 · 企业 AI 平台</title><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/shared.css">
<style>
body{margin:0;background:#f4f7fc;color:#132943;font:14px "Microsoft YaHei UI","Microsoft Yahei UI",system-ui,sans-serif;padding:22px}
.wrap{max-width:860px;margin:0 auto}
h1{font-size:20px;margin:0 0 6px;color:#132943} .sub{color:#5c6f88;margin-bottom:18px;font-size:13px}
.grid{display:grid;grid-template-columns:1fr;gap:14px}
.card{background:#fff;border:1px solid #d9e3f1;border-radius:14px;padding:18px 20px}
.card h2{font-size:15px;margin:0 0 6px;color:#144fbd} .desc{font-size:13px;color:#5c6f88;margin:0 0 12px;line-height:1.6}
.sceneRow{display:flex;gap:12px;flex-wrap:wrap}
.sceneBtn{flex:1;min-width:250px;text-align:left;padding:14px 16px;border:1px solid #cdd9ec;background:#fafcff;border-radius:12px;cursor:pointer;font:inherit;color:#132943}
.sceneBtn.active{border:2px solid #205bdd;background:#eef4ff;padding:13px 15px}
.sceneBtn b{display:block;font-size:15px;margin-bottom:4px}.sceneBtn small{font-size:12px;color:#5c6f88;line-height:1.6}
.btn{display:inline-flex;align-items:center;padding:8px 15px;border:1px solid #cdd9ec;background:#fff;border-radius:9px;cursor:pointer;font:inherit;color:#1d4fc4}
.btn.primary{background:#205bdd;border-color:#205bdd;color:#fff}.btn.danger{border-color:#e8b6b6;color:#b42318;background:#fff8f8}
input[type=datetime-local]{padding:8px 10px;border:1px solid #cdd9ec;border-radius:8px;font:inherit;width:280px}
.kv{display:grid;grid-template-columns:130px 1fr;row-gap:7px;font-size:13px}.kv div:nth-child(odd){color:#5c6f88}
#msg{margin-top:12px;font-size:13px;line-height:1.6;min-height:20px}
.okText{color:#157347}.errText{color:#b42318}
pre{white-space:pre-wrap;word-break:break-all;background:#f6f8fc;border:1px solid #e3eaf5;border-radius:8px;padding:10px;font-size:12px;line-height:1.55;max-height:240px;overflow:auto}
code{font-family:Consolas,monospace;font-size:12px}
</style></head><body>
<div class="wrap">
<h1>演示控制台 <span style="font-size:12px;color:#1c57c8;background:#eaf2ff;border-radius:999px;padding:3px 9px;vertical-align:middle">原型</span></h1>
<div class="sub">统一管理演示场景、模拟时钟与演示数据重置。场景切换只在本控制台操作；策略库（PG）历史修订不因重置而清除。</div>
<div class="grid">
 <section class="card"><h2>场景切换</h2><p class="desc">切换后各业务页自动同步当前场景口径与联动单号，两个场景的预测、计划与订单数据互不串用。</p>
  <div class="sceneRow">
   <button type="button" class="sceneBtn" id="btnPromo"><b>双十一备料（ZERO 18）</b><small>物料 10000003 · 工厂 1200 · 默认口径：W40–W43 启动、W42–W45 入库、W45 末备齐 200 台</small></button>
   <button type="button" class="sceneBtn" id="btnTrial"><b>新品试产（ZERO Air 15）</b><small>物料 10000005 · 工厂 1100 · 按试产确认订单排产，不命中 W46 促销增量</small></button>
  </div>
 </section>
 <section class="card"><h2>演示时间设置</h2><p class="desc">设置模拟当前时间（影响启动周是否已错过等时间敏感计算）。默认演示时点为 2026-09-28 10:00（W40 周一）。</p>
  <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
   <input type="datetime-local" id="clockInput" value="2026-09-28T10:00">
   <button type="button" class="btn primary" id="applyClockBtn">应用演示时间</button>
   <button type="button" class="btn" id="resetClockBtn">恢复默认演示时间</button>
  </div>
 </section>
 <section class="card"><h2>重置演示数据</h2><p class="desc">重置模拟状态、策略共建草稿、链路运行与调用记录回初始状态，<b>不会清除 PostgreSQL 策略库中的任何历史修订或当前启用版本</b>。</p>
  <button type="button" class="btn danger" id="resetDemoBtn">重置演示数据（不清策略库）</button>
 </section>
 <section class="card"><h2>当前演示状态与策略库只读状态</h2><p class="desc">以下为后端实时状态与 PG 独立只读回查结果（只读查看不会写入策略库）。</p>
  <div class="kv" id="stateBox"><div>加载中</div><div>请稍候…</div></div>
  <div style="margin-top:10px;display:flex;gap:10px">
   <button type="button" class="btn" id="refreshBtn">刷新状态</button>
   <button type="button" class="btn" id="pgQueryBtn">回查当前有效策略正文</button>
  </div>
  <pre id="pgPreview" style="margin-top:10px" hidden></pre>
 </section>
</div>
<div id="msg" role="status"></div>
</div>
<script src="/shared.js"></script>
<script>
const $=s=>document.querySelector(s);
function showMsg(t,ok){const m=$('#msg');m.textContent=t;m.className=ok===false?'errText':(ok?'okText':'')}
function notifyParent(d){try{window.parent.postMessage(Object.assign({type:'demo-scene-changed'},d||{}),location.origin)}catch(_){}}
async function api(path,body){const opt=body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{method:'GET'};const r=await fetch(path,opt);const j=await r.json();if(!r.ok||j.ok===false)throw new Error((j.error&&j.error.message)||j.message||('HTTP '+r.status));return j}
function localInput(v){try{const d=new Date(v);const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes())}catch(_){return '2026-09-28T10:00'}}
async function refresh(){
 try{
  const b=await api('/demo/v1/bootstrap');
  $('#btnPromo').classList.toggle('active',b.scene==='promo');
  $('#btnTrial').classList.toggle('active',b.scene==='trial');
  if(document.activeElement!==$('#clockInput'))$('#clockInput').value=localInput(b.clock);
  let pgLine='未查询';
  try{const pg=await api('/demo/v1/pg-status');pgLine=pg.reachable?('PG 已连接 · 当前启用(active=1)记录 '+pg.active_count+' 条 · 演示库 '+pg.database):('PG 连接异常：'+pg.error)}catch(e){pgLine='PG 状态读取失败：'+e.message}
  $('#stateBox').innerHTML='<div>当前场景</div><div>'+b.scene_label+'</div><div>模拟时间</div><div>'+b.clock+'（'+b.clock_week+'）</div><div>当前链路单号</div><div><code>trace_id='+b.linkage.trace_id+'</code><br><code>operation_id='+b.linkage.operation_id+' · job_id='+b.linkage.job_id+'</code><br><code>flow_run_id='+b.linkage.flow_run_id+' · call_id='+b.linkage.call_id+'</code></div><div>业务口径</div><div>'+b.linkage.weeks_summary+'</div><div>策略库（PG）</div><div>'+pgLine+'</div>';
 }catch(e){showMsg('状态刷新失败：'+e.message,false)}
}
async function setScene(scene){
 try{const r=await api('/demo/v1/state',{action:'set_scene',scene});await refresh();notifyParent({scene:scene,action:'set_scene',scene_label:r.bootstrap.scene_label});showMsg('已切换到「'+r.bootstrap.scene_label+'」，正在同步刷新各业务页面。',true)}catch(e){showMsg('场景切换失败：'+e.message,false)}
}
$('#btnPromo').onclick=()=>setScene('promo');
$('#btnTrial').onclick=()=>setScene('trial');
$('#applyClockBtn').onclick=async()=>{
 try{const v=$('#clockInput').value;if(!v)throw new Error('请选择演示时间');const r=await api('/demo/v1/state',{action:'set_clock',clock:v});await refresh();notifyParent({action:'set_clock',scene:r.bootstrap.scene});showMsg('演示时间已更新为 '+r.bootstrap.clock+'（'+r.bootstrap.clock_week+'）。',true)}catch(e){showMsg('时间设置失败：'+e.message,false)
}};
$('#resetClockBtn').onclick=async()=>{
 try{await api('/demo/v1/state',{action:'set_clock',clock:'2026-09-28T10:00:00+08:00'});await refresh();notifyParent({action:'set_clock',scene:'promo'});showMsg('已恢复默认演示时间 2026-09-28 10:00。',true)}catch(e){showMsg('恢复失败：'+e.message,false)}
};
$('#resetDemoBtn').onclick=async()=>{
 if(!confirm('确认重置演示数据？策略库（PG）历史修订与已启用版本不会被清除。'))return;
 try{const r=await api('/demo/v1/state',{action:'reset_demo'});await refresh();notifyParent({action:'reset_demo',scene:'promo'});showMsg('演示数据已重置；PG 策略库未清除（仍保留原有与后续发布的历史修订）。',true)}catch(e){showMsg('重置失败：'+e.message,false)}
};
$('#refreshBtn').onclick=refresh;
$('#pgQueryBtn').onclick=async()=>{
 try{const j=await api('/demo/v1/strategy/pg-lookup');const box=$('#pgPreview');box.hidden=false;
  if(!j.ok){box.textContent='查询失败：'+j.error;box.className='errText';return}
  box.textContent=(j.rows&&j.rows.length?j.rows.map(r=>'【命中】'+r.strategy_id+' 修订 v'+r.revision_no+' · 角色 '+r.role+' · 场景 '+r.scene+' · 启用时间/更新时间 '+r.updated_at+'\n'+r.strategy+'\n').join('\n'):'未查询到 active=1 的有效策略记录（请先在策略共建页点击发布/定版启用）。');
 }catch(e){showMsg('PG 回查失败：'+e.message,false)}
};
refresh();
</script></body></html>'''
(CUR / "console.html").write_text(console_html, encoding="utf-8")

print("wrote shell, console.html, shared.js, nav8.js")
for rel in ["index.html", "console.html", "shared.js", "site/brain/assets/nav8.js"]:
    b = CUR / rel
    print(rel, hashlib.sha256(b.read_bytes()).hexdigest()[:16], b.stat().st_size)
