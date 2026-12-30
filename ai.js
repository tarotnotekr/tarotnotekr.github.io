/* TarotNote v16: 기본은 기기 안 자체 풀이. 'AI 맞춤 풀이 받기'를 선택한 페이지만
   입력한 고민·주제·카드를 무료 Gemini 중계 Worker로 보내 맞춤 풀이를 받는다.
   v16: 네트워크 오류·5xx·JSON 파싱 실패·타임아웃 같은 일시 오류는 짧게 기다렸다가 1회만 자동 재시도한다.
   429(한도 초과)·400/403(요청 오류)·동의 해제·안전 가드 대상은 재시도하지 않는다. */
(function(global){
'use strict';
var consent=false, pending=new Set(), generation=0;
var RETRY_DELAY_MS=600;
var MAX_ATTEMPTS=2;
var ATTEMPT_TIMEOUT_MS=8000;
function E(){return global.TarotEngine;}
function getConsent(){return consent;}
function setConsent(value){consent=value===true; if(!consent){generation++; pending.forEach(function(c){c.abort();});pending.clear();}return consent;}
function proxyEndpoint(){
 var url=(global.TAROTNOTE_CONFIG||{}).AI_PROXY_URL;
 return url==='https://tarotnote-ai-proxy.tarotnote-api.workers.dev' ? url+'/reading' : '';
}
function proxyEnabled(){return consent && !!proxyEndpoint();}
function resolve(){return {mode:'local'};}
function getSettings(){return {provider:'local',key:'',model:'',endpoint:''};}
function saveSettings(){return getSettings();}
function clearSettings(){try{global.localStorage.removeItem('tarotnote_ai_v1');}catch(e){}}
function providerLabel(provider){return provider==='worker'?'정밀 맞춤 풀이':'기기 내 풀이';}
function defaultModel(){return '';}
  function trimText(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 1200) : ''; }

  function sanitizeFreeReading(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var summary = trimText(obj.summary, 200);
    var insight = trimText(obj.insight, 2000);
    var action = trimText(obj.action, 500);
    var disclaimer = trimText(obj.disclaimer, 240) || '이 풀이는 참고용이며, 최종 선택은 본인 몫이에요.';
    if (summary.length < 2 || insight.length < 20 || action.length < 5) return null;
    return { summary: summary, insight: insight, action: action, disclaimer: disclaimer };
  }

  function sanitizeDeepReading(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var summary = trimText(obj.summary, 200);
    var insight = trimText(obj.insight, 2000);
    var action = trimText(obj.action, 500);
    var disclaimer = trimText(obj.disclaimer, 240) || '이 풀이는 참고용이며, 최종 선택과 책임은 본인에게 있어요.';
    if (summary.length < 2 || insight.length < 20 || action.length < 5) return null;
    if (!Array.isArray(obj.deepSections) || obj.deepSections.length < 3) return null;
    var sections = [];
    var checklist = null;
    obj.deepSections.forEach(function (s) {
      if (!s || typeof s !== 'object') return;
      var title = trimText(s.title, 60);
      var body = trimText(s.body, 1500);
      var items = Array.isArray(s.items) ? s.items.map(function (x) { return trimText(x, 240); }).filter(Boolean) : [];
      if (items.length >= 2) {
        if (!checklist) checklist = { title: title || '현실 체크리스트', items: items.slice(0, 3) };
      } else if (body) {
        sections.push({ title: title, body: body });
      }
    });
    if (sections.length < 3 || !checklist || checklist.items.length < 3) return null;
    var titles = ['상황 진단', '숨은 변수와 주의점', '흐름과 선택 기준'];
    var out = sections.slice(0, 3).map(function (s, i) { return { title: s.title || titles[i], body: s.body }; });
    out.push({ title: checklist.title || '현실 체크리스트', items: checklist.items.slice(0, 3) });
    return { summary: summary, insight: insight, action: action, deepSections: out, disclaimer: disclaimer };
  }

function fallback(reason){return {reading:null,source:'local',provider:'local',fallback:true,fallbackReason:reason||'local_only',attempts:0,retried:false};}
function safeTopic(t){var allowed=E().TOPICS_FREE.concat(E().TOPICS_DEEP);return allowed.indexOf(t)>=0?t:'오늘';}
function safeQuestion(q){return typeof q==='string'?q.trim().slice(0,500):'';}
function safeCard(c,i,mode){var d=c&&E().getCard(c.id);if(!d)throw Error('invalid_card');return {id:d.id,nameKo:d.name_ko,nameEn:d.name_en,reversed:false,positionLabel:mode==='free'?'오늘의 한 장':E().SLOT_LABELS[E().SLOTS[i]]||''};}
function retryDelay(opts){
  if(opts&&typeof opts.retryDelayMs==='number')return Math.max(0,opts.retryDelayMs);
  var c=global.TAROTNOTE_CONFIG||{};
  if(typeof c.AI_RETRY_DELAY_MS==='number')return Math.max(0,c.AI_RETRY_DELAY_MS);
  return RETRY_DELAY_MS;
}
function sleep(ms){return new Promise(function(resolve){setTimeout(resolve,ms);});}
function safetyBlocked(q){
  try{
    var e=E();
    return !e||typeof e.detectSafety!=='function'||!!e.detectSafety(q).active;
  }catch(err){return true;}
}

/* v21: 429 응답을 분당 제한(rate_limit)과 일일 한도 마감(quota_exceeded)으로 나눈다.
   Worker는 분당 제한일 때 message에 '1분 뒤에 다시 시도'를, 일일 한도일 때 '오늘/내일'을 담아 준다.
   error 코드가 같아도 message · retry_after(≤120초) · error 이름(rate_limit/daily_limit)으로 구분한다. */
function classifyLimitReason(obj,result){
  var err=String((obj&&obj.error)||'').toLowerCase();
  var msg=String((obj&&(obj.message||obj.error_description||''))||'');
  var retryAfter=0;
  if(obj&&obj.retry_after!==undefined)retryAfter=Number(obj.retry_after)||0;
  if(!retryAfter&&obj&&obj.retryAfter!==undefined)retryAfter=Number(obj.retryAfter)||0;
  if(!retryAfter&&result&&result.headers&&typeof result.headers.get==='function'){
    try{var h=result.headers.get('Retry-After'); if(h)retryAfter=Number(h)||0;}catch(e){}
  }
  if(/rate[_ -]?limit|too[_ -]?many/.test(err))return 'rate_limit';
  // v22: 분당/일일을 판정할 수 없는 429(Google 429의 원인 불명 등)는 일일 한도로 뭉뚱그리지 않는다.
  if(/unknown|unclear|unspecified/.test(err))return 'limit_unknown';
  if(/daily/.test(err))return 'quota_exceeded';
  if(retryAfter>0&&retryAfter<=120)return 'rate_limit';
  if(/1\s*분|잠시\s*(?:몰|뒤|후)|과밀|자주\s*(?:요청|호출)|너무\s*잦/.test(msg))return 'rate_limit';
  if(/quota|resource[ _-]?exhausted/.test(err))return 'quota_exceeded';
  if(/오늘|내일|하루|일일/.test(msg))return 'quota_exceeded';
  return err||'limit_unknown';
}

/* 응답 하나를 판정한다: 성공한 풀이 / 재시도할 일시 오류 / 재시도하면 안 되는 오류 */
function classifyResponse(mode,result,text){
  var obj=null,parsed=true;
  try{obj=JSON.parse(text);}catch(e){parsed=false;}
  var status=typeof result.status==='number'?result.status:(result.ok?200:0);
  if(status===429)return {retryable:false,reason:classifyLimitReason(obj,result)};
  if(!result.ok){
    var reason=(obj&&obj.error)||'proxy_unavailable';
    var retryable=(status>=500||status===408)&&!/quota|rate.limit|resource.exhausted|billing|payment/i.test(reason);
    return {retryable:retryable,reason:reason};
  }
  if(!parsed||!obj||typeof obj!=='object')return {retryable:true,reason:'invalid_response'};
  if(obj.fallback||obj.error){
    var err=obj.error||'proxy_unavailable';
    var noRetry=/quota|rate.limit|resource.exhausted|billing|payment|invalid_request|forbidden_origin/i.test(err);
    return {retryable:!noRetry,reason:err};
  }
  var reading=mode==='free'?sanitizeFreeReading(obj):sanitizeDeepReading(obj);
  if(!reading)return {retryable:true,reason:'invalid_response'};
  return {reading:reading,retryable:false,reason:''};
}

async function attemptOnce(mode,token,payload,timeoutMs){
  var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},timeoutMs||ATTEMPT_TIMEOUT_MS);
  pending.add(controller);
  try{
    if(!proxyEnabled()||generation!==token)return {retryable:false,reason:'consent_revoked'};
    var result=await global.fetch(proxyEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
    var text=await result.text();
    if(!proxyEnabled()||generation!==token)return {retryable:false,reason:'consent_revoked'};
    return classifyResponse(mode,result,text);
  }catch(e){
    if(!proxyEnabled()||generation!==token)return {retryable:false,reason:'consent_revoked'};
    var aborted=e&&(e.name==='AbortError'||/abort/i.test(String(e.message||'')));
    // 네트워크 오류·타임아웃은 일시 오류로 보고 1회 재시도한다.
    return {retryable:true,reason:aborted?'timeout':'proxy_unavailable'};
  }finally{clearTimeout(timer);pending.delete(controller);}
}

async function ask(mode,topic,cards,question,opts){
 opts=opts||{};
 var q=safeQuestion(question);
 if(!proxyEnabled())return fallback('consent_required');
 if(!q)return fallback('empty_question');
 // 안전 가드: 응급·위기 표현이 있으면 AI로 보내지 않는다.
 if(safetyBlocked(q))return fallback('safety_guard');
 if(!Array.isArray(cards)||cards.length!==(mode==='free'?1:3))return fallback('invalid_card');
 var payload;try{payload={mode:mode,topic:safeTopic(topic),question:q,cards:cards.map(function(c,i){return safeCard(c,i,mode);})};}catch(e){return fallback('invalid_card');}
 var token=generation;
 var delayMs=retryDelay(opts);
 var maxAttempts=(opts.retries===0)?1:MAX_ATTEMPTS;
 var attempts=0,lastReason='proxy_unavailable',out=null;
 for(var i=0;i<maxAttempts;i++){
  if(!proxyEnabled()||generation!==token)return fallback('consent_revoked');
  if(i>0){
   if(typeof opts.onRetry==='function'){try{opts.onRetry(i);}catch(e){}}
   await sleep(delayMs);
   if(!proxyEnabled()||generation!==token)return fallback('consent_revoked');
  }
  attempts++;
  out=await attemptOnce(mode,token,payload,opts.timeoutMs);
  if(out&&out.reading)return {reading:out.reading,source:'ai',provider:'worker',fallback:false,fallbackReason:'',attempts:attempts,retried:i>0};
  lastReason=(out&&out.reason)||'proxy_unavailable';
  if(!out||!out.retryable)break;
 }
 var res=fallback(lastReason);
 res.attempts=attempts;
 res.retried=attempts>1;
 return res;
}
function requestFree(card,question,topic,opts){return ask('free',topic,[card],question,opts);}
function requestDeepViaProxy(input,opts){return ask('deep',input.topic,input.cards,input.question,opts);}
function requestDeep(input){var r=E().localDeep(input);r.provider='local';return Promise.resolve(r);}
function requestFollowup(input,firstReading,question){var r=E().localFollowup(input,firstReading,question);r.provider='local';return Promise.resolve(r);}
global.TarotAI={getConsent:getConsent,setConsent:setConsent,proxyEndpoint:proxyEndpoint,proxyEnabled:proxyEnabled,resolve:resolve,getSettings:getSettings,saveSettings:saveSettings,clearSettings:clearSettings,providerLabel:providerLabel,defaultModel:defaultModel,sanitizeFreeReading:sanitizeFreeReading,sanitizeDeepReading:sanitizeDeepReading,requestFree:requestFree,requestDeepViaProxy:requestDeepViaProxy,requestDeep:requestDeep,requestFollowup:requestFollowup};
})(window);
