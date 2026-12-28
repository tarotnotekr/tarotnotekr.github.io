/* TarotNote v14: 기본은 기기 안 자체 풀이. 'AI 맞춤 풀이 받기'를 선택한 페이지만
   입력한 고민·주제·카드를 무료 Gemini 중계 Worker로 보내 맞춤 풀이를 받는다. */
(function(global){
'use strict';
var consent=false, pending=new Set(), generation=0;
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
function providerLabel(provider){return provider==='worker'?'Gemini 무료 AI 맞춤 풀이':'기기 내 풀이';}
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

function fallback(reason){return {reading:null,source:'local',provider:'local',fallback:true,fallbackReason:reason||'local_only'};}
function safeTopic(t){var allowed=E().TOPICS_FREE.concat(E().TOPICS_DEEP);return allowed.indexOf(t)>=0?t:'오늘';}
function safeQuestion(q){return typeof q==='string'?q.trim().slice(0,500):'';}
function safeCard(c,i,mode){var d=c&&E().getCard(c.id);if(!d)throw Error('invalid_card');return {id:d.id,nameKo:d.name_ko,nameEn:d.name_en,reversed:false,positionLabel:mode==='free'?'오늘의 한 장':E().SLOT_LABELS[E().SLOTS[i]]||''};}
async function ask(mode,topic,cards,question){
 var q=safeQuestion(question);
 if(!proxyEnabled())return fallback('consent_required');
 if(!q)return fallback('empty_question');
 if(!Array.isArray(cards)||cards.length!==(mode==='free'?1:3))return fallback('invalid_card');
 var payload;try{payload={mode:mode,topic:safeTopic(topic),question:q,cards:cards.map(function(c,i){return safeCard(c,i,mode);})};}catch(e){return fallback('invalid_card');}
 var controller=new AbortController(), token=generation, timer=setTimeout(function(){controller.abort();},28000);
 pending.add(controller);
 try{
  if(!proxyEnabled())return fallback('consent_required');
  var result=await global.fetch(proxyEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!proxyEnabled()||generation!==token)return fallback('consent_revoked');
  var obj=JSON.parse(await result.text());if(!proxyEnabled()||generation!==token)return fallback('consent_revoked');
  if(!result.ok||!obj||obj.fallback||obj.error)return fallback((obj&&obj.error)||'proxy_unavailable');
  var reading=mode==='free'?sanitizeFreeReading(obj):sanitizeDeepReading(obj);
  return reading?{reading:reading,source:'ai',provider:'worker',fallback:false}:fallback('invalid_response');
 }catch(e){return fallback('proxy_unavailable');}finally{clearTimeout(timer);pending.delete(controller);}
}
function requestFree(card,question,topic){return ask('free',topic,[card],question);}
function requestDeepViaProxy(input){return ask('deep',input.topic,input.cards,input.question);}
function requestDeep(input){var r=E().localDeep(input);r.provider='local';return Promise.resolve(r);}
function requestFollowup(input,firstReading,question){var r=E().localFollowup(input,firstReading,question);r.provider='local';return Promise.resolve(r);}
global.TarotAI={getConsent:getConsent,setConsent:setConsent,proxyEndpoint:proxyEndpoint,proxyEnabled:proxyEnabled,resolve:resolve,getSettings:getSettings,saveSettings:saveSettings,clearSettings:clearSettings,providerLabel:providerLabel,defaultModel:defaultModel,sanitizeFreeReading:sanitizeFreeReading,sanitizeDeepReading:sanitizeDeepReading,requestFree:requestFree,requestDeepViaProxy:requestDeepViaProxy,requestDeep:requestDeep,requestFollowup:requestFollowup};
})(window);
