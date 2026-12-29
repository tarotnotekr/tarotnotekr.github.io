#!/usr/bin/env node
/* 타로노트 로컬 엔진·AI 맞춤 풀이 자체 점검 (Node 18+)
   실행: node tools/test_engine.js
   브라우저 전역(window, localStorage, fetch)을 흉내 내어 engine.js / ai.js를 실제로 실행합니다. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function load(rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  vm.runInThisContext(code, { filename: rel });
}

const store = {};
global.window = global;
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

load('config.js');
load('data/samples.js');
load('data/cards.js');
load('engine.js');
load('ai.js');

const E = global.TarotEngine;
const AI = global.TarotAI;
const CARDS = global.TAROT_CARDS;

let failures = 0;
const fail = (msg) => { failures++; if (failures <= 40) console.log('FAIL:', msg); };
const assert = (cond, msg) => { if (!cond) fail(msg); };

/* 1. 데이터 기본 점검 */
assert(CARDS.length === 22, 'card count 22');
const ids = new Set(CARDS.map((c) => c.id));
assert(ids.size === 22, 'unique ids');

/* 2. 무료 1장: 22장 모두 키워드 유무와 무관하게 동작 */
for (const c of CARDS) {
  const r1 = E.localFree(c, '', '오늘');
  assert(r1.view.length > 20 && r1.act.length > 5, 'free empty q ' + c.id);
  const r2 = E.localFree(c, '요즘 야근이 많아서 회사 가기 싫어요', '일·진로');
  assert(r2.view.includes('야근'), 'free keyword echo ' + c.id);
  assert(!E.contentIssues({ view: r2.view, act: r2.act }).length, 'free forbidden ' + c.id);
}

/* 3. 심층 3장: 22×21×20 조합 전부 검증 */
let n = 0;
let maxLen = { pattern: 0, connection_story: 0, watch_out: 0 };
const questions = ['', '요즘 마음이 복잡해요', '이직할까요? 다음 달부터 아이를 6시에 데리러 가야 해요. 요즘 주 4일 야근해요.'];
for (const a of CARDS) for (const b of CARDS) for (const d of CARDS) {
  if (a.id === b.id || b.id === d.id || a.id === d.id) continue;
  n++;
  const q = questions[n % questions.length];
  const input = E.buildInput(q, '마음·건강', [a, b, d]);
  const out = E.localDeep(input);
  const issues = E.checkReadingQuality(out.reading, input);
  if (issues.length) fail(`deep ${a.id}/${b.id}/${d.id}: ${issues.join(' | ')}`);
  maxLen.pattern = Math.max(maxLen.pattern, out.reading.pattern.length);
  maxLen.connection_story = Math.max(maxLen.connection_story, out.reading.connection_story.length);
  maxLen.watch_out = Math.max(maxLen.watch_out, out.reading.watch_out.length);
  if (n % 97 === 0) {
    const fu = E.localFollowup(input, out.reading, '회사 동료에게 어떻게 말하면 좋을까요?');
    const issues2 = E.checkFollowupQuality(fu.followup);
    if (issues2.length) fail(`followup ${a.id}/${b.id}/${d.id}: ${issues2.join(' | ')}`);
  }
}
assert(n === 9240, 'combo count ' + n);
console.log('deep combos checked:', n, 'max lengths:', maxLen);

/* 4. 샘플 조합 A/B/C */
const sampleQ = '이직할까요? 지금 회사 일은 좋은데, 다음 달부터 아이를 오후 6시까지 데리러 가야 해요. 요즘 주 4일 야근해요.';
const combos = [['A', ['major-11', 'major-09', 'major-17']], ['B', ['major-15', 'major-16', 'major-14']], ['C', ['major-00', 'major-12', 'major-07']]];
for (const [key, cardIds] of combos) {
  const picked = cardIds.map(E.getCard);
  const input = E.buildInput(sampleQ, '일·커리어', picked);
  const out = E.localDeep(input);
  assert(out.source === 'sample' && out.sampleKey === key, 'sample match ' + key + ' got ' + out.source + '/' + out.sampleKey);
  assert(E.checkReadingQuality(out.reading, input).length === 0, 'sample schema ' + key);
  // 다른 질문에서는 샘플이 아니라 일반 엔진으로
  const input2 = E.buildInput('오늘 기분이 조금 가라앉아요', '마음·건강', picked);
  const out2 = E.localDeep(input2);
  assert(out2.source === 'local', 'non-sample context should use local engine ' + key);
  // 꼬리질문: 스펙 예시 질문과 일치하면 샘플 답변
  const firstQ = Object.keys(global.TAROT_SAMPLES.combos.find((c) => c.key === key).followups)[0];
  const fuSample = E.localFollowup(input, out.reading, firstQ);
  assert(fuSample.source === 'sample', 'sample followup ' + key);
  assert(E.checkFollowupQuality(fuSample.followup).length === 0, 'sample followup schema ' + key);
  const fuOther = E.localFollowup(input, out.reading, '이걸 다음 주에 어떻게 해볼까요?');
  assert(fuOther.source === 'local' && E.checkFollowupQuality(fuOther.followup).length === 0, 'local followup on sample combo ' + key);
  // suggested_followups 개수/다른 각도
  assert(new Set(out.reading.suggested_followups).size === 3, 'followups distinct ' + key);
}

/* 5. AI 연결: 설정 없음 → 로컬 */
assert(AI.resolve().mode === 'local', 'default mode local');

const q1='이직 면접 전에 무엇을 준비할까요?', q2='이직 제안을 받은 뒤 무엇을 확인할까요?', q3='답장이 늦어요', q4='확인 안 된 계좌로 송금할까요?', q5='팀 분위기와 새 직무 중 고민해요';
for(const c of CARDS){
 const qs=[q1,q2,q3,q4,q5];
 const acts=qs.map(q=>E.localFree(c,q,'오늘').act);
 assert(new Set(acts).size===5,'five contexts '+c.id);
 assert(acts[0].includes('면접 전')&&acts[1].includes('서면')&&acts[2].includes('확인 시간')&&acts[3].includes('송금을 보류')&&acts[4].includes('팀 분위기'),'specific guidance '+c.id);
}
for(const q of [q1,q2,q3,q4,q5]){const outs=CARDS.map(c=>{const r=E.localFree(c,q,'오늘');return r.act+' '+r.cardView;});assert(new Set(outs).size===22,'card differentiated '+q);}
(async()=>{
 const marker='SYNTHETIC_PRIVATE_01234';
 let calls=[];let respond;
 const mock={summary:'일반 카드 참고 풀이',insight:'카드의 상징을 돌아보며 지금 확인할 수 있는 기준을 적어 보세요.',action:'확인할 사실 한 가지를 적어 보세요.',disclaimer:'참고용 풀이입니다.',deepSections:[{title:'상황 진단',body:'카드 상징 참고'},{title:'주의점',body:'카드 상징 참고'},{title:'기준',body:'카드 상징 참고'},{title:'체크리스트',items:['하나 확인','둘 확인','셋 확인']}]};
 global.fetch=async (url,opts)=>{calls.push({url,body:JSON.parse(opts.body),opts});return {ok:true,text:async()=>JSON.stringify(mock)};};
 assert(!AI.proxyEnabled(),'consent default off');
 assert(AI.proxyEndpoint()==='https://tarotnote-ai-proxy.tarotnote-api.workers.dev/reading','worker endpoint configured');
 const input=E.buildInput(marker,'일·커리어',CARDS.slice(0,3));
 await AI.requestFree(CARDS[0],marker,'일·진로');await AI.requestDeepViaProxy(input);await AI.requestDeep(input);await AI.requestFollowup(input,E.localDeep(input).reading,marker);
 assert(calls.length===0,'no consent zero AI requests');
 AI.setConsent(true);
 assert(AI.proxyEnabled(),'consent enables AI');
 const free=await AI.requestFree(CARDS[0],marker,'일·진로');
 assert(free.source==='ai'&&free.provider==='worker'&&free.reading&&free.reading.summary==='일반 카드 참고 풀이','free AI reading accepted');
 assert(calls.length===1,'free request sent');
 assert(calls[0].url==='https://tarotnote-ai-proxy.tarotnote-api.workers.dev/reading','worker reading url');
 assert(calls[0].body.mode==='free'&&calls[0].body.topic==='일·진로'&&calls[0].body.question===marker,'question+topic sent with consent');
 assert(calls[0].body.cards.length===1&&Object.keys(calls[0].body.cards[0]).sort().join(',')==='id,nameEn,nameKo,positionLabel,reversed','card fields only');
 assert(calls[0].opts.credentials==='omit'&&calls[0].opts.referrerPolicy==='no-referrer','network minimization');
 const deep=await AI.requestDeepViaProxy({...input,question:marker,topic:'일·커리어'});
 assert(deep.source==='ai'&&deep.reading&&deep.reading.deepSections.length===4,'deep AI reading accepted');
 assert(calls.length===2&&calls[1].body.mode==='deep'&&calls[1].body.question===marker&&calls[1].body.cards.length===3,'deep sends question + 3 cards');
 const fu=await AI.requestFollowup(input,E.localDeep(input).reading,marker);
 assert(calls.length===2&&fu.source==='local'&&fu.followup&&fu.provider==='local','followup stays local');
 const longQ='가'.repeat(650);
 await AI.requestFree(CARDS[0],longQ,'오늘');
 assert(calls[2].body.question.length===500,'question capped at 500');
 await AI.requestFree(CARDS[0],'   ','오늘');
 assert(calls.length===3,'empty question not sent');
 await AI.requestFree(CARDS[0],'질문','해킹');
 assert(calls[3].body.topic==='오늘','unknown topic sanitized');
 global.fetch=async()=>({ok:false,status:429,text:async()=>JSON.stringify({error:'quota_exceeded',fallback:true})});
 const quota=await AI.requestFree(CARDS[0],marker,'오늘');
 assert(quota.source==='local'&&quota.fallback&&quota.fallbackReason==='quota_exceeded','quota error falls back to local');
 global.fetch=async()=>({ok:true,text:async()=>JSON.stringify({summary:'x',insight:'short',action:'y'})});
 const bad=await AI.requestFree(CARDS[0],marker,'오늘');
 assert(bad.source==='local'&&bad.fallbackReason==='invalid_response','invalid response falls back to local');
 global.fetch=async()=>new Promise(r=>{respond=r;});
 let pending=AI.requestFree(CARDS[0],marker,'오늘');AI.setConsent(false);respond({ok:true,text:async()=>JSON.stringify(mock)});
 assert((await pending).source==='local','revocation discards pending response');
 assert(!AI.proxyEnabled(),'revoke off');
 if(failures)process.exitCode=1;else console.log('PASS: 9,240 combinations; 110 context/card variations; consent-gated question+topic+card AI request, fallbacks, revocation. All network responses mocked.');
})().catch(e=>{console.error(e);process.exitCode=1;});
