/* Anonymous metrics only. No question, card, name, birth date, IP, URL or persistent visitor ID. */
(function () {
 'use strict';
 var cfg=window.TAROTNOTE_CONFIG||{};
 var endpoint=window.location.origin==='https://tarotnotekr.github.io' ? String(cfg.METRICS_ENDPOINT||'').replace(/\/$/,'') : '';
 var key='tn-metrics-v1:', allowed=['youtube','instagram','search','shared','direct','other'];
 var idle=30*60*1000, ttl=24*60*60*1000, pendingPrefix=key+'pending:', started=false, inflight=new Set(), pageSource=null;
 function store(){try{var s=window.localStorage; s.getItem(key+'probe'); return s;}catch{return null;}}
 function parse(s){try{return JSON.parse(s);}catch{return null;}}
 function read(s,k){try{return parse(s.getItem(key+k));}catch{return null;}}
 function write(s,k,v){try{s.setItem(key+k,JSON.stringify(v));return true;}catch{return false;}}
 function inactive(){return navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true;}
 function enabled(s){return !!(endpoint&&s&&!inactive()&&read(s,'off')!==true&&window.crypto&&typeof window.crypto.randomUUID==='function'&&typeof window.fetch==='function');}
 function source(){
  try{
   var u=new URL(window.location.href), v=(u.searchParams.get('utm_source')||'').toLowerCase();
   if(['youtube','instagram','shared','search'].indexOf(v)>=0)return v;
   if(u.pathname==='/from-youtube'||u.pathname==='/from-youtube/')return 'youtube';
   if(!document.referrer)return 'direct';
   var h=new URL(document.referrer).hostname.toLowerCase();
   if(h==='youtube.com'||h.endsWith('.youtube.com')||h==='youtu.be')return 'youtube';
   if(h==='instagram.com'||h.endsWith('.instagram.com'))return 'instagram';
   if(/(^|\.)(google\.[a-z.]+|naver\.com|daum\.net|bing\.com|duckduckgo\.com)$/.test(h))return 'search';
   if(h===window.location.hostname)return null; // retain source of same-site reload
   return 'other';
  }catch{return 'other';}
 }
 function pending(s){
  var out=[];
  try{for(var i=0;i<s.length;i++){var k=s.key(i);if(k&&k.indexOf(pendingPrefix)===0)out.push(k);}}catch{}
  return out;
 }
 async function flush(s){
  if(!enabled(s))return;
  var keys=pending(s).slice(0,40);
  for(var k of keys){
   if(!enabled(s))return;
   if(inflight.has(k))continue;
   var p;try{p=parse(s.getItem(k));if(!p||Date.now()-p.at>ttl){s.removeItem(k);continue;}}catch{continue;}
   inflight.add(k);
   try{
    var response=await fetch(endpoint+'/v1/event',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(p.event),credentials:'omit',referrerPolicy:'no-referrer',keepalive:true});
    // 2xx and duplicate receipt both mean accepted; malformed events are permanent failures.
    if(response.ok||[400,403,405,415].indexOf(response.status)>=0)s.removeItem(k);
   }catch{}finally{inflight.delete(k);}
  }
 }
 function emit(s,type,src){
  if(!enabled(s)||allowed.indexOf(src)<0)return;
  var id=window.crypto.randomUUID(), event={event_id:id,event_type:type,source:src};
  // Each ID corresponds to one event only; never a visitor profile or ID.
  try{
   var keys=pending(s);if(keys.length>=80)keys.slice(0,keys.length-79).forEach(k=>s.removeItem(k));
   s.setItem(pendingPrefix+id,JSON.stringify({at:Date.now(),event:event}));
  }catch{return;}
  void flush(s);
 }
 function ensureVisit(s){
  var t=Date.now(), v=read(s,'visit'), fresh=!v||typeof v.last!=='number'||t-v.last>=idle||t<v.last;
  if(fresh){
   v={last:t,source:pageSource||'direct',completed:false};
   if(!write(s,'visit',v))return null;
   emit(s,'visit',v.source);
  }else{
   v.last=t;
   if(allowed.indexOf(v.source)<0)v.source='direct';
   if(!write(s,'visit',v))return null;
  }
  return v;
 }
 function configureUI(){
  var input=document.getElementById('metrics-optout'), note=document.getElementById('metrics-status');
  if(!input||!note)return;
  var s=store();input.checked=!!(s&&read(s,'off')===true)||inactive();
  input.disabled=!s||inactive()||!endpoint;
  note.textContent=!endpoint?'방문·풀이 집계는 현재 연결되지 않았어요.':inactive()?'브라우저의 추적 제한 설정을 존중하여 집계하지 않아요.':'고민·카드·이름 등은 보내지 않고 방문 및 풀이 완료 횟수만 익명 집계해요.';
  input.addEventListener('change',function(){
   var ls=store();if(!ls)return;write(ls,'off',input.checked);
   if(input.checked){pending(ls).forEach(k=>ls.removeItem(k));ls.removeItem(key+'visit');ls.removeItem(key+'had-read');}
   else {started=false;start();}
  });
 }
 function start(){
  var s=store();if(!enabled(s)||started)return;
  started=true;pageSource=source();
  var v=ensureVisit(s);if(v)emit(s,'page_view',v.source);
 }
 function completeFree(){
  try{
   var s=store();if(!enabled(s))return;
   var v=ensureVisit(s);if(!v)return;
   var had=read(s,'had-read')===true;
   var type=!had?'free_first':v.completed?'free_repeat':'free_return';
   v.completed=true;
   if(!write(s,'had-read',true)||!write(s,'visit',v))return;
   emit(s,type,v.source);
  }catch{} // metrics never interrupt a reading
 }
 function init(){try{configureUI();start();}catch{}}
 window.TarotMetrics={init:init,completeFree:completeFree};
 window.addEventListener('online',function(){void flush(store());});
 window.addEventListener('pageshow',function(){void flush(store());});
})();
