/* ============================================================
   流程设计与共建 · B-第二批前端逻辑
   - 视觉基准：原型图/浅色版/编排.html（浅色商务风，左库 / 中画布 / 右属性）
   - 后端：复用既有 orchestration_server；新增只读 /api/flows/{id}/published/{v}、
           /calls、/callers、/impact、/upgrade-preview、layout?scope=
   - 版本视图：按稳定流程 ID 聚合，一张卡同时显示当前发布版本与有效修改草稿
   - 不写死业务名称、下拉、运行结果或成功状态；全部来自接口返回
   ============================================================ */
'use strict';

const S = {
  base: '',
  online: false,
  model: null,            // {available, modelConnected, isMock, notice}
  capabilities: [],
  catalogError: '',       // 能力目录不可用（区别于目录为空）
  catalogStatus: null,
  flows: [],              // 聚合卡片（每个 flowId 只出现一次）
  filter: { q: '', status: '', source: '', scrollTop: 0 },
  expanded: {},           // flowId -> 调用树是否展开
  treeOpen: {},           // "flowId|nodeId" -> 子层是否展开
  callerOpen: {},         // flowId -> 被引用列表是否展开
  trees: {},              // flowId -> 调用树缓存
  callers: {},            // flowId -> 引用方缓存
  upgradeSel: {},         // flowId -> { nodeId: true }
  flow: null,             // 当前查看/编辑的流程定义
  layout: {},
  layoutSnapshot: true,   // 该范围是否有布局快照（无则自动排布，不声称还原历史坐标）
  scope: '',              // 当前范围：'draft' 或 'v<N>'
  readonly: false,        // 只读（查看已发布版本）
  dirty: false,
  selectedNode: null,
  selectedEdge: null,
  connectFrom: null,
  scale: 1,
  nodeSeq: 1,
  history: [], future: [],
  validation: null,
  view: 'catalog',
  ai: null,
  aiDraft: null,
  runs: [],
  nav: [],                // 面包屑栈
  sessions: {},           // "flowId@scope" -> 会话（未保存修改 / 选中 / 撤销栈）
  sessKey: '',
  targetDefs: {},         // "flowId@vN" -> 目标版本定义缓存
};

/* ---------- 基础工具 ---------- */
const $ = (id) => document.getElementById(id);
function esc(s){
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function toast(msg, type){
  const el = $('toast');
  $('toastText').textContent = msg;
  el.className = 'toast show' + (type ? ' ' + type : '');
  clearTimeout(window.__t);
  window.__t = setTimeout(()=>{ el.className = 'toast' + (type ? ' ' + type : ''); }, 2600);
}
function fmtTime(iso){
  if(!iso) return '—';
  const d = new Date(iso);
  if(isNaN(d.getTime())) return String(iso);
  const p = (n)=>String(n).padStart(2,'0');
  return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
}
function fmtJSON(o){ try { return JSON.stringify(o, null, 2); } catch(e){ return String(o); } }
function enc(s){ return encodeURIComponent(s); }
function canEdit(){ return !S.readonly; }

/* ---------- API ---------- */
async function api(path, opts){
  opts = opts || {};
  const url = S.base.replace(/\/$/,'') + path;
  const init = { method: opts.method || 'GET', headers:{ 'Accept':'application/json' }, cache:'no-store' };
  if(opts.body !== undefined){
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  let res;
  try { res = await fetch(url, init); }
  catch(e){ throw new Error('无法连接服务端（'+S.base+'）：'+e.message); }
  let j;
  try { j = await res.json(); }
  catch(e){ throw new Error('服务端返回非 JSON 内容（HTTP '+res.status+'）'); }
  if(typeof j.ok !== 'boolean') return j;
  if(j.ok === false) throw new Error(j.error || '服务端返回失败');
  return (j.data !== undefined) ? j.data : j;
}

/* ---------- 弹层 ---------- */
function openModal(title, sub, bodyHtml, footHtml, wide){
  $('modalRoot').innerHTML =
    '<div class="mask" id="mask"><div class="modal'+(wide?' wide':'')+'" role="dialog" aria-modal="true">'
    + '<div class="modal-head"><div class="t">'+esc(title)+'</div>'
    + (sub ? '<div class="s">'+esc(sub)+'</div>' : '')+'</div>'
    + '<div class="modal-body">'+bodyHtml+'</div>'
    + '<div class="modal-foot">'+footHtml+'</div></div></div>';
  $('mask').addEventListener('click', (e)=>{ if(e.target.id==='mask') closeModal(); });
  return $('modalRoot');
}
function closeModal(){ $('modalRoot').innerHTML = ''; }
function confirmModal(title, text, onYes, yesLabel){
  openModal(title, '', '<div style="font-size:13px;line-height:1.7;color:var(--t2)">'+esc(text)+'</div>',
    '<button class="btn" id="mNo">取消</button>'
    + '<button class="btn accent" id="mYes">'+esc(yesLabel||'确认')+'</button>');
  $('mNo').onclick = closeModal;
  $('mYes').onclick = ()=>{ closeModal(); onYes(); };
}

/* ---------- 连接与模型状态 ---------- */
async function probe(){
  const chip = $('connChip');
  try {
    await api('/api/health');
    S.online = true;
    chip.textContent = '服务端在线';
    chip.className = 'conn-chip ok';
    $('banner').hidden = true;
    await loadCapabilities();
    await loadFlows();
    await probeModel();
    await probeJudge();
  } catch(e){
    S.online = false;
    chip.textContent = '未连接';
    chip.className = 'conn-chip err';
    showBanner('err', '服务端未就绪：'+e.message+'。当前无法读取流程与能力，请确认服务端地址后点「检测连接」。');
  }
}
function showBanner(type, text){
  const b = $('banner');
  b.className = 'banner ' + type;
  $('bannerText').textContent = text;
  b.hidden = false;
}
async function probeModel(){
  const chip = $('modelChip');
  chip.hidden = false;
  try {
    const m = await api('/api/cobuild/status');
    S.model = m;
    if(!m || !m.available || !m.modelConnected){
      chip.textContent = '未连接模型';
      chip.className = 'conn-chip err';
    } else if(m.isMock){
      chip.textContent = '模拟模型';
      chip.className = 'conn-chip';
      chip.title = m.notice || '';
    } else {
      chip.textContent = '模型：已连接';
      chip.className = 'conn-chip ok';
    }
  } catch(e){
    S.model = { available:false, modelConnected:false };
    chip.textContent = '未连接模型';
    chip.className = 'conn-chip err';
  }
  const btn = $('newAiBtn'); if(btn) btn.disabled = false;
  const eb = $('emptyAiBtn'); if(eb) eb.disabled = false;
}
async function probeJudge(){
  const chip = $('judgeChip');
  try {
    const st = await api('/api/judge/status');
    S.judgeStatus = st;
    if(chip){
      chip.hidden = false;
      chip.textContent = st.reachable ? '模拟审计 · 在线' : '审计替身：未连接';
      chip.className = 'conn-chip ' + (st.reachable ? 'ok' : 'err');
      chip.title = st.note || '';
    }
  } catch(e){
    S.judgeStatus = { reachable:false, note:e.message };
    if(chip){ chip.hidden = false; chip.textContent = '审计替身：状态未知'; chip.className = 'conn-chip err'; chip.title = e.message; }
  }
}

/* ---------- 能力目录（不可用 与 为空 分别提示） ---------- */
async function loadCapabilities(){
  try { S.capabilities = await api('/api/capabilities') || []; }
  catch(e){ S.capabilities = []; S.catalogError = e.message; return; }
  try {
    const st = await api('/api/catalog/status');
    S.catalogStatus = st || null;
    if(st && st.configured && st.available === false){
      const bad = (st.sources||[]).filter(s=>!s.ok);
      S.catalogError = bad.length ? bad.map(s=>s.url+'：'+s.error).join('；') : '能力发现源不可用';
    } else { S.catalogError = ''; }
  } catch(e){
    S.catalogStatus = null;
    S.catalogError = '';
  }
}

/* ============================================================
   流程目录：按稳定流程 ID 聚合，双版本同卡
   ============================================================ */
async function loadFlows(){
  try { S.flows = await api('/api/flows') || []; }
  catch(e){ S.flows = []; showBanner('warn', '读取流程目录失败：'+e.message); }
  renderCatalog();
}
function cardOf(flowId){ return S.flows.find(f=>f.flowId===flowId) || null; }
function filteredFlows(){
  const q = S.filter.q.trim().toLowerCase();
  return S.flows.filter(f=>{
    // 两种筛选均可命中同一张卡；列表按 flowId 聚合，单次结果不重复
    if(S.filter.status === 'published' && !f.published) return false;
    if(S.filter.status === 'draft' && !f.draft) return false;
    if(S.filter.source && (f.creationSource||'manual') !== S.filter.source) return false;
    if(q){
      const hay = [f.name, f.purpose, f.flowId].map(x=>String(x||'').toLowerCase()).join(' ');
      if(hay.indexOf(q) < 0) return false;
    }
    return true;
  });
}
function cardHtml(f){
  const src = f.creationSource || 'manual';
  const srcLabel = src === 'ai_cobuild' ? 'AI 共建' : '人工创建';
  const name = f.name || '（未命名流程）';
  const purpose = f.purpose || '（未填写用途）';
  const pub = f.published, dr = f.draft;
  const calls = f.calls || [];
  const callerCount = f.callerCount || 0;
  const versions = f.versions || [];
  let html = '<div class="card" data-flow="'+esc(f.flowId)+'" tabindex="0" role="button" '
    + 'aria-label="打开流程 '+esc(name)+'">'
    + '<div class="card-top"><div class="card-ico'+(src==='ai_cobuild'?' ai':'')+'">'+(src==='ai_cobuild'?'AI':'FL')+'</div>'
    + '<div class="card-name">'+esc(name)+'</div></div>'
    + '<div class="card-purpose">'+esc(purpose)+'</div>'
    + '<div class="ver-row">'
    + (pub ? '<span class="chip ver-pub">当前发布 v'+esc(pub.version)+'</span>' : '')
    + (dr ? '<span class="chip ver-draft">修改草稿 v'+esc(dr.version)+'</span>' : '')
    + (!pub && !dr ? '<span class="chip ver-old">无有效版本</span>' : '')
    + '<span class="chip src-'+(src==='ai_cobuild'?'ai':'manual')+'">'+srcLabel+'</span>'
    + '<span class="card-time">'+esc(fmtTime(f.updatedAt))+'</span>'
    + '</div>';
  // 无引用不占大块空间
  if(calls.length){
    html += '<div class="rel-row">'
      + '<button class="rel-toggle" data-toggle="tree" data-flow="'+esc(f.flowId)+'" '
      + 'aria-expanded="'+(S.expanded[f.flowId]?'true':'false')+'">'
      + (S.expanded[f.flowId]?'收起':'展开')+'</button>'
      + '<span>调用 '+calls.length+' 个子流程</span></div>';
    if(S.expanded[f.flowId]) html += '<div class="rel-box" data-tree="'+esc(f.flowId)+'"></div>';
  }
  if(callerCount){
    html += '<div class="rel-row">'
      + (callerCount > 1
          ? '<button class="rel-toggle" data-toggle="callers" data-flow="'+esc(f.flowId)+'" '
            + 'aria-expanded="'+(S.callerOpen[f.flowId]?'true':'false')+'">'
            + (S.callerOpen[f.flowId]?'收起':'展开')+'</button>'
          : '')
      + '<span>被 '+callerCount+' 个主流程引用</span></div>'
      + '<div class="rel-box" data-callers="'+esc(f.flowId)+'"></div>';
  }
  html += '<div class="card-actions">'
    + (dr ? '<button class="btn sm" data-act="edit" data-flow="'+esc(f.flowId)+'">继续编辑 v'+esc(dr.version)+'</button>' : '')
    + (!dr && pub ? '<button class="btn sm" data-act="newdraft" data-flow="'+esc(f.flowId)+'" data-ver="'+esc(pub.version)+'">从 v'+esc(pub.version)+' 另起草稿</button>' : '')
    + (versions.length > 1 ? '<button class="btn sm" data-act="history" data-flow="'+esc(f.flowId)+'">版本历史</button>' : '')
    + (callerCount || calls.length ? '<button class="btn sm" data-act="impact" data-flow="'+esc(f.flowId)+'">影响</button>' : '')
    + '</div>';
  html += '</div>';
  return html;
}
function renderCatalog(){
  const grid = $('catGrid'), empty = $('catEmpty');
  const list = filteredFlows();
  $('catCount').textContent = list.length + ' 个流程' + (list.length !== S.flows.length ? '（共 '+S.flows.length+'）' : '');
  if(!list.length){
    grid.hidden = true; empty.hidden = false;
    if(S.flows.length === 0){
      $('emptyTitle').textContent = '还没有流程';
      $('emptyDesc').textContent = '从「人工创建」开始自己搭，或用「AI 共建」描述目标，由系统给出可复用的流程与拟建步骤。';
    } else {
      $('emptyTitle').textContent = '没有匹配的流程';
      $('emptyDesc').textContent = '当前筛选条件下没有结果，可清空搜索或切换状态/创建来源。';
    }
    return;
  }
  grid.hidden = false; empty.hidden = true;
  grid.innerHTML = list.map(cardHtml).join('');
  bindCatalogEvents();
  grid.scrollTop = S.filter.scrollTop || 0;
  list.forEach(f=>{
    if(S.expanded[f.flowId]) fillTree(f.flowId);
    if(f.callerCount) fillCallers(f.flowId);
  });
}
function bindCatalogEvents(){
  const grid = $('catGrid');
  grid.querySelectorAll('.card').forEach(el=>{
    const fid = el.dataset.flow;
    const open = ()=> openDefault(fid);
    el.addEventListener('click', (e)=>{
      if(e.target.closest('button') || e.target.closest('input')) return;
      open();
    });
    el.addEventListener('keydown', (e)=>{
      if(e.target !== el) return;
      if(e.key==='Enter' || e.key===' '){ e.preventDefault(); open(); }
    });
  });
  grid.querySelectorAll('[data-toggle]').forEach(b=>{
    b.onclick = (e)=>{
      e.stopPropagation();
      const fid = b.dataset.flow;
      if(b.dataset.toggle === 'tree'){ S.expanded[fid] = !S.expanded[fid]; }
      else { S.callerOpen[fid] = !S.callerOpen[fid]; }
      renderCatalog();
    };
  });
  grid.querySelectorAll('[data-act]').forEach(b=>{
    b.onclick = (e)=>{
      e.stopPropagation();
      const fid = b.dataset.flow;
      const act = b.dataset.act;
      if(act === 'edit') openFlowVersion(fid, 'draft');
      else if(act === 'newdraft') openNewDraftFrom(fid, parseInt(b.dataset.ver,10));
      else if(act === 'history') openVersionHistory(fid);
      else if(act === 'impact') openImpact(fid);
    };
  });
}

/* ---------- 调用树（默认收起，按具体版本读取，逐层按需展开） ---------- */
async function fillTree(flowId){
  const box = document.querySelector('[data-tree="'+CSS.escape(flowId)+'"]');
  if(!box) return;
  if(!S.trees[flowId]){
    box.innerHTML = '<div class="tree-item"><span class="tmeta">正在按版本读取调用…</span></div>';
    try { S.trees[flowId] = await api('/api/flows/'+enc(flowId)+'/calls'); }
    catch(e){ box.innerHTML = '<div class="tree-item"><span class="tbad">读取调用失败：'+esc(e.message)+'</span></div>'; return; }
  }
  const t = S.trees[flowId];
  if(t.missing){
    box.innerHTML = '<div class="tree-item"><span class="tbad">'+esc(t.reason||'读不到可解析的版本')+'</span></div>';
    return;
  }
  let html = '<div class="tree-item"><span class="tmeta">按 '
    + esc(t.scope==='draft' ? ('草稿 v'+(t.version||'—')) : ('已发布 '+t.scope)) + ' 读取</span></div>';
  html += renderTreeLevel(flowId, t.calls || [], 0);
  box.innerHTML = html;
  box.querySelectorAll('[data-drill]').forEach(b=>{
    b.onclick = (e)=>{ e.stopPropagation(); drillInto(b.dataset.flow, b.dataset.scope, b.dataset.node || ''); };
  });
  box.querySelectorAll('[data-treeopen]').forEach(b=>{
    b.onclick = (e)=>{
      e.stopPropagation();
      const k = b.dataset.flow + '|' + b.dataset.node;
      S.treeOpen[k] = !S.treeOpen[k];
      fillTree(b.dataset.flow);
    };
  });
}
function renderTreeLevel(flowId, calls, depth){
  let html = '';
  calls.forEach(c=>{
    const pad = 10 + depth*14;
    const key = flowId + '|' + c.nodeId;
    const hasKids = (c.children||[]).length > 0;
    const open = !!S.treeOpen[key];
    let line = '<div class="tree-item" style="padding-left:'+pad+'px">';
    if(hasKids){
      line += '<button class="rel-toggle" data-treeopen="1" data-flow="'+esc(flowId)+'" data-node="'+esc(c.nodeId)+'">'
        + (open?'收起':'展开')+'</button>';
    } else {
      line += '<span class="tmeta" style="width:34px;display:inline-block"></span>';
    }
    line += '<span class="tmeta">'+esc(c.nodeId)+'</span>';
    if(c.cycle){
      line += '<span class="tbad">循环引用（已截断）</span>';
    } else if(c.missing){
      line += '<span class="tbad">'+esc(c.reason||'引用缺失')+'</span>';
    } else {
      line += '<button class="tbtn" data-drill="1" data-flow="'+esc(c.targetFlowId)+'" '
        + 'data-scope="'+esc(c.targetScope||'')+'" data-node="'+esc(c.nodeId)+'">'
        + esc(c.targetName || c.targetFlowId)+'</button>'
        + '<span class="tmeta">锁定 v'+esc(c.targetVersion)+' · '+esc(c.callMode==='detached'?'独立执行':'等待完成')+'</span>';
    }
    line += '</div>';
    html += line;
    if(hasKids && open) html += renderTreeLevel(flowId, c.children, depth+1);
  });
  return html;
}

/* ---------- 子流程反查（区分草稿引用与正式引用，多调用点可分别定位） ---------- */
async function fillCallers(flowId){
  const box = document.querySelector('[data-callers="'+CSS.escape(flowId)+'"]');
  if(!box) return;
  const card = cardOf(flowId);
  const count = card ? (card.callerCount||0) : 0;
  if(count > 1 && !S.callerOpen[flowId]){ box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  if(!S.callers[flowId]){
    box.innerHTML = '<div class="caller-item"><span class="tmeta">正在读取引用方…</span></div>';
    try { S.callers[flowId] = await api('/api/flows/'+enc(flowId)+'/callers'); }
    catch(e){ box.innerHTML = '<div class="caller-item"><span class="tbad">读取引用失败：'+esc(e.message)+'</span></div>'; return; }
  }
  const list = S.callers[flowId] || [];
  const curPub = card && card.published ? card.published.version : null;
  // 只有「升级基线里的引用」可升级：升级只生成草稿，绝不改已发布内容。
  //   · 引用方有有效修改草稿 → 基线是该草稿，只有草稿引用可升级；
  //   · 引用方没有草稿       → 基线是当前发布版，只有当前发布版的引用可升级（另起新草稿）。
  // 更早的历史版本引用一律保持原锁定版本，不提供勾选。
  const inUpgradeBase = (c)=>{
    const pc = cardOf(c.flowId);
    if(!pc) return false;
    if(pc.draft) return c.refKind === 'draft';
    if(pc.published) return c.refKind === 'published' && c.version === pc.published.version;
    return false;
  };
  const canUpgrade = (c)=> inUpgradeBase(c) && !!curPub
    && typeof c.targetVersion === 'number' && c.targetVersion < curPub;

  // 按引用方流程分组：升级草稿是写到「引用方」上的，必须逐个引用方分别生成。
  const groups = [];
  const gidx = {};
  list.forEach(c=>{
    if(gidx[c.flowId] === undefined){ gidx[c.flowId] = groups.length; groups.push({ flowId:c.flowId, name:c.name, items:[] }); }
    groups[gidx[c.flowId]].items.push(c);
  });

  let html = '';
  groups.forEach(g=>{
    const sel = S.upgradeSel[g.flowId] || {};
    html += '<div class="caller-group">';
    g.items.forEach(c=>{
      const isDraft = c.refKind === 'draft';
      const upgradable = canUpgrade(c);
      html += '<div class="caller-item">'
        + (upgradable
            ? '<input type="checkbox" data-upchk="'+esc(c.nodeId)+'" data-upflow="'+esc(g.flowId)+'" '
              + (sel[c.nodeId]?' checked':'')+' aria-label="选择升级 '+esc(g.flowId)+' 的引用 '+esc(c.nodeId)+'">'
            : '')
        + '<button class="cname" data-drill="1" data-flow="'+esc(c.flowId)+'" '
        + (isDraft ? 'data-scope="draft"' : 'data-scope="v'+esc(c.version)+'"')
        + ' data-node="'+esc(c.nodeId)+'">'
        + esc(c.name || c.flowId)
        + '<span class="info-pop"><b>'+esc(c.name || c.flowId)+'</b><br>'
        + '标识：'+esc(c.flowId)+'<br>'
        + '版本：'+(isDraft ? '草稿 v'+esc(c.version) : 'v'+esc(c.version))+'<br>'
        + '状态：'+esc(isDraft ? '草稿引用（未发布）' : '正式引用（已发布）')+'<br>'
        + '调用节点：'+esc(c.nodeTitle || c.nodeId)+'（'+esc(c.nodeId)+'）<br>'
        + '锁定版本：v'+esc(c.targetVersion)
        + (upgradable ? ''
           : (curPub && typeof c.targetVersion === 'number' && c.targetVersion < curPub
              ? '<br>保持原锁定版本（升级只在其草稿基线内进行）' : ''))
        + '</span></button>'
        + '<span class="chip '+(isDraft?'ver-draft':'ver-pub')+'">'
        + (isDraft ? '草稿引用' : '正式引用')+'</span>'
        + '<span class="tmeta">节点 '+esc(c.nodeId)+' → 锁定 v'+esc(c.targetVersion)+'</span>'
        + '</div>';
    });
    const ups = g.items.filter(canUpgrade);
    if(ups.length){
      html += '<div class="caller-up">'
        + '<button class="btn sm" data-upgrade="'+esc(g.flowId)+'"'
        + (Object.keys(sel).length ? '' : ' disabled')+'>为选中引用生成升级草稿</button>'
        + '<span class="tmeta">只生成 '+esc(g.name || g.flowId)+' 的草稿，不改已发布内容</span></div>';
    }
    html += '</div>';
  });
  box.innerHTML = html;
  box.querySelectorAll('[data-drill]').forEach(b=>{
    b.onclick = (e)=>{ e.stopPropagation(); drillInto(b.dataset.flow, b.dataset.scope, b.dataset.node || ''); };
  });
  box.querySelectorAll('[data-upchk]').forEach(chk=>{
    chk.onchange = (e)=>{
      e.stopPropagation();
      const fid = chk.dataset.upflow, nid = chk.dataset.upchk;
      S.upgradeSel[fid] = S.upgradeSel[fid] || {};
      if(chk.checked) S.upgradeSel[fid][nid] = true; else delete S.upgradeSel[fid][nid];
      const btn = box.querySelector('[data-upgrade="'+CSS.escape(fid)+'"]');
      if(btn) btn.disabled = !Object.keys(S.upgradeSel[fid]||{}).length;
    };
  });
  box.querySelectorAll('[data-upgrade]').forEach(upBtn=>{
    upBtn.onclick = (e)=>{
      e.stopPropagation();
      const fid = upBtn.dataset.upgrade;
      const ids = Object.keys(S.upgradeSel[fid]||{});
      if(!ids.length){ toast('请先勾选要升级的引用','warn'); return; }
      openUpgrade(fid, ids);
    };
  });
}

/* ---------- 版本历史 / 影响摘要 / 升级草稿 ---------- */
function openVersionHistory(flowId){
  const card = cardOf(flowId);
  if(!card){ toast('读不到该流程','err'); return; }
  const rows = (card.versions||[]).slice().sort((a,b)=>b.version-a.version).map(v=>
    '<div class="step-row"><div class="idx">'+esc(v.version)+'</div><div class="body">'
    + '<div class="intent">v'+esc(v.version)+' · '+esc(v.status||'published')
    + (v.superseded ? ' · 已被替代' : ' · 当前')+'</div>'
    + '<div class="meta">发布于 '+esc(fmtTime(v.publishedAt))+' · '+esc(v.nodeCount||0)+' 个节点</div>'
    + '</div><button class="btn sm" data-openver="'+esc(v.version)+'">精确打开</button></div>').join('');
  openModal('版本历史', (card.name||card.flowId)+' · 旧版折入此处，读取按版本精确命中',
    rows || '<div class="note info">该流程没有已发布版本。</div>',
    '<button class="btn" id="mClose">关闭</button>', true);
  $('mClose').onclick = closeModal;
  document.querySelectorAll('[data-openver]').forEach(b=>{
    b.onclick = ()=>{ closeModal(); openFlowVersion(flowId, 'v'+b.dataset.openver); };
  });
}
async function openImpact(flowId){
  let res;
  try { res = await api('/api/flows/'+enc(flowId)+'/impact'); }
  catch(e){ toast('读取影响摘要失败：'+e.message, 'err'); return; }
  const refs = res.references || {};
  const flows = refs.flows || [];
  let html = '<div class="sec-title">引用方<span class="cnt">'+esc(refs.flowCount||0)+'</span></div>';
  if(!flows.length){
    html += '<div class="note info">当前没有流程引用它。</div>';
  } else {
    flows.forEach(g=>{
      html += '<div class="step-row"><div class="body">'
        + '<div class="intent">'+esc(g.name||g.flowId)+'</div>'
        + '<div class="meta">'+esc(g.flowId)+' · 正式引用 '+esc(g.publishedRefs)+' 处 · 草稿引用 '+esc(g.draftRefs)+' 处</div>'
        + '</div></div>';
    });
  }
  html += '<div class="sec-title">外部计划</div>';
  const sch = res.schedules || {};
  html += '<div class="note '+(sch.available?'info':'warn')+'">'
    + (sch.available ? esc(sch.note||'') : '<b>未接入</b>：'+esc(sch.note||'读不到外部计划'))+'</div>';
  const inf = res.inFlight || {};
  html += '<div class="sec-title">在途实例</div>'
    + '<div class="note info">本模块运行记录中未结束的实例：'+esc(inf.count||0)+' 个。'
    + esc(inf.note||'')+'</div>';
  openModal('影响摘要', flowId, html, '<button class="btn" id="mClose">关闭</button>', true);
  $('mClose').onclick = closeModal;
}
async function openUpgrade(flowId, nodeIds){
  // 该引用方草稿若有未保存的修改会话，升级会覆盖它 —— 必须先让用户处理，绝不静默丢弃。
  const sess = S.sessions[flowId+'@draft'];
  const hasUnsaved = !!(sess && sess.dirty);
  if(hasUnsaved){
    openModal('生成升级草稿', flowId+' · 选中 '+nodeIds.length+' 处引用',
      '<div class="note err"><b>该流程有未保存的修改</b>：为避免覆盖未保存内容，本次不生成升级草稿。'
      + '请先打开该草稿保存（或放弃未保存修改）后再试。</div>',
      '<button class="btn" id="mClose">知道了</button>', true);
    $('mClose').onclick = closeModal;
    return;
  }
  let res;
  try {
    res = await api('/api/flows/'+enc(flowId)+'/upgrade-preview', { method:'POST', body:{ nodeIds } });
  } catch(e){
    openModal('生成升级草稿', flowId,
      '<div class="note err"><b>无法生成升级预览</b><br>'+esc(e.message)+'</div>',
      '<button class="btn" id="mClose">关闭</button>');
    $('mClose').onclick = closeModal;
    return;
  }
  const ch = res.changes || [];
  let html = '';
  if(res.hasExistingDraft){
    html += '<div class="note warn"><b>该流程已有修改草稿</b>：本次只在草稿上改选中引用的锁定版本，'
      + '未涉及的设置原样保留；确认前不会写入任何内容。</div>';
  } else {
    html += '<div class="note info">该流程当前没有修改草稿：将以当前发布版本为基线另起新草稿，'
      + '已发布内容不会被改动。</div>';
  }
  html += '<div class="sec-title">差异预览（未落盘）<span class="cnt">'+ch.length+'</span></div><div class="diff-box">';
  if(!ch.length){
    html += '<div class="diff-line">选中的引用已是当前发布版本，无需升级</div>';
  }
  ch.forEach(c=>{
    html += '<div class="diff-line chg">~ 节点 '+esc(c.nodeId)+' · '+esc(c.targetFlowId)
      + '：v'+esc(c.from)+' → v'+esc(c.to)+'</div>';
  });
  html += '</div>';
  html += '<div class="note info">升级只生成草稿：不发布、不改已发布内容、不影响在途实例与调度。取消则保持原状。</div>';
  openModal('生成升级草稿', flowId+' · 选中 '+nodeIds.length+' 处引用', html,
    '<button class="btn" id="mCancel">取消</button>'
    + '<button class="btn accent" id="mOk"'+(ch.length?'':' disabled')+'>确认生成草稿</button>', true);
  $('mCancel').onclick = ()=>{ closeModal(); toast('已取消，未做任何改动','ok'); };
  $('mOk').onclick = async ()=>{
    try {
      await api('/api/flows', { method:'POST', body: res.flow });
      closeModal();
      S.upgradeSel[flowId] = {};
      delete S.sessions[flowId+'@draft'];
      S.trees = {}; S.callers = {};
      await loadFlows();
      toast('升级草稿已生成（未发布）','ok');
      openFlowVersion(flowId, 'draft', { force:true });
    } catch(e){ toast('生成升级草稿失败：'+e.message, 'err'); }
  };
}

/* ============================================================
   视图切换 / 面包屑 / 会话
   ============================================================ */
function sessKeyOf(flowId, scope){ return flowId + '@' + scope; }
function saveSession(){
  if(!S.sessKey || !S.flow) return;
  S.sessions[S.sessKey] = {
    flow: S.flow, layout: S.layout, layoutSnapshot: S.layoutSnapshot,
    dirty: S.dirty, selectedNode: S.selectedNode, selectedEdge: S.selectedEdge,
    history: S.history, future: S.future, validation: S.validation,
    nodeSeq: S.nodeSeq, scale: S.scale, connectFrom: null,
  };
}
function restoreSession(key){
  const s = S.sessions[key];
  if(!s) return false;
  S.flow = s.flow; S.layout = s.layout; S.layoutSnapshot = s.layoutSnapshot;
  S.dirty = s.dirty; S.selectedNode = s.selectedNode; S.selectedEdge = s.selectedEdge;
  S.history = s.history; S.future = s.future; S.validation = s.validation;
  S.nodeSeq = s.nodeSeq; S.scale = s.scale; S.connectFrom = null;
  return true;
}
function snapshotCatalogFrame(){
  // 只在目录视图下记录；目录帧可能不在栈顶（已下钻到流程），因此向前找最近的目录帧。
  if(S.view !== 'catalog') return;
  for(let i=S.nav.length-1;i>=0;i--){
    const f = S.nav[i];
    if(f.type === 'catalog'){
      f.filter = { q:S.filter.q, status:S.filter.status, source:S.filter.source, scrollTop:S.filter.scrollTop };
      f.expanded = Object.assign({}, S.expanded);
      f.callerOpen = Object.assign({}, S.callerOpen);
      f.treeOpen = Object.assign({}, S.treeOpen);
      return;
    }
  }
}
function currentFrame(){ return S.nav.length ? S.nav[S.nav.length-1] : null; }
function navBackTo(index){
  if(index < 0 || index >= S.nav.length) return;
  saveSession();
  snapshotCatalogFrame();
  S.nav = S.nav.slice(0, index+1);
  return applyFrame(S.nav[index]);
}
function applyFrame(frame){
  if(frame.type === 'catalog'){
    S.filter = Object.assign({ q:'', status:'', source:'', scrollTop:0 }, frame.filter||{});
    S.expanded = Object.assign({}, frame.expanded||{});
    S.callerOpen = Object.assign({}, frame.callerOpen||{});
    S.treeOpen = Object.assign({}, frame.treeOpen||{});
    S.flow = null; S.sessKey = ''; S.readonly = false; S.scope = '';
    $('catSearch').value = S.filter.q || '';
    $('catStatus').value = S.filter.status || '';
    $('catSource').value = S.filter.source || '';
    switchView('catalog');
    return loadFlows().then(()=>{ const g = $('catGrid'); if(g) g.scrollTop = S.filter.scrollTop || 0; });
  }
  // 返回时不重放首次下钻的定位：选中由该版本会话恢复（未保存修改与选中都在会话里）。
  return openFlowVersion(frame.flowId, frame.scope, { fromNav:true, focusNode: '' });
}
function renderCrumb(){
  const box = $('crumb');
  if(!box) return;
  if(S.nav.length===1 && S.nav[0].type==='catalog'){ box.innerHTML=''; return; }
  let html = '';
  S.nav.forEach((f,i)=>{
    if(i) html += '<span class="cb-sep">›</span>';
    const last = (i === S.nav.length-1);
    const label = f.type === 'catalog' ? '流程目录'
      : ((f.name || f.flowId) + ' · ' + (f.scope === 'draft' ? ('草稿 v'+(f.version||'—')) : (f.scope||'')) + (f.readonly ? '（只读）' : ''));
    html += '<button class="cb-item" data-cb="'+i+'"'+(last?' aria-current="page"':'')+'>'+esc(label)+'</button>';
  });
  box.innerHTML = html;
  box.querySelectorAll('[data-cb]').forEach(b=>{
    b.onclick = ()=>{
      const i = parseInt(b.dataset.cb,10);
      if(i === S.nav.length-1) return;
      navBackTo(i);
    };
  });
}
function switchView(v){
  S.view = v;
  $('catalogView').hidden = (v !== 'catalog');
  $('designerView').hidden = (v !== 'designer');
  const inDesigner = (v === 'designer');
  $('wfName').hidden = !inDesigner;
  $('backCatBtn').hidden = !inDesigner;
  $('cobuildBtn').hidden = !inDesigner || S.readonly;
  $('trialBtn').hidden = !inDesigner;
  $('publishBtn').hidden = !inDesigner || S.readonly;
  $('saveBtn').hidden = !inDesigner || S.readonly;
  if(!inDesigner){ $('aiPanel').hidden = true; }
  renderCrumb();
}

/* ---------- 新建（仅两入口） ---------- */
function newFlowId(){
  const t = Date.now().toString(36);
  return 'flow.design.' + t;
}
function blankFlow(creationSource){
  return {
    flowId: newFlowId(),
    name: '', purpose: '',
    version: 1, status: 'draft',
    budget: { maxAmount: 0, currency: 'CNY', maxRounds: 1 },
    nodes: [
      { id:'start', type:'start', title:'开始', paramMap:{}, condition:'' },
      { id:'end',   type:'end',   title:'结束', paramMap:{}, condition:'' }
    ],
    edges: [],
    creationSource: creationSource || 'manual',
    sourceContext: null,
  };
}
function enterNew(creationSource){
  saveSession();
  snapshotCatalogFrame();
  S.flow = blankFlow(creationSource);
  S.layout = {}; S.layoutSnapshot = false;
  S.scope = 'draft'; S.readonly = false;
  S.selectedNode = null; S.selectedEdge = null; S.connectFrom = null;
  S.history = []; S.future = [];
  S.validation = null; S.dirty = false;
  S.ai = null; S.aiDraft = null;
  S.nodeSeq = 1;
  S.sessKey = sessKeyOf(S.flow.flowId, 'draft');
  placeDefaults();
  S.nav.push({ type:'flow', flowId:S.flow.flowId, scope:'draft', readonly:false,
               name: S.flow.name || '（未命名流程）', version: S.flow.version });
  switchView('designer');
  renderAll();
  if(creationSource === 'ai_cobuild') openCobuild();
  else toast('已新建空白流程草稿，可保存后随时关闭重开', 'ok');
}

/* ---------- 打开指定版本（精确命中，不回落） ---------- */
function openDefault(flowId){
  const card = cardOf(flowId);
  if(!card){ toast('读不到该流程','err'); return; }
  // 单击卡片默认看当前发布版；只有草稿时直接编辑
  if(card.published) return openFlowVersion(flowId, 'v'+card.published.version);
  if(card.draft) return openFlowVersion(flowId, 'draft');
  toast('该流程没有可打开的版本','warn');
}
async function openFlowVersion(flowId, scope, opts){
  opts = opts || {};
  const key = sessKeyOf(flowId, scope);
  const prev = S.sessions[key] || null;
  // 已有未保存修改的会话：直接恢复，不重新拉取、不覆盖、不静默保存
  if(!opts.force && prev && prev.dirty){
    saveSession();
    restoreSession(key);
    S.sessKey = key; S.scope = scope; S.readonly = (scope !== 'draft');
    pushNavFrame(flowId, scope, opts);
    switchView('designer');
    renderAll();
    if(opts.focusNode){ S.selectedNode = opts.focusNode; renderCanvas(); renderProps(); focusNodeOnCanvas(opts.focusNode); }
    toast('已恢复未保存的修改（未自动保存）','warn');
    return;
  }
  let def;
  try {
    if(scope === 'draft'){
      def = await api('/api/flows/'+enc(flowId)+'/draft');
    } else {
      const v = String(scope).replace(/^v/, '');
      def = await api('/api/flows/'+enc(flowId)+'/published/'+enc(v));   // 精确命中，错误不回落
    }
  } catch(e){
    toast('打开失败：'+e.message, 'err');
    return;
  }
  let lay = { nodes:{}, edges:[], snapshot:false };
  try { lay = await api('/api/flows/'+enc(flowId)+'/layout?scope='+enc(scope)); } catch(e){}
  saveSession();
  S.flow = def;
  S.layout = (lay && lay.nodes) || {};
  S.layoutSnapshot = !!(lay && lay.snapshot);
  S.scope = scope;
  S.readonly = (scope !== 'draft');
  S.sessKey = key;
  S.selectedNode = null; S.selectedEdge = null; S.connectFrom = null;
  S.history = []; S.future = []; S.validation = null; S.dirty = false;
  S.ai = null; S.aiDraft = null;
  S.nodeSeq = 1;
  S.flow.nodes.forEach(n=>{ const m=/^n(\d+)$/.exec(n.id); if(m) S.nodeSeq = Math.max(S.nodeSeq, parseInt(m[1],10)+1); });
  placeDefaults();
  // 返回时恢复上次选中（节点仍存在才恢复）；显式定位优先
  if(!opts.focusNode && prev && prev.selectedNode
     && S.flow.nodes.some(n=>n.id === prev.selectedNode)){
    S.selectedNode = prev.selectedNode;
  }
  pushNavFrame(flowId, scope, opts);
  switchView('designer');
  renderAll();
  if(opts.focusNode){
    S.selectedNode = opts.focusNode;
    renderCanvas(); renderProps();
    focusNodeOnCanvas(opts.focusNode);
  }
}
function pushNavFrame(flowId, scope, opts){
  // 离开目录前先把筛选 / 展开 / 滚动记录到目录帧，返回时才能恢复。
  snapshotCatalogFrame();
  const top = currentFrame();
  if(top && top.type === 'flow' && top.flowId === flowId && top.scope === scope){
    top.name = (S.flow && S.flow.name) || flowId;
    top.version = S.flow && S.flow.version;
    top.readonly = S.readonly;
    return;
  }
  S.nav.push({ type:'flow', flowId, scope, readonly: S.readonly,
               name: (S.flow && S.flow.name) || flowId, version: S.flow && S.flow.version,
               focusNode: (opts && opts.focusNode) || '' });
}
function focusNodeOnCanvas(nodeId){
  const sc = $('canvasScroll');
  if(!sc) return;
  const p = nodePos(nodeId);
  sc.scrollTo({ left: Math.max(0, p.x - 120), top: Math.max(0, p.y - 90), behavior:'smooth' });
}
/* 从已发布版本另起新草稿（不改动已发布内容） */
async function openNewDraftFrom(flowId, version){
  let def;
  try { def = await api('/api/flows/'+enc(flowId)+'/published/'+enc(version)); }
  catch(e){ toast('读取发布版本失败：'+e.message,'err'); return; }
  const card = cardOf(flowId);
  const maxPub = (card && card.versions || []).reduce((m,v)=>Math.max(m, v.version), 0);
  def = JSON.parse(JSON.stringify(def));
  def.status = 'draft';
  def.version = maxPub + 1;
  delete def.publishedAt;
  saveSession();
  snapshotCatalogFrame();
  S.flow = def;
  S.layout = {}; S.layoutSnapshot = false;
  S.scope = 'draft'; S.readonly = false;
  S.sessKey = sessKeyOf(flowId, 'draft');
  S.selectedNode = null; S.selectedEdge = null; S.connectFrom = null;
  S.history = []; S.future = []; S.validation = null; S.dirty = true;
  S.ai = null; S.aiDraft = null;
  S.nodeSeq = 1;
  S.flow.nodes.forEach(n=>{ const m=/^n(\d+)$/.exec(n.id); if(m) S.nodeSeq = Math.max(S.nodeSeq, parseInt(m[1],10)+1); });
  placeDefaults();
  S.nav.push({ type:'flow', flowId, scope:'draft', readonly:false,
               name: S.flow.name || flowId, version: S.flow.version });
  switchView('designer');
  renderAll();
  toast('已基于 v'+version+' 另起新草稿 v'+S.flow.version+'；已发布版本未被改动','ok');
}
/* 下钻：打开目标版本并定位调用节点 */
function drillInto(flowId, scope, nodeId){
  if(!scope){ toast('读不到要打开的版本','warn'); return; }
  openFlowVersion(flowId, scope, { focusNode: nodeId || '' });
}

/* ---------- 撤销 / 重做 ---------- */
function snapshot(){
  return JSON.stringify({ flow: S.flow, layout: S.layout });
}
function pushHistory(){
  if(!canEdit()) return;
  S.history.push(snapshot());
  if(S.history.length > 60) S.history.shift();
  S.future = [];
  S.dirty = true;
  updateUndoRedo();
}
function undo(){
  if(!canEdit() || !S.history.length) return;
  S.future.push(snapshot());
  const prev = JSON.parse(S.history.pop());
  S.flow = prev.flow; S.layout = prev.layout;
  S.selectedNode = null; S.selectedEdge = null; S.connectFrom = null;
  renderAll(); updateUndoRedo();
  toast('已撤销', 'ok');
}
function redo(){
  if(!canEdit() || !S.future.length) return;
  S.history.push(snapshot());
  const next = JSON.parse(S.future.pop());
  S.flow = next.flow; S.layout = next.layout;
  S.selectedNode = null; S.selectedEdge = null; S.connectFrom = null;
  renderAll(); updateUndoRedo();
  toast('已重做', 'ok');
}
function updateUndoRedo(){
  $('undoBtn').disabled = !canEdit() || !S.history.length;
  $('redoBtn').disabled = !canEdit() || !S.future.length;
}

/* ---------- 布局 ---------- */
const NODE_W = 176, NODE_H = 86;
function placeDefaults(){
  const mids = S.flow.nodes.filter(n=>n.type!=='start' && n.type!=='end');
  mids.forEach((n,i)=>{
    if(S.layout[n.id]) return;
    S.layout[n.id] = { x: 260 + (i%3)*230, y: 150 + Math.floor(i/3)*130 };
  });
  if(!S.layout.start) S.layout.start = { x: 40, y: 150 };
  if(!S.layout.end)   S.layout.end   = { x: 260 + (mids.length%3)*230, y: 150 + (Math.floor(mids.length/3)+1)*130 };
}
function nodePos(id){ return S.layout[id] || { x: 40, y: 40 }; }

/* ---------- 节点库（左：编排内置控制 / 业务协作 / 能力中心可用能力） ---------- */
function libGroups(){
  const q = ($('libSearch').value || '').trim().toLowerCase();
  const match = (s)=> !q || String(s||'').toLowerCase().indexOf(q) >= 0;
  const ctl = [
    { key:'human_gate', ico:'AP', cls:'human', name:'人工审批', hint:'审批', desc:'人做批准/拒绝决定' },
    { key:'human_task', ico:'HT', cls:'human', name:'人工处理', hint:'处理', desc:'人实际完成业务并提交结果' },
  ].filter(i=>match(i.name) || match(i.desc));
  const collab = [
    { key:'judge_request', ico:'JR', cls:'collab', name:'请求判断', hint:'判断', desc:'请求独立判断，只返回意见；不启动策略/流程/修复，等待回执后由原实例继续' },
    { key:'subflow', ico:'SF', cls:'collab', name:'调用子流程', hint:'协作', desc:'调用另一个已发布流程并锁定版本' },
  ].filter(i=>match(i.name) || match(i.desc));
  const caps = S.capabilities.filter(c=>{
    return match(c.name) || match(c.capabilityId) || match(c.description);
  }).map(c=>({
    key:'cap', ico:'CA', cls:'cap',
    name: c.name || c.capabilityId,
    hint: c.version || '',
    desc: c.description || '',
    cap: c,
    usable: (c.visibility || 'enabled') === 'enabled',
  }));
  return [
    { name:'编排内置控制', count: ctl.length, items: ctl },
    { name:'业务协作', count: collab.length, items: collab },
    { name:'能力中心可用能力', count: caps.length, items: caps },
  ];
}
function renderLibrary(){
  const box = $('libScroll');
  let html = '';
  if(S.readonly){
    html += '<div class="lib-note">当前为只读查看，节点库不可用。'
      + '要修改请从目录「继续编辑」或「另起草稿」。</div>';
  }
  if(S.catalogError){
    html += '<div class="lib-note" style="border-color:#efc9c9;color:#8f2a2a">'
      + '<b>能力目录不可用</b><br>'+esc(S.catalogError)
      + '<br>这与「目录为空」不同：请先恢复能力服务。此处不回退任何样例能力。</div>';
  } else if(!S.capabilities.length){
    html += '<div class="lib-note"><b>能力目录为空</b><br>'
      + '当前没有已登记的能力。可先使用「编排内置控制」搭流程，或待能力登记后再添加。</div>';
  }
  libGroups().forEach((g,gi)=>{
    html += '<div class="lib-group" data-g="'+gi+'"><div class="lib-group-head">'
      + '<span class="g-name">'+esc(g.name)+'</span><span class="g-count">'+g.count+'</span></div>'
      + '<div class="lib-items">';
    if(!g.items.length){
      html += '<div class="lib-note">没有匹配项</div>';
    } else {
      g.items.forEach((it,ii)=>{
        const dis = S.readonly || (it.key==='cap' && !it.usable);
        html += '<div class="lib-item'+(dis?' disabled':'')+'" draggable="'+(dis?'false':'true')+'" '
          + 'data-kind="'+esc(it.key)+'" data-idx="'+ii+'" data-g="'+gi+'" '
          + 'title="'+esc(it.desc||it.name)+(dis?'（当前不可加入画布）':'')+'">'
          + '<span class="lib-ico '+esc(it.cls)+'">'+esc(it.ico)+'</span>'
          + '<span class="n">'+esc(it.name)+'</span>'
          + '<span class="hint">'+esc((it.key==='cap' && !it.usable) ? '不可用' : it.hint)+'</span></div>';
      });
    }
    html += '</div></div>';
  });
  box.innerHTML = html;
  box.querySelectorAll('.lib-group-head').forEach(h=>{
    h.onclick = ()=> h.parentElement.classList.toggle('collapsed');
  });
  box.querySelectorAll('.lib-item').forEach(el=>{
    const it = libGroups()[+el.dataset.g].items[+el.dataset.idx];
    if(!it) return;
    if(S.readonly){ el.onclick = ()=> toast('只读查看，不能添加节点','warn'); return; }
    if(it.key==='cap' && !it.usable){
      el.onclick = ()=> toast('该能力当前不可用，不能加入画布（不支持的节点不会假装可执行）', 'warn');
      return;
    }
    el.onclick = ()=> addNode(it, null);
    el.ondragstart = (ev)=>{
      ev.dataTransfer.setData('text/plain', JSON.stringify({ g:+el.dataset.g, idx:+el.dataset.idx }));
      ev.dataTransfer.effectAllowed = 'copy';
    };
  });
}

/* ---------- 节点增删 ---------- */
function nextNodeId(){
  let max = S.nodeSeq - 1;
  S.flow.nodes.forEach(n=>{ const m=/^n(\d+)$/.exec(n.id); if(m) max = Math.max(max, parseInt(m[1],10)); });
  S.nodeSeq = max + 2;
  return 'n' + (max + 1);
}
function addNode(it, pos){
  if(!S.flow) return;
  if(!canEdit()){ toast('只读查看，不能添加节点','warn'); return; }
  pushHistory();
  const id = nextNodeId();
  let node;
  if(it.key === 'cap'){
    const c = it.cap;
    node = { id, type:'capability', capabilityId:c.capabilityId, capabilityVersion:c.version,
             title:c.name || c.capabilityId, paramMap:{}, condition:'' };
  } else if(it.key === 'human_gate'){
    node = { id, type:'human_gate', title:'人工审批', paramMap:{}, condition:'',
             gate:{ mode:'approve_reject', bindTo:'candidate.digest' } };
  } else if(it.key === 'human_task'){
    node = { id, type:'human_task', title:'人工处理', paramMap:{}, condition:'', required:true,
             instruction:'', outputs:[] };
  } else if(it.key === 'judge_request'){
    // 第三批：原画布节点配置——只声明判断对象与提供方；判断只返回意见，不配修复/派单/策略动作
    node = { id, type:'judge_request', title:'请求判断', paramMap:{}, condition:'',
             judge:{ providerId:'audit-standin@v1', subjectPath:'', versionField:'version' } };
  } else if(it.key === 'subflow'){
    // 目标与版本由用户选择；新建引用默认使用目标当前发布版（不预选、不写死）
    node = { id, type:'subflow', title:'调用子流程', targetFlowId:'', targetVersion:null,
             callMode:'wait', paramMap:{}, condition:'' };
  } else { return; }
  S.flow.nodes.push(node);
  S.layout[id] = pos || { x: 260 + ((S.flow.nodes.length-3)%3)*230, y: 150 + Math.floor((S.flow.nodes.length-3)/3)*130 };
  S.selectedNode = id; S.selectedEdge = null;
  renderAll();
  toast('已添加节点：'+(node.title||id), 'ok');
}
function removeNode(id){
  if(!canEdit()){ toast('只读查看，不能删除节点','warn'); return; }
  if(id==='start' || id==='end'){ toast('开始/结束节点不可删除', 'warn'); return; }
  pushHistory();
  S.flow.nodes = S.flow.nodes.filter(n=>n.id!==id);
  S.flow.edges = S.flow.edges.filter(e=>e.from!==id && e.to!==id);
  delete S.layout[id];
  if(S.selectedNode===id) S.selectedNode = null;
  renderAll();
  toast('已删除节点 '+id, 'ok');
}
function addEdge(from, to){
  if(!canEdit()){ toast('只读查看，不能连线','warn'); return; }
  if(from===to){ toast('不能连到自己', 'warn'); return; }
  if(S.flow.edges.some(e=>e.from===from && e.to===to)){ toast('连线已存在', 'warn'); return; }
  pushHistory();
  S.flow.edges.push({ from, to });
  S.connectFrom = null;
  renderAll();
  toast('已连线 '+from+' → '+to, 'ok');
}
function removeEdge(idx){
  if(!canEdit()){ toast('只读查看，不能删除连线','warn'); return; }
  const e = S.flow.edges[idx];
  if(!e) return;
  pushHistory();
  S.flow.edges.splice(idx,1);
  S.selectedEdge = null;
  renderAll();
  toast('已删除连线 '+e.from+' → '+e.to, 'ok');
}

/* ---------- 画布渲染 ---------- */
function edgePath(a, b){
  const forward = b.x >= a.x + NODE_W / 2;
  const x1 = forward ? a.x + NODE_W : a.x, x2 = forward ? b.x : b.x + NODE_W;
  const y1 = a.y + NODE_H/2, y2 = b.y + NODE_H/2;
  const span = Math.abs(x2 - x1), dx = Math.min(40, Math.max(8, span * 0.5));
  const c1 = x1 + (forward ? dx : -dx), c2 = x2 - (forward ? dx : -dx);
  return { d:'M '+x1+' '+y1+' C '+c1+' '+y1+', '+c2+' '+y2+', '+x2+' '+y2, x1, y1, x2, y2 };
}
function typeLabel(t){
  return t==='start'?'开始':t==='end'?'结束':t==='human_gate'?'人工审批'
    :t==='human_task'?'人工处理':t==='judge_request'?'请求判断':t==='subflow'?'调用子流程':'能力';
}
function nodeIcon(n){
  if(n.type==='start') return 'ST';
  if(n.type==='end') return 'EN';
  if(n.type==='human_gate') return 'AP';
  if(n.type==='human_task') return 'HT';
  if(n.type==='judge_request') return 'JR';
  if(n.type==='subflow') return 'SF';
  return 'CA';
}
function nodeSub(n){
  if(n.type==='capability'){
    if(n.unresolved) return '缺少能力：'+(n.gapReason||'未匹配');
    return n.capabilityId ? (n.capabilityId + (n.capabilityVersion?(' · '+n.capabilityVersion):'')) : '';
  }
  if(n.type==='human_gate') return '模式：'+((n.gate&&n.gate.mode)||'approve_reject');
  if(n.type==='human_task') return (n.outputs||[]).length + ' 个结果字段';
  if(n.type==='judge_request'){
    const j = n.judge || {};
    return (j.subjectPath || '未选判断对象') + ' → 只返回意见';
  }
  if(n.type==='subflow'){
    if(!n.targetFlowId) return '未选择目标流程';
    return n.targetFlowId + (n.targetVersion ? (' · 锁定 v'+n.targetVersion) : ' · 未锁定版本')
      + (n.callMode==='detached' ? ' · 独立执行' : ' · 等待完成');
  }
  return '';
}
function badNodes(){
  const set = new Set();
  const errs = (S.validation && S.validation.errors) || [];
  errs.forEach(e=>{
    const t = typeof e==='string' ? e : ((e && (e.message||e.error)) || JSON.stringify(e));
    S.flow.nodes.forEach(n=>{ if(t.indexOf(n.id)>=0) set.add(n.id); });
  });
  return set;
}
function renderCanvas(){
  const inner = $('canvasInner');
  const nodes = S.flow.nodes;
  let maxX = 900, maxY = 520;
  nodes.forEach(n=>{ const p=nodePos(n.id); maxX=Math.max(maxX,p.x+NODE_W+120); maxY=Math.max(maxY,p.y+NODE_H+120); });
  inner.style.width = maxX+'px';
  inner.style.height = maxY+'px';
  inner.style.transform = 'scale('+S.scale+')';

  const bad = badNodes();
  $('nodes').innerHTML = nodes.map(n=>{
    const p = nodePos(n.id);
    const isGap = !!n.unresolved && n.type==='capability';
    const cls = ['node'];
    if(S.selectedNode===n.id) cls.push('selected');
    if(bad.has(n.id)) cls.push('bad');
    if(isGap) cls.push('gap');
    if(S.readonly) cls.push('readonly');
    return '<div class="'+cls.join(' ')+'" data-node="'+esc(n.id)+'" style="left:'+p.x+'px;top:'+p.y+'px">'
      + '<div class="n-head"><span class="n-ico '+esc(isGap?'gap':n.type)+'">'+esc(nodeIcon(n))+'</span>'
      + '<span class="n-type">'+esc(typeLabel(n.type))+'</span><span class="n-spacer"></span>'
      + '<span class="n-dot"></span></div>'
      + '<div class="n-title">'+esc(n.title || n.id)+'</div>'
      + '<div class="n-sub">'+esc(nodeSub(n))+'</div>'
      + (n.type!=='start' && !S.readonly ? '<div class="n-port in" data-port="in" data-node="'+esc(n.id)+'" title="输入">+</div>' : '')
      + (n.type!=='end' && !S.readonly ? '<div class="n-port out" data-port="out" data-node="'+esc(n.id)+'" title="从这里连线">+</div>' : '')
      + '</div>';
  }).join('');

  renderEdgesOnly();

  bindCanvasEvents();
  $('zoomVal').textContent = Math.round(S.scale*100)+'%';
  renderFooter();
}
function renderReadonlyBar(){
  const bar = $('roBar');
  if(!bar) return;
  if(S.view !== 'designer' || !S.readonly){ bar.hidden = true; return; }
  let html = '<span><b>查看已发布版本 '+esc(S.scope)+'（只读）</b>：已发布内容不可原地修改；'
    + '要修改请返回目录用「继续编辑」或「另起草稿」。';
  if(!S.layoutSnapshot){
    html += '<br>该版本没有布局快照：已按该版本节点自动排布，<b>不还原历史坐标</b>。';
  }
  html += '</span>';
  bar.className = 'ro-bar info';
  bar.innerHTML = html;
  bar.hidden = false;
}
function renderFooter(){
  const gaps = S.flow.nodes.filter(n=>n.unresolved && n.type==='capability');
  const errs = (S.validation && S.validation.errors) || [];
  const uns = (S.validation && S.validation.executionUnsupported) || [];
  $('stText').textContent = errs.length ? ('校验未通过：'+errs.length+' 处') : (S.validation ? '校验通过' : '未校验');
  $('stDot').className = 'st-dot' + (errs.length ? ' err' : (S.validation ? ' ok' : ''));
  $('stGap').hidden = !gaps.length;
  if(gaps.length) $('stGapText').textContent = '能力缺口 '+gaps.length+' 个（未解决不得发布）';
  $('stRight').textContent = S.flow.nodes.length+' 个节点 · '+S.flow.edges.length+' 条连线'
    + (uns.length ? ' · '+uns.length+' 个节点尚无执行支持' : '');
  $('wfNameText').textContent = S.flow.name || '（未命名流程）';
  $('wfVer').textContent = S.scope === 'draft' ? ('草稿 v'+(S.flow.version||'—')) : S.scope;
  $('wfStatus').textContent = S.readonly ? '只读' : ('草稿' + (S.dirty ? ' · 未保存' : ''));
  $('saveBtn').disabled = !canEdit();
  renderReadonlyBar();
}

/* ---------- 画布交互：拖动 / 选择 / 加号连线 / 删除 ---------- */
function bindCanvasEvents(){
  const box = $('nodes');
  box.querySelectorAll('.node').forEach(el=>{
    const id = el.dataset.node;
    el.addEventListener('pointerdown', (ev)=>{
      if(ev.target.dataset && ev.target.dataset.port) return;
      if(S.connectFrom) return;
      if(!canEdit()) return;
      startNodeDrag(ev, id, el);
    });
    el.addEventListener('click', (ev)=>{
      if(ev.target.dataset && ev.target.dataset.port) return;
      if(el.__moved) { el.__moved = false; return; }
      if(S.connectFrom){ addEdge(S.connectFrom, id); return; }
      S.selectedNode = id; S.selectedEdge = null;
      renderCanvas(); renderProps();
    });
    el.addEventListener('dblclick', (ev)=>{
      if(ev.target.dataset && ev.target.dataset.port) return;
      S.selectedNode = id; renderCanvas(); renderProps();
      const pb = $('props').querySelector('.props-body');
      if(pb) pb.scrollTop = 0;
    });
  });
  box.querySelectorAll('.n-port.out').forEach(p=>{
    p.addEventListener('click', (ev)=>{
      ev.stopPropagation();
      if(!canEdit()){ toast('只读查看，不能连线','warn'); return; }
      S.connectFrom = p.dataset.node;
      renderCanvas();
      $('tbLabel').textContent = '已从 '+p.dataset.node+' 发起连线：点击目标节点完成，或点「取消连线」';
      toast('已选择起点 '+p.dataset.node+'，请点击目标节点', 'ok');
    });
  });
  $('edges').querySelectorAll('[data-edge]').forEach(p=>{
    p.addEventListener('click', ()=>{
      S.selectedEdge = parseInt(p.dataset.edge,10);
      S.selectedNode = null;
      renderCanvas(); renderProps();
    });
  });
}
function startNodeDrag(ev, id, el){
  const startX = ev.clientX, startY = ev.clientY;
  const p0 = nodePos(id);
  let moved = false;
  const move = (e)=>{
    const dx = (e.clientX - startX)/S.scale, dy = (e.clientY - startY)/S.scale;
    if(!moved && Math.abs(dx)+Math.abs(dy) < 3) return;
    if(!moved){ pushHistory(); moved = true; el.__moved = true; }
    S.layout[id] = { x: Math.max(0, Math.round(p0.x+dx)), y: Math.max(0, Math.round(p0.y+dy)) };
    el.style.left = S.layout[id].x+'px';
    el.style.top = S.layout[id].y+'px';
    renderEdgesOnly();
  };
  const up = ()=>{
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if(moved){ renderCanvas(); renderProps(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
function renderEdgesOnly(){
  const map = {};
  S.flow.nodes.forEach(n=>{ map[n.id] = nodePos(n.id); });
  const bad = badNodes();
  let svg = '<defs>'
    + '<marker id="ar" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5.6" markerHeight="5.6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="#b6c8e1"/></marker>'
    + '<marker id="ar-sel" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5.6" markerHeight="5.6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="#2f6fed"/></marker>'
    + '<marker id="ar-bad" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5.6" markerHeight="5.6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="#c93b3b"/></marker>'
    + '</defs>';
  S.flow.edges.forEach((e,i)=>{
    const a = map[e.from], b = map[e.to];
    if(!a||!b) return;
    const p = edgePath(a,b);
    const isBad = bad.has(e.from) || bad.has(e.to);
    const sel = S.selectedEdge === i;
    const cls = 'edge' + (isBad?' bad':'') + (sel?' sel':'');
    const mk = isBad ? 'url(#ar-bad)' : (sel ? 'url(#ar-sel)' : 'url(#ar)');
    svg += '<path class="'+cls+'" data-edge="'+i+'" d="'+p.d+'" marker-end="'+mk+'"/>';
    if(e.condition){
      svg += '<text class="edge-label" x="'+(p.x1+(p.x2-p.x1)*0.5)+'" y="'+(p.y1+(p.y2-p.y1)*0.5 - 6)+'" text-anchor="middle">'+esc(e.condition)+'</text>';
    }
  });
  $('edges').innerHTML = svg;
}

/* 局部更新单个节点 DOM（不重建 #nodes）。
   属性面板里的输入框在失焦时触发 change；若此时整块重绘画布，
   正在被点击的端口/节点会被销毁，浏览器就不会派发 click —— 首次点击被吞掉。
   因此文本类字段一律走局部更新。 */
function patchNodeDom(id){
  const n = S.flow.nodes.find(x=>x.id===id);
  const el = document.querySelector('#nodes .node[data-node="'+CSS.escape(id)+'"]');
  if(!n || !el) return;
  const isGap = !!n.unresolved && n.type==='capability';
  const bad = badNodes();
  const cls = ['node'];
  if(S.selectedNode===n.id) cls.push('selected');
  if(bad.has(n.id)) cls.push('bad');
  if(isGap) cls.push('gap');
  if(S.readonly) cls.push('readonly');
  el.className = cls.join(' ');
  const ico = el.querySelector('.n-ico');
  if(ico){ ico.className = 'n-ico ' + (isGap?'gap':n.type); ico.textContent = nodeIcon(n); }
  const ty = el.querySelector('.n-type'); if(ty) ty.textContent = typeLabel(n.type);
  const ti = el.querySelector('.n-title'); if(ti) ti.textContent = n.title || n.id;
  const sb = el.querySelector('.n-sub'); if(sb) sb.textContent = nodeSub(n);
}

/* ---------- 拖入画布 ---------- */
function bindCanvasDrop(){
  const scroll = $('canvasScroll');
  scroll.addEventListener('dragover', (e)=>{ e.preventDefault(); e.dataTransfer.dropEffect='copy'; });
  scroll.addEventListener('drop', (e)=>{
    e.preventDefault();
    if(!canEdit()){ toast('只读查看，不能添加节点','warn'); return; }
    let data;
    try { data = JSON.parse(e.dataTransfer.getData('text/plain')); } catch(err){ return; }
    const g = libGroups()[data.g];
    const it = g && g.items[data.idx];
    if(!it) return;
    if(it.key==='cap' && !it.usable){ toast('该能力当前不可用，不能加入画布', 'warn'); return; }
    const rect = $('canvasInner').getBoundingClientRect();
    const pos = {
      x: Math.max(0, Math.round((e.clientX - rect.left)/S.scale - NODE_W/2)),
      y: Math.max(0, Math.round((e.clientY - rect.top)/S.scale - NODE_H/2)),
    };
    addNode(it, pos);
  });
}

/* ---------- 目标版本定义（调用子流程契约映射用） ---------- */
async function targetDef(flowId, version){
  if(!flowId || !version) return null;
  const k = flowId + '@v' + version;
  if(S.targetDefs[k]) return S.targetDefs[k];
  try {
    const d = await api('/api/flows/'+enc(flowId)+'/published/'+enc(version));
    S.targetDefs[k] = d;
    return d;
  } catch(e){ return null; }
}
function nodeContract(def, which){
  // which: 'inputs'（开始节点声明的输入契约）或 'outputs'（结束节点声明的输出契约）
  if(!def || !def.nodes) return [];
  const t = which === 'inputs' ? 'start' : 'end';
  const n = def.nodes.find(x=>x && x.type===t);
  const arr = n && n[which];
  return Array.isArray(arr) ? arr.filter(x=>x && x.name) : [];
}

/* ---------- 属性面板（按能力契约 / 子流程契约配置） ---------- */
function capOf(n){
  if(!n || n.type!=='capability') return null;
  return S.capabilities.find(c=>c.capabilityId===n.capabilityId) || null;
}
function capInputs(c){ if(!c) return {}; return (c.paramSchema || {}).properties || {}; }
function capRequired(c){ if(!c) return []; return (c.paramSchema || {}).required || []; }
function capOutputs(c){ if(!c) return {}; return (c.outputSchema || {}).properties || {}; }
function missingMaps(n){
  const c = capOf(n);
  if(!c) return [];
  const req = capRequired(c);
  const pm = n.paramMap || {};
  return req.filter(k=>!pm[k] || !String(pm[k]).trim());
}
function upstreamVars(){
  const out = [];
  S.flow.nodes.forEach(n=>{
    if(n.type==='start'){ out.push({ path:'$.start.<参数名>', label:'运行输入（start）' }); return; }
    if(n.type==='capability'){
      const c = capOf(n);
      Object.keys(capOutputs(c)).forEach(k=> out.push({ path:'$.'+n.id+'.'+k, label:(n.title||n.id)+' · '+k }));
    }
    if(n.type==='human_task'){
      (n.outputs||[]).forEach(o=> out.push({ path:'$.'+n.id+'.'+o.name, label:(n.title||n.id)+' · '+o.name }));
    }
    if(n.type==='subflow'){
      const def = n.targetFlowId && n.targetVersion
        ? S.targetDefs[n.targetFlowId+'@v'+n.targetVersion] : null;
      nodeContract(def, 'outputs').forEach(o=> out.push({ path:'$.'+n.id+'.'+o.name, label:(n.title||n.id)+' · '+o.name }));
    }
  });
  return out;
}
function subflowTargets(){
  // 可引用：已有当前发布版本、且不是自己
  return S.flows.filter(f=>f.published && f.flowId !== S.flow.flowId);
}
function renderProps(){
  const box = $('props');
  if(!S.flow){ box.innerHTML=''; return; }
  const dis = S.readonly ? ' disabled' : '';
  if(S.selectedEdge !== null && S.selectedEdge !== undefined && S.flow.edges[S.selectedEdge]){
    const e = S.flow.edges[S.selectedEdge];
    box.innerHTML = '<div class="props-head"><div class="props-title"><span class="n-ico capability">ED</span>'
      + '<span class="t">连线</span></div><div class="props-sub">'+esc(e.from)+' → '+esc(e.to)+'</div></div>'
      + '<div class="props-body">'
      + '<div class="field"><label>条件（可选）</label>'
      + '<input id="edgeCond" class="mono" value="'+esc(e.condition||'')+'" placeholder="留空表示无条件"'+dis+'>'
      + '<div class="hint">形如 <code>$.n1.total_qty &gt; 0</code>。非法条件在运行期会被阻断，不会默认放行。</div></div>'
      + (S.readonly ? '' : '<button class="btn danger" id="delEdgeBtn">删除这条连线</button>')
      + '</div>';
    if(!S.readonly){
      $('edgeCond').onchange = (ev)=>{ pushHistory(); e.condition = ev.target.value.trim(); renderEdgesOnly(); };
      $('delEdgeBtn').onclick = ()=> removeEdge(S.selectedEdge);
    }
    return;
  }
  const n = S.flow.nodes.find(x=>x.id===S.selectedNode);
  if(!n){
    box.innerHTML = '<div class="props-head"><div class="props-title"><span class="n-ico capability">FL</span>'
      + '<span class="t">'+esc(S.flow.name || '（未命名流程）')+'</span></div>'
      + '<div class="props-sub">'+esc(S.flow.flowId)+' · '+(S.scope==='draft'?('草稿 v'+esc(S.flow.version||'—')):esc(S.scope))+'</div></div>'
      + '<div class="props-body">'
      + '<div class="field"><label>流程名称</label><input id="fName" value="'+esc(S.flow.name||'')+'" placeholder="由用户填写"'+dis+'></div>'
      + '<div class="field"><label>用途说明</label><textarea id="fPurpose" placeholder="这个流程用来做什么"'+dis+'>'+esc(S.flow.purpose||'')+'</textarea></div>'
      + '<div class="field"><label>业务目标（可选）</label><input id="fGoal" value="'+esc(S.flow.goal||'')+'" placeholder="用于区分流程结束与目标完成"'+dis+'></div>'
      + '<div class="row2"><div class="field"><label>预算上限</label><input id="fBudget" type="number" min="0" value="'+esc((S.flow.budget||{}).maxAmount||0)+'"'+dis+'></div>'
      + '<div class="field"><label>轮次</label><input id="fRounds" type="number" min="1" value="'+esc((S.flow.budget||{}).maxRounds||1)+'"'+dis+'></div></div>'
      + renderSourceContext()
      + '<div class="note info">未选中节点时显示流程属性。点击画布节点可按契约配置输入、输出与上游变量映射。</div>'
      + '</div>';
    if(!S.readonly){
      $('fName').onchange = (e)=>{ pushHistory(); S.flow.name = e.target.value.trim(); renderFooter(); renderCrumb(); };
      $('fPurpose').onchange = (e)=>{ pushHistory(); S.flow.purpose = e.target.value.trim(); renderFooter(); };
      $('fGoal').onchange = (e)=>{ pushHistory(); S.flow.goal = e.target.value.trim(); };
      $('fBudget').onchange = (e)=>{ pushHistory(); S.flow.budget.maxAmount = Number(e.target.value)||0; };
      $('fRounds').onchange = (e)=>{ pushHistory(); S.flow.budget.maxRounds = Number(e.target.value)||1; };
      bindSourceContext();
    }
    return;
  }

  const c = capOf(n);
  const isCap = n.type === 'capability';
  let body = '';

  body += '<div class="field"><label>节点名称</label><input id="nTitle" value="'+esc(n.title||'')+'"'+dis+'></div>';

  if(isCap){
    body += '<div class="field"><label>能力 <span class="req">来自已登记目录</span></label>'
      + '<div class="input mono">'+esc(n.capabilityId||'—')+(n.capabilityVersion?(' · '+esc(n.capabilityVersion)):'')+'</div>'
      + (c ? '<div class="hint">'+esc(c.description||'')+'</div>'
           : '<div class="err">该能力当前不在目录中（可能已停用或未登记）。发布前必须处理，不能假装可执行。</div>')
      + '</div>';
    if(n.unresolved){
      body += '<div class="note err"><b>能力缺口未解决</b><br>'+esc(n.gapReason||'未匹配到可用能力')
        + '<br>可选：登记新能力 / 改为人工处理 / 调整目标。未解决前不能发布。</div>';
    }
    const props = capInputs(c);
    const req = capRequired(c);
    const pm = n.paramMap || {};
    const keys = Object.keys(props);
    body += '<div class="sec-title" style="margin-top:2px">输入映射<span class="cnt">'+keys.length+'</span>'
      + (req.length ? '<span class="req-tip">* 为契约必填</span>' : '')+'</div>';
    if(!c){
      body += '<div class="note warn">能力卡不可用，无法按契约渲染输入项。可先手工填写映射，或先解决能力缺口。</div>';
      Object.keys(pm).forEach(k=>{
        body += '<div class="map-row"><div class="mk">'+esc(k)+'</div><input data-map="'+esc(k)+'" value="'+esc(pm[k]||'')+'"'+dis+'></div>';
      });
      if(!S.readonly) body += '<button class="btn sm" id="addMapBtn">+ 手工添加映射项</button>';
    } else if(!keys.length){
      body += '<div class="note info">该能力契约未声明输入参数。</div>';
    } else {
      keys.forEach(k=>{
        const isReq = req.indexOf(k) >= 0;
        const val = pm[k] || '';
        const isMiss = isReq && !String(val).trim();
        body += '<div class="map-row"><div class="mk" title="'+esc(k)+'">'+esc(k)+(isReq?' <span class="req" title="契约必填">*</span>':'')+'</div>'
          + '<input data-map="'+esc(k)+'" class="'+(isMiss?'missing':'')+'" value="'+esc(val)+'" placeholder="$.start.'+esc(k)+'"'+dis+'></div>';
      });
    }
    body += '<div class="field"><div class="hint">可用上游变量：'+upstreamVars().map(v=>'<span class="var-chip" data-var="'+esc(v.path)+'">'+esc(v.label)+'</span>').join('')+'</div></div>';
    const outs = capOutputs(c);
    const okeys = Object.keys(outs);
    body += '<div class="sec-title">输出（契约声明）<span class="cnt">'+okeys.length+'</span></div>';
    if(!okeys.length){
      body += '<div class="note info">该能力未声明输出字段。</div>';
    } else {
      body += '<div>'+okeys.map(k=>'<span class="var-chip">'+esc(k)+'</span>').join('')+'</div>';
    }
  }

  if(n.type === 'subflow'){
    body += '<div class="note warn"><b>本版尚无执行支持</b>：调用子流程节点可以设计、保存、关闭重开；'
      + '含该节点的流程<b>发布与试运行会被明确阻断</b>，不会跳过节点报成功。</div>';
    const targets = subflowTargets();
    body += '<div class="field"><label>目标流程 <span class="req">必填 · 只能选已发布</span></label>'
      + '<select id="sfTarget"'+dis+'>'
      + '<option value="">（请选择）</option>'
      + targets.map(t=>'<option value="'+esc(t.flowId)+'"'+(n.targetFlowId===t.flowId?' selected':'')+'>'
          + esc((t.name||t.flowId)+'（'+t.flowId+'）· 当前发布 v'+t.published.version)+'</option>').join('')
      + '</select>';
    if(!targets.length){
      body += '<div class="hint">当前没有可引用的已发布流程（不含本流程）。</div>';
    }
    body += '</div>';
    const tcard = n.targetFlowId ? cardOf(n.targetFlowId) : null;
    const vers = tcard && tcard.versions ? tcard.versions.filter(v=>v.status==='published') : [];
    body += '<div class="field"><label>锁定版本 <span class="req">必填 · 不自动升级</span></label>'
      + '<select id="sfVersion"'+(dis || !n.targetFlowId ? ' disabled' : '')+'>'
      + '<option value="">（请选择）</option>'
      + vers.map(v=>'<option value="'+esc(v.version)+'"'+(String(n.targetVersion)===String(v.version)?' selected':'')+'>'
          + 'v'+esc(v.version)+(tcard && tcard.published && tcard.published.version===v.version ? '（当前发布）' : '（已被替代）')+'</option>').join('')
      + '</select>'
      + '<div class="hint">新建引用默认使用目标当前发布版；已有引用保持原锁定版本，发布新版不会自动迁移。</div></div>';
    body += '<div class="field"><label>调用模式</label><select id="sfMode"'+dis+'>'
      + '<option value="wait"'+(n.callMode!=='detached'?' selected':'')+'>等待完成</option>'
      + '<option value="detached"'+(n.callMode==='detached'?' selected':'')+'>独立执行</option>'
      + '</select><div class="hint">等待完成：按子流程终态与输出继续；独立执行：只返回启动回执与实例引用。</div></div>';
    body += '<div id="sfContract"></div>';
    if(n.targetFlowId && n.targetVersion){
      body += '<div style="margin-top:6px"><button class="btn sm" id="sfOpen">打开该版本并查看</button></div>';
    }
  }

  if(n.type === 'start' || n.type === 'end'){
    // 开始/结束节点声明流程契约：调用方据此做「契约映射」，不声明则调用方无可映射字段。
    const kind = n.type === 'start' ? 'inputs' : 'outputs';
    const arr = Array.isArray(n[kind]) ? n[kind] : [];
    body += '<div class="sec-title">'
      + (kind === 'inputs' ? '输入契约（本流程被调用时的入参）' : '输出契约（供调用方使用）')
      + '<span class="cnt">'+arr.length+'</span></div>';
    body += '<div class="note info">'
      + (kind === 'inputs'
          ? '声明后，调用本流程的「调用子流程」节点可按这些字段做契约映射。'
          : '声明后，调用本流程的节点可在下游使用这些输出。')
      + '不声明也可以保存；未声明时调用方看不到可映射字段。</div>';
    body += '<div id="cFields">'+ arr.map((f,i)=>
        '<div class="cf-row">'
        + '<input data-cf="name" data-ci="'+i+'" value="'+esc(f.name||'')+'" placeholder="字段名"'+dis+'>'
        + '<select data-cf="type" data-ci="'+i+'"'+dis+'>'
        + ['string','number','integer','boolean'].map(t=>'<option value="'+t+'"'+(f.type===t?' selected':'')+'>'+t+'</option>').join('')
        + '</select>'
        + '<label class="cf-req"><input type="checkbox" data-cf="required" data-ci="'+i+'"'+(f.required?' checked':'')+dis+'>必填</label>'
        + '</div>').join('') + '</div>';
    if(!S.readonly) body += '<button class="btn sm" id="addCField">+ 添加字段</button>';
  }

  if(n.type === 'human_gate'){
    body += '<div class="note info">人工审批：由人做批准/拒绝决定。与「人工处理」不同，审批不提交业务结果。</div>'
      + '<div class="field"><label>审批模式</label><select id="gMode"'+dis+'>'
      + '<option value="approve_reject"'+((n.gate&&n.gate.mode)==='approve_reject'?' selected':'')+'>批准 / 拒绝</option>'
      + '<option value="acknowledge"'+((n.gate&&n.gate.mode)==='acknowledge'?' selected':'')+'>仅知会</option>'
      + '</select></div>'
      + '<div class="field"><label>绑定字段</label><input id="gBind" class="mono" value="'+esc((n.gate&&n.gate.bindTo)||'candidate.digest')+'"'+dis+'></div>';
  }
  if(n.type === 'human_task'){
    body += '<div class="note info">人工处理：由人实际完成业务并提交结构化结果。</div>'
      + '<div class="field"><label>任务说明 <span class="req">必填</span></label>'
      + '<textarea id="tInstr" placeholder="说明人工需要完成的具体业务工作"'+dis+'>'+esc(n.instruction||'')+'</textarea></div>'
      + '<div class="sec-title">结果字段<span class="cnt">'+((n.outputs||[]).length)+'</span></div>'
      + '<div id="tOutputs">'+ (n.outputs||[]).map((o,i)=>
          '<div class="map-row"><div class="mk" title="'+esc(o.name)+'">'+esc(o.name)+(o.required?' <span class="req">*</span>':'')+'</div>'
          + '<input data-out="'+i+'" value="'+esc(o.description||'')+'" placeholder="字段说明"'+dis+'></div>').join('')
        + '</div>'
      + (S.readonly ? '' : '<button class="btn sm" id="addOutBtn">+ 添加结果字段</button>');
  }

  if(n.type === 'judge_request'){
    const j = n.judge || (n.judge = { providerId:'audit-standin@v1', subjectPath:'', versionField:'version' });
    const js = S.judgeStatus || null;
    const jnote = js
      ? (js.reachable
          ? '<div class="note info"><b>审计替身在线（只返回意见）</b>：端点 '+esc(js.endpoint)+'。'
            + '判断节点只发请求判断并等待回执；不能启动策略/流程/修复，修复由本流程后续修复节点由原运行实例驱动（最多一次）。</div>'
          : '<div class="note warn"><b>判断提供方未连接</b>：'+esc(js.note||'不可达')
            + '<br>运行时会在请求判断节点明确阻断（不默认放行）。</div>')
      : '<div class="note info">判断节点只发请求判断并等待回执；判断只返回意见，不能启动策略/流程/修复。</div>';
    body += jnote
      + '<div class="field"><label>判断提供方 <span class="req">必填</span></label>'
      + '<input id="jProvider" class="mono" value="'+esc(j.providerId||'')+'" placeholder="audit-standin@v1"'+dis+'></div>'
      + '<div class="field"><label>判断对象 <span class="req">必填</span></label>'
      + '<input id="jSubject" class="mono" value="'+esc(j.subjectPath||'')+'" placeholder="$.start.draft"'+dis+'>'
      + '<div class="hint">判断对象必须是带版本字段的草稿对象。可用上游变量：'
      + upstreamVars().map(v=>'<span class="var-chip" data-jvar="'+esc(v.path)+'">'+esc(v.label)+'</span>').join('')
      + '</div></div>'
      + '<div class="field"><label>版本字段</label>'
      + '<input id="jVerField" class="mono" value="'+esc(j.versionField||'version')+'" placeholder="version"'+dis+'>'
      + '<div class="hint">判断回执必须绑定同一版本；旧版本回执迟到会被拒绝，不改变当前等待。</div></div>';
  }

  body += '<div class="field"><label>节点条件（可选）</label><input id="nCond" class="mono" value="'+esc(n.condition||'')+'" placeholder="留空表示无条件"'+dis+'></div>';

  const supportsRetry = !!(c && c.guarantees && c.guarantees.idempotent);
  body += '<details class="adv"><summary>高级设置</summary><div class="adv-body">'
    + '<div class="field"><label>是否必要步骤</label><select id="nReq"'+dis+'>'
    + '<option value="true"'+(n.required===false?'':' selected')+'>必要</option>'
    + '<option value="false"'+(n.required===false?' selected':'')+'>可选</option></select>'
    + (n.required===false ? '<div class="hint">可选步骤被省略时须填写依据。</div>' : '')
    + '</div>'
    + (n.required===false ? '<div class="field"><label>省略依据</label><input id="nOptReason" value="'+esc(n.optionalReason||'')+'"'+dis+'></div>' : '')
    + '<div class="note info">超时与重试：当前能力契约'
    + (supportsRetry ? '声明幂等，可安全重试' : '未声明幂等，平台不代为设置重试')
    + '。本版不在此伪造未支持的运行参数。</div>'
    + '</div></details>';

  if(!S.readonly) body += '<button class="btn danger" id="delNodeBtn">删除节点</button>';

  box.innerHTML = '<div class="props-head"><div class="props-title">'
    + '<span class="n-ico '+esc(n.unresolved?'gap':n.type)+'">'+esc(nodeIcon(n))+'</span>'
    + '<span class="t">'+esc(n.title || n.id)+'</span></div>'
    + '<div class="props-sub">'+esc(typeLabel(n.type))+' · 节点 '+esc(n.id)+'</div>'
    + '<div class="props-tabs"><button class="ptab active">配置</button></div></div>'
    + '<div class="props-body">'+body+'</div>';

  const t = $('nTitle'); if(t && !S.readonly) t.onchange = (e)=>{ pushHistory(); n.title = e.target.value.trim(); patchNodeDom(n.id); renderFooter(); };
  const nc = $('nCond'); if(nc && !S.readonly) nc.onchange = (e)=>{ pushHistory(); n.condition = e.target.value.trim(); patchNodeDom(n.id); renderEdgesOnly(); };
  const reqSel = $('nReq');
  if(reqSel && !S.readonly) reqSel.onchange = (e)=>{
    pushHistory();
    n.required = (e.target.value === 'true');
    patchNodeDom(n.id); renderProps();
  };
  const optReason = $('nOptReason');
  if(optReason && !S.readonly) optReason.onchange = (e)=>{ pushHistory(); n.optionalReason = e.target.value.trim(); };
  box.querySelectorAll('[data-map]').forEach(inp=>{
    if(S.readonly) return;
    inp.onchange = ()=>{
      pushHistory();
      const k = inp.dataset.map;
      const v = inp.value.trim();
      n.paramMap = n.paramMap || {};
      if(v) n.paramMap[k] = v; else delete n.paramMap[k];
      // 局部更新：失焦触发的 change 不能重建画布与属性面板，否则会吞掉下一次点击
      patchNodeDom(n.id); renderFooter();
      const req = capRequired(c);
      inp.classList.toggle('missing', req.indexOf(k) >= 0 && !v);
    };
  });
  box.querySelectorAll('[data-var]').forEach(chip=>{
    chip.onclick = ()=>{
      if(!canEdit()){ toast('只读查看，不能修改映射','warn'); return; }
      const cur = document.activeElement;
      const path = chip.dataset.var.replace('<参数名>', '');
      if(cur && cur.dataset && cur.dataset.map){
        pushHistory();
        const k = cur.dataset.map;
        const val = cur.value.trim() ? (cur.value.trim() + path.replace('$.start','')) : path;
        n.paramMap = n.paramMap || {};
        n.paramMap[k] = val;
        cur.value = val;
        const req = capRequired(c);
        cur.classList.toggle('missing', req.indexOf(k) >= 0 && !val);
        patchNodeDom(n.id); renderFooter();
      } else {
        toast('先点一下要填的映射输入框，再点变量插入', 'warn');
      }
    };
  });
  // 开始 / 结束节点的流程契约字段
  const cFields = $('cFields');
  if(cFields && !S.readonly && (n.type === 'start' || n.type === 'end')){
    const kind = n.type === 'start' ? 'inputs' : 'outputs';
    cFields.querySelectorAll('[data-cf]').forEach(el=>{
      el.onchange = ()=>{
        pushHistory();
        const i = parseInt(el.dataset.ci, 10);
        const arr = Array.isArray(n[kind]) ? n[kind] : (n[kind] = []);
        const f = arr[i] || (arr[i] = { name:'', type:'string', required:false });
        if(el.dataset.cf === 'name') f.name = el.value.trim();
        else if(el.dataset.cf === 'type') f.type = el.value;
        else f.required = !!el.checked;
      };
    });
    const addCF = $('addCField');
    if(addCF) addCF.onclick = ()=>{
      pushHistory();
      const arr = Array.isArray(n[kind]) ? n[kind] : (n[kind] = []);
      arr.push({ name:'', type:'string', required:false });
      renderProps();
    };
  }
  const addMapBtn = $('addMapBtn');  if(addMapBtn) addMapBtn.onclick = ()=>{
    openModal('添加映射项','手工添加一个参数映射（能力卡不可用时使用）',
      '<div class="field"><label>参数名</label><input id="mkName" class="mono" placeholder="参数名"></div>'
      + '<div class="field"><label>取值路径</label><input id="mkVal" class="mono" placeholder="$.start.xxx"></div>',
      '<button class="btn" id="mCancel">取消</button><button class="btn accent" id="mOk">添加</button>');
    $('mCancel').onclick = closeModal;
    $('mOk').onclick = ()=>{
      const k = $('mkName').value.trim(), v = $('mkVal').value.trim();
      if(!k || !v){ toast('参数名与取值路径都不能为空','warn'); return; }
      pushHistory();
      n.paramMap = n.paramMap || {}; n.paramMap[k] = v;
      closeModal(); renderCanvas(); renderProps();
    };
  };
  const gMode = $('gMode');
  if(gMode && !S.readonly) gMode.onchange = (e)=>{ pushHistory(); n.gate = n.gate||{}; n.gate.mode = e.target.value; patchNodeDom(n.id); };
  const gBind = $('gBind');
  if(gBind && !S.readonly) gBind.onchange = (e)=>{ pushHistory(); n.gate = n.gate||{}; n.gate.bindTo = e.target.value.trim(); };
  const jProv = $('jProvider');
  if(jProv && !S.readonly) jProv.onchange = (e)=>{ pushHistory(); n.judge = n.judge||{}; n.judge.providerId = e.target.value.trim(); patchNodeDom(n.id); };
  const jSubj = $('jSubject');
  if(jSubj && !S.readonly) jSubj.onchange = (e)=>{ pushHistory(); n.judge = n.judge||{}; n.judge.subjectPath = e.target.value.trim(); patchNodeDom(n.id); };
  const jVer = $('jVerField');
  if(jVer && !S.readonly) jVer.onchange = (e)=>{ pushHistory(); n.judge = n.judge||{}; n.judge.versionField = e.target.value.trim()||'version'; };
  box.querySelectorAll('[data-jvar]').forEach(chip=>{
    chip.onclick = ()=>{
      if(!canEdit()){ toast('只读查看，不能修改映射','warn'); return; }
      const inp = $('jSubject'); if(!inp) return;
      const p = chip.dataset.jvar.replace('<参数名>', '');
      inp.value = p; inp.focus();
      toast('已填入判断对象路径：'+p+'（请按实际草稿对象补全字段名）','ok');
    };
  });
  const tInstr = $('tInstr');
  if(tInstr && !S.readonly) tInstr.onchange = (e)=>{ pushHistory(); n.instruction = e.target.value; };
  box.querySelectorAll('[data-out]').forEach(inp=>{
    if(S.readonly) return;
    inp.onchange = ()=>{
      pushHistory();
      const i = parseInt(inp.dataset.out,10);
      if(n.outputs && n.outputs[i]) n.outputs[i].description = inp.value.trim();
    };
  });
  const addOutBtn = $('addOutBtn');
  if(addOutBtn) addOutBtn.onclick = ()=>{
    openModal('添加结果字段','人工处理节点需要提交的结构化字段',
      '<div class="field"><label>字段名 <span class="req">必填</span></label><input id="oName" class="mono" placeholder="例如 result"></div>'
      + '<div class="field"><label>类型</label><select id="oType">'
      + '<option value="string">string</option><option value="number">number</option>'
      + '<option value="integer">integer</option><option value="boolean">boolean</option></select></div>'
      + '<div class="field"><label>是否必填</label><select id="oReq"><option value="true">必填</option><option value="false">选填</option></select></div>'
      + '<div class="field"><label>说明</label><input id="oDesc" placeholder="字段含义"></div>',
      '<button class="btn" id="mCancel">取消</button><button class="btn accent" id="mOk">添加</button>');
    $('mCancel').onclick = closeModal;
    $('mOk').onclick = ()=>{
      const name = $('oName').value.trim();
      if(!name){ toast('字段名必填','warn'); return; }
      pushHistory();
      n.outputs = n.outputs || [];
      n.outputs.push({ name, type:$('oType').value, required: $('oReq').value==='true', description:$('oDesc').value.trim() });
      closeModal(); renderCanvas(); renderProps();
    };
  };
  const delBtn = $('delNodeBtn');
  if(delBtn) delBtn.onclick = ()=> removeNode(n.id);

  if(n.type === 'subflow') bindSubflowProps(n);
}

/* 调用子流程：目标 / 锁定版本 / 模式 / 契约映射 */
async function bindSubflowProps(n){
  const tSel = $('sfTarget'), vSel = $('sfVersion'), mSel = $('sfMode');
  if(tSel && !S.readonly){
    tSel.onchange = ()=>{
      pushHistory();
      n.targetFlowId = tSel.value || '';
      // 新建引用默认使用目标当前发布版
      const card = n.targetFlowId ? cardOf(n.targetFlowId) : null;
      n.targetVersion = (card && card.published) ? card.published.version : null;
      S.targetDefs = {};
      patchNodeDom(n.id); renderProps();
    };
  }
  if(vSel && !S.readonly){
    vSel.onchange = ()=>{
      pushHistory();
      n.targetVersion = vSel.value ? parseInt(vSel.value,10) : null;
      S.targetDefs = {};
      patchNodeDom(n.id); renderProps();
    };
  }
  if(mSel && !S.readonly){
    mSel.onchange = ()=>{ pushHistory(); n.callMode = mSel.value; patchNodeDom(n.id); };
  }
  const openBtn = $('sfOpen');
  if(openBtn){
    openBtn.onclick = ()=> drillInto(n.targetFlowId, 'v'+n.targetVersion, '');
  }
  const box = $('sfContract');
  if(!box) return;
  if(!n.targetFlowId || !n.targetVersion){
    box.innerHTML = '<div class="note info">选择目标流程并锁定版本后，按该版本声明的契约展示可用映射。</div>';
    return;
  }
  const def = await targetDef(n.targetFlowId, n.targetVersion);
  if(!def){
    box.innerHTML = '<div class="note err">读不到 '+esc(n.targetFlowId)+'@v'+esc(n.targetVersion)
      + '（不自动回退到草稿或其他版本）。请重新选择版本。</div>';
    return;
  }
  const ins = nodeContract(def, 'inputs');
  const outs = nodeContract(def, 'outputs');
  const pm = n.paramMap || {};
  let html = '<div class="sec-title">契约映射（按 '+esc(n.targetFlowId)+'@v'+esc(n.targetVersion)+' 声明）'
    + '<span class="cnt">'+ins.length+'</span></div>';
  if(!ins.length){
    html += '<div class="note info">该版本没有声明输入契约。可手工添加映射项，或在目标流程的开始节点声明输入契约。</div>';
  } else {
    ins.forEach(f=>{
      const isReq = !!f.required;
      const val = pm[f.name] || '';
      const isMiss = isReq && !String(val).trim();
      html += '<div class="map-row"><div class="mk" title="'+esc(f.name)+'">'+esc(f.name)
        + (isReq?' <span class="req" title="契约必填">*</span>':'')+'</div>'
        + '<input data-map="'+esc(f.name)+'" class="'+(isMiss?'missing':'')+'" value="'+esc(val)+'" placeholder="$.start.'+esc(f.name)+'"'
        + (S.readonly?' disabled':'')+'></div>';
    });
  }
  html += '<div class="field"><div class="hint">可用上游变量：'+upstreamVars().map(v=>'<span class="var-chip" data-var="'+esc(v.path)+'">'+esc(v.label)+'</span>').join('')+'</div></div>';
  html += '<div class="sec-title">下游可用输出<span class="cnt">'+outs.length+'</span></div>';
  if(!outs.length){
    html += '<div class="note info">该版本没有声明输出契约；本版无执行支持，暂不提供下游变量。</div>';
  } else {
    html += '<div>'+outs.map(o=>'<span class="var-chip">'+esc(o.name)+'</span>').join('')+'</div>';
  }
  box.innerHTML = html;
  box.querySelectorAll('[data-map]').forEach(inp=>{
    if(S.readonly) return;
    inp.onchange = ()=>{
      pushHistory();
      const k = inp.dataset.map;
      const v = inp.value.trim();
      n.paramMap = n.paramMap || {};
      if(v) n.paramMap[k] = v; else delete n.paramMap[k];
      // 局部更新：失焦触发的 change 不能重建画布，否则会吞掉下一次点击
      patchNodeDom(n.id); renderFooter();
      const f = ins.find(x=>x.name === k);
      inp.classList.toggle('missing', !!(f && f.required) && !v);
    };
  });
  box.querySelectorAll('[data-var]').forEach(chip=>{
    chip.onclick = ()=>{
      if(!canEdit()){ toast('只读查看，不能修改映射','warn'); return; }
      const cur = document.activeElement;
      const path = chip.dataset.var.replace('<参数名>', '');
      if(cur && cur.dataset && cur.dataset.map){
        pushHistory();
        const k = cur.dataset.map;
        const val = cur.value.trim() ? (cur.value.trim() + path.replace('$.start','')) : path;
        n.paramMap = n.paramMap || {};
        n.paramMap[k] = val;
        cur.value = val;
        const f = ins.find(x=>x.name === k);
        cur.classList.toggle('missing', !!(f && f.required) && !val);
        patchNodeDom(n.id); renderFooter();
      } else {
        toast('先点一下要填的映射输入框，再点变量插入', 'warn');
      }
    };
  });
}

/* ---------- 来源上下文（可选，不要求用户填写） ---------- */
function renderSourceContext(){
  const sc = S.flow.sourceContext || {};
  const has = Object.keys(sc).length > 0;
  const dis = S.readonly ? ' disabled' : '';
  return '<details class="adv"'+(has?' open':'')+'><summary>需求来源上下文（可选）</summary><div class="adv-body">'
    + '<div class="note info">创建方式与需求来源分开记录。独立创建无需填写本区；'
    + '从策略措施带入时会自动填充。正向与反向共用同一结构。</div>'
    + '<div class="field"><label>方向</label><select id="scDir"'+dis+'>'
    + '<option value="">（未指定）</option>'
    + '<option value="forward"'+(sc.direction==='forward'?' selected':'')+'>正向设计</option>'
    + '<option value="reverse"'+(sc.direction==='reverse'?' selected':'')+'>从目标反向建设</option>'
    + '</select></div>'
    + '<div class="row2"><div class="field"><label>策略版本</label><input id="scVer" value="'+esc(sc.strategyVersion||'')+'"'+dis+'></div>'
    + '<div class="field"><label>措施标识</label><input id="scMeasure" value="'+esc(sc.measureId||'')+'"'+dis+'></div></div>'
    + '<div class="field"><label>目标</label><input id="scGoal" value="'+esc(sc.goal||'')+'"'+dis+'></div>'
    + '<div class="field"><label>范围</label><input id="scScope" value="'+esc(sc.scope||'')+'"'+dis+'></div>'
    + '<div class="field"><label>约束</label><input id="scCons" value="'+esc(sc.constraints||'')+'"'+dis+'></div>'
    + '<div class="field"><label>输入</label><input id="scIn" value="'+esc(sc.inputs||'')+'"'+dis+'></div>'
    + '<div class="field"><label>预期输出</label><input id="scOut" value="'+esc(sc.expectedOutputs||'')+'"'+dis+'></div>'
    + '<div class="field"><label>验收依据</label><input id="scAcc" value="'+esc(sc.acceptanceBasis||'')+'"'+dis+'></div>'
    + '</div></details>';
}
function bindSourceContext(){
  const read = ()=>({
    direction: ($('scDir').value||'').trim(),
    strategyVersion: ($('scVer').value||'').trim(),
    measureId: ($('scMeasure').value||'').trim(),
    goal: ($('scGoal').value||'').trim(),
    scope: ($('scScope').value||'').trim(),
    constraints: ($('scCons').value||'').trim(),
    inputs: ($('scIn').value||'').trim(),
    expectedOutputs: ($('scOut').value||'').trim(),
    acceptanceBasis: ($('scAcc').value||'').trim(),
  });
  ['scDir','scVer','scMeasure','scGoal','scScope','scCons','scIn','scOut','scAcc'].forEach(id=>{
    const el = $(id);
    if(!el) return;
    el.onchange = ()=>{
      pushHistory();
      const v = read();
      const allEmpty = Object.values(v).every(x=>!x);
      S.flow.sourceContext = allEmpty ? null : v;
    };
  });
}

/* ---------- 构建 / 校验 / 保存 / 发布 ---------- */
function buildDefinition(status){
  const def = {
    flowId: S.flow.flowId,
    version: S.flow.version,
    status: status || S.flow.status || 'draft',
    budget: {
      maxAmount: Number((S.flow.budget||{}).maxAmount)||0,
      currency: 'CNY',
      maxRounds: Number((S.flow.budget||{}).maxRounds)||1,
    },
    nodes: JSON.parse(JSON.stringify(S.flow.nodes)),
    edges: JSON.parse(JSON.stringify(S.flow.edges)),
  };
  // 契约字段：未填字段名的行不落盘（schema 要求 name + type）
  def.nodes.forEach(nd=>{
    ['inputs','outputs'].forEach(k=>{
      if(!Array.isArray(nd[k])) return;
      const kept = nd[k].filter(f=>f && String(f.name||'').trim());
      if(kept.length) nd[k] = kept; else delete nd[k];
    });
  });
  ['name','purpose','goal','goalStatus','requiredSteps','optionalSteps',
   'missingCapabilities','suggestedGates','warnings','creationSource','sourceContext']
    .forEach(k=>{ if(S.flow[k] !== undefined && S.flow[k] !== null) def[k] = JSON.parse(JSON.stringify(S.flow[k])); });
  return def;
}
async function validateFlow(){
  try {
    const res = await api('/api/flows/'+enc(S.flow.flowId)+'/validate', { method:'POST', body: buildDefinition('draft') });
    S.validation = res;
    renderCanvas(); renderProps();
    if(res && res.valid){
      const uns = res.executionUnsupported || [];
      toast(uns.length ? ('校验通过，但含 '+uns.length+' 个尚无执行支持的节点：发布与试运行会被阻断') : '校验通过',
            uns.length ? 'warn' : 'ok');
    } else {
      toast('校验未通过，共 '+((res&&res.errors)||[]).length+' 处', 'err');
    }
    return res;
  } catch(e){
    S.validation = { valid:false, errors:[e.message] };
    renderCanvas();
    toast('校验失败：'+e.message, 'err');
    return S.validation;
  }
}
async function saveDraft(){
  if(!canEdit()){ toast('只读查看，不能保存','warn'); return; }
  try {
    const d = await api('/api/flows', { method:'POST', body: buildDefinition('draft') });
    if(d && d.flowId) S.flow.flowId = d.flowId;
    if(d && d.version) S.flow.version = d.version;
    S.flow.status = 'draft';
    S.dirty = false;
    try {
      await api('/api/flows/'+enc(S.flow.flowId)+'/layout',
        { method:'PUT', body:{ scope:'draft', flowId:S.flow.flowId, nodes:S.layout, edges:[] } });
      S.layoutSnapshot = true;
    } catch(e){ /* 布局保存失败不阻断草稿 */ }
    saveSession();
    renderAll();
    toast('草稿已保存：'+S.flow.flowId+' · v'+S.flow.version, 'ok');
  } catch(e){ toast('保存草稿失败：'+e.message, 'err'); }
}
async function publishFlow(){
  if(!canEdit()){ toast('只读查看，不能发布','warn'); return; }
  const gaps = S.flow.nodes.filter(n=>n.unresolved && n.type==='capability');
  if(gaps.length){
    toast('存在 '+gaps.length+' 个未解决的能力缺口，不能发布', 'err');
    S.selectedNode = gaps[0].id; renderCanvas(); renderProps();
    return;
  }
  const val = await validateFlow();
  if(!val || !val.valid){
    toast('校验未通过，已定位问题节点，请修复后再发布', 'err');
    return;
  }
  const uns = (val && val.executionUnsupported) || [];
  if(uns.length){
    toast('含 '+uns.length+' 个尚无执行支持的节点，禁止发布（不跳过节点报成功）', 'err');
    S.selectedNode = uns[0].nodeId; renderCanvas(); renderProps();
    return;
  }
  const fid = S.flow.flowId;
  const ver = S.flow.version;
  confirmModal('人工确认发布',
    '将发布流程「'+(S.flow.name||'（未命名）')+'」为版本 v'+ver+'。发布后该版本不可原地修改；后续修改会另起新草稿，不影响已发布版本。',
    async ()=>{
      try {
        await api('/api/flows', { method:'POST', body: buildDefinition('draft') });
        const d = await api('/api/flows/'+enc(fid)+'/publish', { method:'POST', body:{} });
        const newV = (d && d.version) ? d.version : ver;
        S.dirty = false;
        delete S.sessions[sessKeyOf(fid, 'draft')];
        S.trees = {}; S.callers = {}; S.targetDefs = {};
        await loadFlows();
        toast('已发布 v'+newV+'，现为只读查看；继续修改会另起新草稿', 'ok');
        openFlowVersion(fid, 'v'+newV, { force:true });
      } catch(e){ toast('发布失败：'+e.message, 'err'); }
    }, '确认发布');
}

/* ---------- 试运行（隔离、只读/模拟） ---------- */
function openTrial(){
  const uns = (S.validation && S.validation.executionUnsupported) || [];
  openModal('试运行', '仅在隔离环境以只读或模拟动作执行；不会发布、不会调度、不会外发',
    (uns.length ? '<div class="note err"><b>含 '+uns.length+' 个尚无执行支持的节点</b>：'
        + '试运行会被明确阻断，不会跳过节点报成功。</div>' : '')
    + '<div class="field"><label>运行参数 JSON</label>'
    + '<textarea id="trialInput" class="mono" style="min-height:120px">{}</textarea>'
    + '<div class="hint">运行输入根为 <code>$.start.*</code>，映射里引用的字段需在此提供。</div></div>'
    + '<div class="field"><label>模式</label><select id="trialMode">'
    + '<option value="trial">试算（trial）</option></select>'
    + '<div class="hint">本版仅提供试算运行；正式执行与启用调度分开，不在此触发。</div></div>',
    '<button class="btn" id="mCancel">取消</button><button class="btn accent" id="mRun">开始试运行</button>', true);
  $('mCancel').onclick = closeModal;
  $('mRun').onclick = async ()=>{
    let input;
    try { input = JSON.parse($('trialInput').value || '{}'); }
    catch(e){ toast('运行参数不是合法 JSON：'+e.message, 'err'); return; }
    closeModal();
    try {
      let run;
      if(S.readonly){
        // 查看已发布版本：走既有正式入口（只认已发布版本），模式为试算
        const v = parseInt(String(S.scope).replace(/^v/, ''), 10);
        run = await api('/api/runs', { method:'POST', body:{ flowId:S.flow.flowId, version:v, mode:'trial', input } });
      } else {
        // 草稿试运行：直接用当前草稿定义，不发布、不写入正式运行历史
        run = await api('/api/runs/draft-trial', { method:'POST', body:{ flow: buildDefinition('draft'), input } });
      }
      showRunResult(run);
    } catch(e){ toast('试运行失败：'+e.message, 'err'); }
  };
}
function outcomeText(bo){
  if(!bo || typeof bo !== 'object') return '—';
  const MAP = {
    goal_completed: '业务目标已完成',
    partial: '部分完成',
    not_completed: '业务目标未完成',
    flow_ended_only: '仅流程结束（未产生业务成果）'
  };
  const parts = [MAP[bo.outcome] || String(bo.outcome || '—')];
  if(bo.reason) parts.push('原因：' + bo.reason);
  parts.push('必要步骤 ' + (bo.requiredCompleted||[]).length + '/' + (bo.requiredSteps||[]).length
    + ' · 已验证产出 ' + (bo.outcomeVerifiedCount||0) + '/' + (bo.productionNodeCount||0));
  if(bo.outcomeFailures && bo.outcomeFailures.length) parts.push('未达标节点：' + bo.outcomeFailures.join('、'));
  if(bo.identityMismatchNodes && bo.identityMismatchNodes.length) parts.push('身份不一致待核对：' + bo.identityMismatchNodes.join('、'));
  if(bo.unresolvedCount) parts.push('未解决能力缺口 ' + bo.unresolvedCount + ' 项');
  return parts.join(' · ');
}
function judgeFindingsHtml(findings){
  return (findings||[]).map(f=>'<div class="gap-row"><b>'+esc(f.issueId||'')+'</b> '+(f.code?('['+esc(f.code)+'] '):'')
    + esc(f.location||'')+'<br>引文：'+esc(f.quote||'')+'<br>依据：'+esc(f.basis||'')
    + '<br>影响：'+esc(f.impact||'')+'<br>修复要求：'+esc(f.requiredFix||'')+'</div>').join('');
}
function judgeRunHtml(run){
  const judgments = Array.isArray(run.judgments) ? run.judgments : [];
  const receipts = judgments.filter(j=>j && j.kind==='receipt' && j.applied);
  const repairs = Array.isArray(run.repairs) ? run.repairs : [];
  const audit = Array.isArray(run.judgmentAudit) ? run.judgmentAudit : [];
  let h = '';
  h += '<div class="sec-title">原流程与版本</div>'
    + '<div class="json">'+esc(fmtJSON({
        originalFlow: (run.flowName||'') + '（' + (run.flowId||'') + ' @ ' + (run.flowVersion||('v'+run.version)) + '）',
        masterRunId: run.runId, mode: run.mode, status: run.status,
        waitingReason: run.waitingReason || '（未在等待）'
      }))+'</div>';
  if(run.waitingReason){
    h += '<div class="note '+(run.status==='waiting_judgment'?'info':'warn')+'"><b>等待原因</b>：'+esc(run.waitingReason)+'</div>';
  }
  if(run.pendingJudgment){
    const p = run.pendingJudgment;
    h += '<div class="note info">待回收判断回执：第 '+esc(String(p.round))+' 轮 · 审核草稿 v'+esc(String(p.subjectVersion))
      + ' · 请求 '+esc(p.requestId||'')+' · 意见 '+esc(p.opinionId||'')
      + '<br>审计替身只返回意见；回执到达前流程保持等待，不默认放行、不自动修复。</div>';
  }
  h += '<div class="sec-title">判断与复审<span class="cnt">'+receipts.length+'</span></div>';
  if(!receipts.length){ h += '<div class="note info">尚无已应用的判断回执。</div>'; }
  receipts.forEach(r=>{
    const verdictTxt = r.verdict==='returned' ? '退回' : '通过';
    h += '<div class="step-row"><div class="idx">R'+esc(String(r.round||''))+'</div><div class="body">'
      + '<div class="intent">审核草稿 v'+esc(String(r.reviewedVersion))+' · '+esc(verdictTxt)+' · 问题 '+esc(String((r.findings||[]).length))+' 项</div>'
      + '<div class="meta">请求 '+esc(r.requestId||'')+' · 回执 '+esc(r.receiptId||'')+' · '+esc(r.receivedAt||'')+'</div>'
      + judgeFindingsHtml(r.findings)
      + '</div></div>';
  });
  h += '<div class="sec-title">修复（原实例驱动，最多一次）<span class="cnt">'+repairs.length+'</span></div>';
  if(!repairs.length){ h += '<div class="note info">未触发自动修复。</div>'; }
  repairs.forEach((r,i)=>{
    const fixedTxt = (r.fixed||[]).map(x=>(x.code||'') + (x.from!==undefined ? ('（'+x.from+' → '+x.to+'）') : '')).join('、') || '无';
    const unfixTxt = (r.unfixable||[]).map(x=>(x.code||'')).join('、') || '无';
    h += '<div class="step-row"><div class="idx">'+(i+1)+'</div><div class="body">'
      + '<div class="intent">修复节点 '+esc(r.nodeId||'') + (r.toVersion!==undefined ? (' → 草稿 v'+esc(String(r.toVersion))) : '') + '</div>'
      + '<div class="meta">基于 v'+esc(String(r.basedOnVersion!==undefined ? r.basedOnVersion : '—'))+' · '+esc(r.at||'')+'</div>'
      + '<div class="meta">已修：'+esc(fixedTxt)+' ｜ 无法修：'+esc(unfixTxt)+'</div>'
      + '</div></div>';
  });
  if(audit.length){
    h += '<div class="sec-title">回执审计（重复 / 迟到 / 错配，均不改流程状态）<span class="cnt">'+audit.length+'</span></div>';
    audit.forEach(a=>{
      h += '<div class="step-row"><div class="idx">!</div><div class="body">'
        + '<div class="intent">'+esc(a.kind||'')+' · '+esc(a.outcome||'')+'</div>'
        + '<div class="meta">'+esc(a.reason||'')+' · 请求 '+esc(a.requestId||'')+' · 回执 '+esc(a.receiptId||'')
        + ' · 版本 v'+esc(String(a.reviewedVersion))+' · '+esc(a.at||'')+'</div></div></div>';
    });
  }
  return h;
}
function showRunResult(run){
  const steps = run.steps || [];
  const rows = steps.map((s,i)=>{
    const out = s.output || {};
    const err = out && out.error;
    return '<div class="step-row"><div class="idx">'+(i+1)+'</div><div class="body">'
      + '<div class="intent">'+esc(s.title || s.phase || s.nodeId || ('步骤 '+(i+1)))+'</div>'
      + '<div class="meta">'+esc(s.phase||'')+' · '+esc(s.agent||'')+(s.operationId?(' · 操作号 '+esc(s.operationId)):'')+(err?(' · 异常：'+err):'')+'</div>'
      + '</div><span class="chip '+(err?'':'published')+'">'+esc(err?'异常':'完成')+'</span></div>';
  }).join('');
  const detail = steps.map((s,i)=>{
    return '<div class="sec-title">步骤 '+(i+1)+' · '+esc(s.title||s.phase||'')+'</div>'
      + '<div class="field"><label>输入</label><div class="json">'+esc(fmtJSON(s.input||{}))+'</div></div>'
      + '<div class="field"><label>输出</label><div class="json">'+esc(fmtJSON(s.output||{}))+'</div></div>';
  }).join('');
  const waitingJudge = run.status === 'waiting_judgment';
  const pullBtn = waitingJudge ? '<button class="btn accent" id="mPull">取回审计回执（审计替身仅返回意见）</button>' : '';
  openModal('试运行结果', '运行号 '+run.runId+' · 状态 '+run.status,
    '<div class="note '+(run.draftTrial?'warn':'info')+'">'
    + (run.draftTrial
        ? '<b>草稿试运行</b>：验证当前草稿能否跑通，只读、不发布、不写入正式运行历史。'
        : '试运行只验证流程能否跑通并显示实际输入输出，不产生业务成果。')
    + '</div>'
    + (run.status === 'result_unknown'
        ? '<div class="note err" id="runUnknownNote"><b>回执丢失 · 结果未知</b>：'+esc(run.error||'已发送但未收到回执')+'。<br>'
          + '禁止自动重发；请记下本页步骤里的操作号（operation_id），到自动化「运行管理 → 操作号回查」按操作号查回原作业与结果。</div>'
        : '')
    + ((run.status !== 'result_unknown' && run.error)
        ? '<div class="note warn" id="runErrorNote"><b>运行未继续</b>：'+esc(run.error)+'</div>'
        : '')
    + '<div class="field"><label>业务结果</label><div class="json">'+esc(outcomeText(run.businessOutcome))+'</div></div>'
    + judgeRunHtml(run)
    + '<div class="sec-title">节点状态<span class="cnt">'+steps.length+'</span></div>' + rows
    + '<div class="sec-title">实际输入输出</div>' + detail,
    '<button class="btn" id="mClose">关闭</button>'+pullBtn+'<button class="btn" id="mHist">查看历史运行</button>', true);
  $('mClose').onclick = closeModal;
  $('mHist').onclick = ()=>{ closeModal(); openHistory(); };
  const pb = $('mPull');
  if(pb) pb.onclick = async ()=>{
    try {
      const res = await api('/api/runs/'+enc(run.runId)+'/judgment/pull', { method:'POST', body:{} });
      const next = (res && res.run) ? res.run : res;
      closeModal();
      if(next && next.runId) showRunResult(next);
      toast('已取回审计意见并按回执校验应用（'+(res && res.outcome==='rejected' ? ('未应用：'+(res.reason||'')) : ('verdict='+(res&&res.verdict||'')))+'）',
        res && res.outcome==='rejected' ? 'warn' : 'ok');
    } catch(e){ toast('取回回执失败：'+e.message, 'err'); }
  };
}
async function openHistory(){
  try { S.runs = await api('/api/runs?flowId='+enc(S.flow.flowId)) || []; }
  catch(e){ toast('读取历史运行失败：'+e.message, 'err'); return; }
  const rows = S.runs.map(r=>
    '<div class="step-row"><div class="idx">'+esc(String(r.version||'—'))+'</div><div class="body">'
    + '<div class="intent">'+esc(r.runId)+'</div>'
    + '<div class="meta">'+esc(r.mode||'')+' · '+esc(r.status||'')+' · '+esc(fmtTime(r.startedAt))+'</div>'
    + '</div><button class="btn sm" data-run="'+esc(r.runId)+'">回看</button></div>').join('');
  openModal('历史运行回看', S.flow.flowId+' · 共 '+S.runs.length+' 次',
    rows || '<div class="note info">该流程还没有运行记录。</div>',
    '<button class="btn" id="mClose">关闭</button>', true);
  $('mClose').onclick = closeModal;
  document.querySelectorAll('[data-run]').forEach(b=>{
    b.onclick = async ()=>{
      try {
        const run = await api('/api/runs/'+enc(b.dataset.run));
        closeModal(); showRunResult(run);
      } catch(e){ toast('读取运行失败：'+e.message, 'err'); }
    };
  });
}

/* ---------- AI 共建 ---------- */
function openCobuild(){
  const panel = $('aiPanel');
  panel.hidden = false;
  renderCobuild();
}
function closeCobuild(){ $('aiPanel').hidden = true; }
function modelNote(){
  const m = S.model;
  if(!m || !m.available) return '<div class="note err"><b>未连接模型</b><br>AI 共建不可用，人工路径不受影响，可继续手工搭建流程。</div>';
  if(!m.modelConnected) return '<div class="note err"><b>未连接模型</b><br>'+esc(m.reason||'模型通道不可用')+'。人工路径不受影响。</div>';
  if(m.isMock) return '<div class="note warn"><b>规则演练（非真实 AI）</b><br>'+esc(m.notice||'模拟模型返回，规则驱动')+'。建议内容仅供参考，采纳前请人工复核。</div>';
  return '<div class="note ok"><b>模型已连接</b><br>'+esc(m.adapter||'')+'</div>';
}
function renderCobuild(){
  const panel = $('aiPanel');
  const hasDraft = !!S.flow;
  panel.innerHTML =
    '<div class="ai-head"><div class="t">'
    + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2z"/></svg>'
    + 'AI 共建</div>'
    + '<div class="s">'+(hasDraft ? '基于当前草稿给建议；提交前可预览差异，取消保持原状。' : '描述目标，系统先查可复用流程与能力，再给建议。')+'</div></div>'
    + '<div class="ai-body" id="aiBody">'
    + modelNote()
    + '<div class="ai-ask"><label style="font-size:11px;color:var(--t3);font-weight:500">目标说明</label>'
    + '<textarea id="aiText" placeholder="用自然语言说明要达成的目标"></textarea>'
    + '<div style="display:flex;gap:8px">'
    + '<button class="btn accent" id="aiGoBtn">生成建议</button>'
    + '<button class="btn" id="aiEditBtn"'+(hasDraft?'':' disabled')+'>按指令修改当前草稿</button>'
    + '</div></div>'
    + '<div id="aiResult"></div>'
    + '</div>'
    + '<div class="ai-foot"><button class="btn" id="aiCloseBtn">关闭面板</button></div>';
  $('aiCloseBtn').onclick = closeCobuild;
  $('aiGoBtn').onclick = doPropose;
  $('aiEditBtn').onclick = doEdit;
  if(S.ai) renderProposeResult();
}
async function doPropose(){
  const text = ($('aiText').value||'').trim();
  if(!text){ toast('请先填写目标说明', 'warn'); return; }
  const box = $('aiResult');
  box.innerHTML = '<div class="note info">正在查可复用流程与能力…</div>';
  try {
    const res = await api('/api/cobuild/propose', { method:'POST', body:{ text, flowId: S.flow ? S.flow.flowId : '' } });
    S.ai = res; S.aiDraft = null;
    renderProposeResult();
  } catch(e){
    box.innerHTML = '<div class="note err">共建失败：'+esc(e.message)+'</div>';
  }
}
function renderProposeResult(){
  const box = $('aiResult');
  const r = S.ai;
  if(!r){ box.innerHTML=''; return; }
  let html = '';
  if(r.modelConnected === false){
    html += '<div class="note err"><b>未连接模型</b>：AI 共建当前不可用，已保留人工路径'
      + '（可继续手工创建与修改流程，不会假装已生成方案）。'
      + (r.modelError ? '<br>原因：'+esc(r.modelError) : '')+'</div>';
  }
  if(r.modelNotice){
    html += '<div class="note warn">'+esc(r.modelNotice)+'</div>';
  }
  if(r.catalog){
    if(r.catalog.available === false){
      const bad = (r.catalog.sources||[]).filter(s=>!s.ok);
      html += '<div class="note err"><b>能力目录不可用</b>：发现源全部失败，'
        + '本次不会编造能力标识，也不会回退样例能力。请先恢复能力服务。'
        + (bad.length ? '<br>'+esc(bad.map(s=>s.url+'：'+s.error).join('；')) : '')+'</div>';
    } else if(r.catalog.capabilityCount === 0){
      html += '<div class="note warn">能力目录为空：没有已登记能力可匹配。建议中不会编造能力标识。</div>';
    }
  }
  const reuse = r.reusableFlows || [];
  html += '<div class="sec-title">可复用流程<span class="cnt">'+reuse.length+'</span></div>';
  if(!reuse.length){
    html += '<div class="note info">没有找到可直接复用的已登记流程。</div>';
  } else {
    reuse.forEach(f=>{
      html += '<div class="reuse-card"><div class="h"><span class="n">'+esc(f.name||f.flowId)+'</span>'
        + '<span class="chip '+(f.fit==='likely'?'published':'draft')+'">'+(f.fit==='likely'?'建议优先复用':'需确认')+'</span></div>'
        + (f.purpose ? '<div class="why">'+esc(f.purpose)+'</div>' : '')
        + (f.reasons||[]).map(x=>'<div class="why">· '+esc(x)+'</div>').join('')
        + (f.risks||[]).map(x=>'<div class="risk">注意：'+esc(x)+'</div>').join('')
        + '<div style="margin-top:8px"><button class="btn sm" data-reuse="'+esc(f.flowId)+'">打开这个流程</button></div>'
        + '</div>';
    });
  }
  const steps = r.proposedSteps || [];
  html += '<div class="sec-title">拟建步骤<span class="cnt">'+steps.length+'</span></div>';
  if(!steps.length){
    html += '<div class="note warn">未能从描述中拆出步骤，可补充说明或改用人工创建。</div>';
  } else {
    steps.forEach((s,i)=>{
      html += '<div class="step-row"><div class="idx">'+(i+1)+'</div><div class="body">'
        + '<div class="intent">'+esc(s.intent)+'</div>'
        + '<div class="meta">'+esc(s.kind)+(s.capabilityId?(' · '+s.capabilityId):'')+(s.unresolved?' · 能力缺口':'')+'</div>'
        + '</div></div>';
    });
  }
  const gaps = r.capabilityGaps || [];
  if(gaps.length){
    html += '<div class="sec-title">能力缺口<span class="cnt">'+gaps.length+'</span></div>';
    gaps.forEach(g=>{
      html += '<div class="gap-row"><b>'+esc(g.needed)+'</b>'
        + (g.required?'（必要）':'（可选）')
        + '<br>'+esc(g.reason||'')+'</div>';
    });
  }
  const qs = r.openQuestions || [];
  if(qs.length){
    html += '<div class="sec-title">待确认项<span class="cnt">'+qs.length+'</span></div>';
    qs.forEach(q=>{
      html += '<div class="q-row">'+esc(q.question)+'<div class="why">'+esc(q.why||'')+'</div></div>';
    });
  }
  if((r.warnings||[]).length){
    html += '<div class="sec-title">提示</div>'
      + (r.warnings||[]).map(w=>'<div class="note info">'+esc(w)+'</div>').join('');
  }
  html += '<div style="display:flex;gap:8px;margin-top:14px">'
    + '<button class="btn accent" id="aiAdoptBtn"'+((steps.length && r.flowDraft)?'':' disabled')+'>带入画布</button>'
    + '<button class="btn" id="aiDiscardBtn">放弃本次建议</button></div>';
  box.innerHTML = html;

  box.querySelectorAll('[data-reuse]').forEach(b=>{
    b.onclick = ()=> openDefault(b.dataset.reuse);
  });
  const adopt = $('aiAdoptBtn');
  if(adopt) adopt.onclick = ()=> adoptDraft(r.flowDraft);
  const discard = $('aiDiscardBtn');
  if(discard) discard.onclick = ()=>{ S.ai = null; renderCobuild(); toast('已放弃本次建议，画布保持不变','ok'); };
}
function adoptDraft(draft){
  if(!draft){ toast('没有可带入的草稿','warn'); return; }
  if(!canEdit()){ toast('只读查看，不能带入建议','warn'); return; }
  const keepId = S.flow.flowId;
  const keepName = S.flow.name, keepPurpose = S.flow.purpose;
  pushHistory();
  const d = JSON.parse(JSON.stringify(draft));
  d.flowId = keepId;
  d.version = S.flow.version;
  d.creationSource = 'ai_cobuild';
  if(keepName) d.name = keepName;
  if(keepPurpose) d.purpose = keepPurpose;
  S.flow = d;
  S.layout = {};
  S.nodeSeq = 1;
  S.flow.nodes.forEach(n=>{ const m=/^n(\d+)$/.exec(n.id); if(m) S.nodeSeq = Math.max(S.nodeSeq, parseInt(m[1],10)+1); });
  placeDefaults();
  S.selectedNode = null; S.selectedEdge = null;
  renderAll();
  toast('已带入画布，可继续手工修改或再次共建；未发布','ok');
}
async function doEdit(){
  const ins = ($('aiText').value||'').trim();
  if(!ins){ toast('请先填写修改指令', 'warn'); return; }
  const box = $('aiResult');
  box.innerHTML = '<div class="note info">正在生成修改建议…</div>';
  try {
    const res = await api('/api/cobuild/edit', { method:'POST', body:{ instruction: ins, currentFlow: buildDefinition('draft') } });
    if(!res.modelConnected){
      box.innerHTML = '<div class="note err"><b>未连接模型</b><br>'+esc(res.modelError||'')+'。草稿保持不变。</div>';
      return;
    }
    S.aiDraft = res;
    renderDiff(res);
  } catch(e){
    box.innerHTML = '<div class="note err">AI 修改失败：'+esc(e.message)+'</div>';
  }
}
function renderDiff(res){
  const box = $('aiResult');
  const d = res.diff || {};
  let html = '';
  if(res.modelConnected === false || !res.flow){
    box.innerHTML = '<div class="note err"><b>未连接模型</b>：本次无法给出修改建议，画布保持原状。'
      + '可继续手工修改流程。'+(res.modelError ? '<br>原因：'+esc(res.modelError) : '')+'</div>'
      + ((res.warnings||[]).map(w=>'<div class="note warn">'+esc(w)+'</div>').join(''))
      + '<div style="margin-top:12px"><button class="btn" id="diffBack">返回建议</button></div>';
    $('diffBack').onclick = ()=>{ S.aiDraft = null; renderProposeResult(); };
    return;
  }
  if(res.modelNotice) html += '<div class="note warn">'+esc(res.modelNotice)+'</div>';
  html += '<div class="sec-title">修改预览（未落盘）</div><div class="diff-box">';
  const adds = d.addedNodes || [], dels = d.removedNodes || [], chgs = d.changedNodes || [];
  const aedges = d.addedEdges || [], dedges = d.removedEdges || [];
  if(!adds.length && !dels.length && !chgs.length && !aedges.length && !dedges.length){
    html += '<div class="diff-line">无结构变化</div>';
  }
  adds.forEach(n=>{ html += '<div class="diff-line add">+ 节点 '+esc(n.id||'')+' '+esc(n.title||n.type||'')+'</div>'; });
  dels.forEach(n=>{ html += '<div class="diff-line del">- 节点 '+esc(n.id||'')+' '+esc(n.title||n.type||'')+'</div>'; });
  chgs.forEach(c=>{ html += '<div class="diff-line chg">~ 节点 '+esc(c.id||'')+' · '+esc(c.field||'')+'：'+esc(JSON.stringify(c.from))+' → '+esc(JSON.stringify(c.to))+'</div>'; });
  aedges.forEach(e=>{ html += '<div class="diff-line add">+ 连线 '+esc(e.from)+' → '+esc(e.to)+'</div>'; });
  dedges.forEach(e=>{ html += '<div class="diff-line del">- 连线 '+esc(e.from)+' → '+esc(e.to)+'</div>'; });
  html += '</div>';
  if(d.summary) html += '<div class="note info">'+esc(typeof d.summary==='string'?d.summary:fmtJSON(d.summary))+'</div>';
  if((res.warnings||[]).length){
    html += (res.warnings||[]).map(w=>'<div class="note warn">'+esc(w)+'</div>').join('');
  }
  html += '<div style="display:flex;gap:8px;margin-top:12px">'
    + '<button class="btn accent" id="diffApply">采纳</button>'
    + '<button class="btn" id="diffCancel">取消</button></div>';
  box.innerHTML = html;
  $('diffCancel').onclick = ()=>{
    S.aiDraft = null;
    renderProposeResult();
    toast('已取消，画布保持原状', 'ok');
  };
  $('diffApply').onclick = async ()=>{
    if(!canEdit()){ toast('只读查看，不能采纳','warn'); return; }
    try {
      const merged = await api('/api/cobuild/merge', { method:'POST', body:{ currentFlow: buildDefinition('draft'), aiFlow: res.flow } });
      pushHistory();
      const d2 = JSON.parse(JSON.stringify(merged.flow));
      d2.flowId = S.flow.flowId;
      d2.version = S.flow.version;
      S.flow = d2;
      S.layout = {};
      S.flow.nodes.forEach(n=>{ if(!S.layout[n.id] && n.type!=='start' && n.type!=='end') S.layout[n.id] = { x:260, y:150 }; });
      placeDefaults();
      S.selectedNode = null; S.selectedEdge = null;
      S.aiDraft = null;
      renderAll();
      renderProposeResult();
      toast('已采纳，未涉及的人工配置已保留；可用撤销恢复', 'ok');
    } catch(e){ toast('采纳失败：'+e.message, 'err'); }
  };
}

/* ---------- 汇总渲染 ---------- */
function renderAll(){
  if(!S.flow) return;
  renderLibrary();
  renderCanvas();
  renderProps();
  updateUndoRedo();
}

/* ---------- 事件绑定 ---------- */
function bindEvents(){
  $('probeBtn').onclick = probe;
  $('catSearch').oninput = (e)=>{ S.filter.q = e.target.value; S.filter.scrollTop = 0; renderCatalog(); };
  $('catStatus').onchange = (e)=>{ S.filter.status = e.target.value; S.filter.scrollTop = 0; renderCatalog(); };
  $('catSource').onchange = (e)=>{ S.filter.source = e.target.value; S.filter.scrollTop = 0; renderCatalog(); };
  $('catGrid').addEventListener('scroll', (e)=>{ S.filter.scrollTop = e.target.scrollTop; });
  $('newManualBtn').onclick = ()=> enterNew('manual');
  $('emptyManualBtn').onclick = ()=> enterNew('manual');
  $('newAiBtn').onclick = ()=> enterNew('ai_cobuild');
  $('emptyAiBtn').onclick = ()=> enterNew('ai_cobuild');

  $('backCatBtn').onclick = ()=>{
    // 不静默保存、不覆盖、不丢弃：未保存修改保留在会话里，重新打开可继续
    if(S.dirty) toast('未保存的修改已保留在当前会话，重新打开该草稿可继续','warn');
    snapshotCatalogFrame();
    saveSession();
    navBackTo(0);
  };
  $('cobuildBtn').onclick = ()=>{
    if($('aiPanel').hidden) openCobuild(); else closeCobuild();
  };
  $('trialBtn').onclick = openTrial;
  $('publishBtn').onclick = publishFlow;
  $('validateBtn').onclick = validateFlow;
  $('saveBtn').onclick = saveDraft;
  $('closeBtn').onclick = $('backCatBtn').onclick;
  $('undoBtn').onclick = undo;
  $('redoBtn').onclick = redo;
  $('libSearch').oninput = renderLibrary;
  $('zoomIn').onclick = ()=>{ S.scale = Math.min(1.6, S.scale+0.1); renderCanvas(); };
  $('zoomOut').onclick = ()=>{ S.scale = Math.max(0.5, S.scale-0.1); renderCanvas(); };
  $('zoomFit').onclick = ()=>{ S.scale = 1; renderCanvas(); toast('已适应画布','ok'); };
  bindCanvasDrop();

  document.addEventListener('keydown', (e)=>{
    if(S.view !== 'designer') return;
    const tag = (e.target && e.target.tagName) || '';
    if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='z'){
      e.preventDefault();
      if(e.shiftKey) redo(); else undo();
    } else if(e.key==='Delete' || e.key==='Backspace'){
      if(!canEdit()) return;
      if(S.selectedEdge !== null && S.selectedEdge !== undefined) removeEdge(S.selectedEdge);
      else if(S.selectedNode) removeNode(S.selectedNode);
    } else if(e.key==='Escape'){
      if(S.connectFrom){ S.connectFrom = null; renderCanvas(); $('tbLabel').textContent = '拖动节点到画布 · 点节点右侧加号再点目标节点完成连线'; }
    }
  });
}

/* ---------- 启动 ---------- */
(function init(){
  S.base = location.origin && location.origin !== 'null' && location.origin !== 'file:' && location.origin !== 'file://' ? location.origin : '';
  $('baseInput').value = S.base;
  bindEvents();
  S.nav = [{ type:'catalog', filter:{ q:'', status:'', source:'', scrollTop:0 }, expanded:{}, callerOpen:{}, treeOpen:{} }];
  switchView('catalog');
  probe();
})();
