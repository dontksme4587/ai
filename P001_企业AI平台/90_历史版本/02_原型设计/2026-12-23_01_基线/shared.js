(()=>{
const hub='http://127.0.0.1:18600', root=document.documentElement
function set(enabled){
 root.classList.toggle('wk-debug',enabled)
 for(const frame of document.querySelectorAll('iframe'))frame.contentWindow?.postMessage({wk:'notes',enabled},location.origin)
}
addEventListener('message',e=>{
 if(e.source===parent&&(e.origin===hub||e.origin===location.origin)&&e.data?.wk==='notes')set(e.data.enabled===true)
 if(e.origin===location.origin&&e.data?.wk==='ready'&&[...document.querySelectorAll('iframe')].some(f=>f.contentWindow===e.source))e.source.postMessage({wk:'notes',enabled:root.classList.contains('wk-debug')},location.origin)
})
function tell(wk){if(parent!==window)parent.postMessage({wk},parent===top?hub:location.origin)}
tell('ready')
addEventListener('pointerdown',()=>tell('close'),true)
addEventListener('DOMContentLoaded',()=>{
 tell('ready')
 if(location.port==='18602'){
  const banner=document.getElementById('plv01Banner')
  if(banner){
   const update=()=>banner.toggleAttribute('data-dev-note',!banner.classList.contains('bad')&&banner.classList.contains('plv01-banner'))
   new MutationObserver(update).observe(banner,{attributes:true,attributeFilter:['class'],childList:true});update()
  }
 }
})
})()
