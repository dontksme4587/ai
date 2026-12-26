(function(){var root=document.documentElement;
function isPolicy(){try{return decodeURIComponent(location.pathname).indexOf('/site/policy/')>=0}catch(_){return false}}
function tell(kind){if(window.parent&&window.parent!==window)try{window.parent.postMessage({wk:kind},'*')}catch(_){}}
apply(false);tell('ready');
function apply(enabled){root.classList.toggle('wk-debug',!!enabled)}
function applyFrames(){document.querySelectorAll('iframe').forEach(function(f){if(!f.dataset.wkObserved){f.dataset.wkObserved='1';var ro=new ResizeObserver(function(){tell('resize')});ro.observe(f);f.addEventListener('load',function(){tell('resize')})}try{if(f.contentWindow)f.contentWindow.postMessage({wk:'notes',enabled:root.classList.contains('wk-debug')},'*')}catch(_){}})}
function technicalText(t){return /同源派生|上游模拟资产|接口路径|实现原理|模拟模型|未接大模型|未接模型|未接企业AI大脑|未接真实模型|内置规则模拟审计|内部 ID|内部ID|调试信息|CATALOG8|contract_version|dict_version|registry_hash|operator_step_ref|metric_result_ref|caliber_version|mat\.master@|p28-iso34|\/api\/v1\/|\/api\/v2\/|\/api\/v3\//.test(t)}
function isErrorNode(el){return !!(el.closest&&el.closest('[role="alert"],.toast,.error,.err,.fail,#toast'))||/写入失败|发布失败|保存失败|校验未通过|操作失败|连接失败/.test((el.textContent||'').slice(0,30))}
function markDevNotes(){
 try{
  if(isPolicy()){var b=document.querySelector('#plv01Banner');if(b)b.setAttribute('data-dev-note','')}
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
window.addEventListener('message',function(e){if((e.source===window.parent||e.source===window)&&e.data&&e.data.wk==='notes'){apply(e.data.enabled);document.querySelectorAll('iframe').forEach(function(f){try{f.contentWindow.postMessage({wk:'notes',enabled:!!e.data.enabled},'*')}catch(_){}})}});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){markDevNotes()});else markDevNotes();
var timer=null;
try{var mo=new MutationObserver(function(){if(timer)clearTimeout(timer);timer=setTimeout(markDevNotes,350)});mo.observe(document.documentElement,{childList:true,subtree:true})}catch(_){}
})();