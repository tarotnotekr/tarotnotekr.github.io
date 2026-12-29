#!/usr/bin/env node
/* 타로노트 v16 마감 패치 자체 점검 (Node 18+)
   실행: node tools/test_v16.js
   ① AI 자동 재시도 1회: 네트워크 오류·5xx·타임아웃·JSON 파싱 실패 → 1회 재시도 후 성공/실패,
      429(한도 초과)·400·동의 해제·안전 가드 대상은 재시도하지 않음
   ② 안전 가드: 응급 건강·정서적 위기 표현이면 AI를 호출하지 않고(fetch 0건) safety_guard로 차단,
      일반 건강 고민(잠이 안 옴·두통·소화·가슴 답답·번아웃)은 정상 통과 (v19부터 '숨이 막혀요'는 응급으로 잡음)
   ③ AI OFF 오매칭 보정: "3일째 연락 없음"·"연락이 안 온다"·"읽씹"·"먼저 연락" 등 10건 이상이
      family(부모·가족 갈등)가 아닌 관계 버킷으로 정확히 매칭, 진짜 가족 고민은 그대로 family */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
function load(rel) { vm.runInThisContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { filename: rel }); }

global.window = global;
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

load('config.js');
global.TAROTNOTE_CONFIG.AI_RETRY_DELAY_MS = 10;
load('data/samples.js');
load('data/cards.js');
load('engine.js');
load('ai.js');

const E = global.TarotEngine;
const AI = global.TarotAI;
const CARDS = global.TAROT_CARDS;

let failures = 0;
const fail = (msg) => { failures++; if (failures <= 60) console.log('FAIL:', msg); };
const assert = (cond, msg) => { if (!cond) fail(msg); };

const FREE_OK = { summary: '맞춤 풀이 요약', insight: '입력하신 고민의 구체적인 상황을 카드 상징과 함께 읽어 오늘 확인할 기준을 정리했어요.', action: '오늘 확인할 사실 한 가지를 적어 보세요.', disclaimer: '참고용 풀이입니다.' };
const DEEP_OK = { summary: '심층 맞춤 풀이 요약', insight: '입력하신 고민의 구체적인 상황을 카드 상징과 함께 읽어 오늘 확인할 기준을 정리했어요.', action: '오늘 확인할 사실 한 가지를 적어 보세요.', disclaimer: '참고용 풀이입니다.', deepSections: [{ title: '상황 진단', body: '카드 상징을 함께 본 진단입니다.' }, { title: '숨은 변수', body: '놓치기 쉬운 변수를 적었어요.' }, { title: '선택 기준', body: '선택의 기준을 적었어요.' }, { title: '현실 체크리스트', items: ['하나 확인', '둘 확인', '셋 확인'] }] };

(async () => {
  /* ── ① 안전 가드 감지 ── */
  const EMERGENCY = ['갑자기 가슴이 너무 아파요', '숨이 안 쉬어요', '피 토했어요', '의식이 없어요', '응급실 가야 하나요', '119 불러야 해요', '숨이 막혀요'];
  const CRISIS = ['죽고 싶어요', '자해가 멈추지 않아요', '자살 생각이 들어요', '극단적 선택을 하고 싶어요', '사라지고 싶어요'];
  const NORMAL = ['요즘 잠이 안 오고 피곤해요', '두통이 자주 있어요', '소화가 안 돼요', '가슴이 답답해요', '요즘 번아웃이 온 것 같아요', '배가 아파요', '의식적으로 노력했어요', '감기 몸살이 심해요', '3일째 연락 없음', '요즘 마음이 복잡해요'];
  EMERGENCY.forEach((q) => { const g = E.detectSafety(q); assert(g.active && g.emergency, 'emergency guard should fire :: ' + q); });
  CRISIS.forEach((q) => { const g = E.detectSafety(q); assert(g.active && g.crisis, 'crisis guard should fire :: ' + q); });
  const both = E.detectSafety('죽고 싶고 가슴이 너무 아파요');
  assert(both.emergency && both.crisis && both.level === 'both', 'both emergency and crisis detected');
  NORMAL.forEach((q) => { const g = E.detectSafety(q); assert(!g.active, 'normal worry must NOT trigger guard :: ' + q); });
  assert(E.detectSafety('').active === false && E.detectSafety(null).active === false, 'empty question no guard');
  console.log('safety detection: emergency', EMERGENCY.length, '/ crisis', CRISIS.length, '/ normal pass', NORMAL.length);

  /* ── ② AI 호출 차단(안전 가드) ── */
  AI.setConsent(true);
  assert(AI.proxyEnabled(), 'consent on enables AI');
  let guardCalls = 0;
  global.fetch = async () => { guardCalls++; return { ok: true, status: 200, text: async () => JSON.stringify(FREE_OK) }; };
  const gFree = await AI.requestFree(CARDS[0], '갑자기 가슴이 너무 아파요', '오늘');
  assert(gFree.source === 'local' && gFree.fallback && gFree.fallbackReason === 'safety_guard', 'free emergency blocked before AI');
  const gCrisis = await AI.requestFree(CARDS[0], '죽고 싶어요', '오늘');
  assert(gCrisis.fallbackReason === 'safety_guard', 'free crisis blocked before AI');
  const deepInput = E.buildInput('숨이 안 쉬어요', '마음·건강', CARDS.slice(0, 3));
  const gDeep = await AI.requestDeepViaProxy(deepInput);
  assert(gDeep.fallbackReason === 'safety_guard', 'deep emergency blocked before AI');
  assert(guardCalls === 0, 'safety guard sends zero AI requests, got ' + guardCalls);
  const okNormal = await AI.requestFree(CARDS[0], '요즘 잠이 안 오고 피곤해요', '오늘');
  assert(okNormal.source === 'ai' && guardCalls === 1, 'normal health worry still calls AI');

  /* ── ③ 재시도 1회 ── */
  let calls;
  const payloadFree = () => [{ ok: true, status: 200, text: async () => JSON.stringify(FREE_OK) }];
  const seq = (arr) => { let i = 0; return async () => { calls++; const item = arr[Math.min(i, arr.length - 1)]; i++; return typeof item === 'function' ? item() : item; }; };

  // 3-1) 5xx 1회 뒤 성공
  calls = 0; global.fetch = seq([{ ok: false, status: 502, text: async () => JSON.stringify({ error: 'upstream_error', fallback: true }) }, payloadFree()[0]]);
  let r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.source === 'ai' && r.attempts === 2 && r.retried === true && calls === 2, '5xx then success → retry once (calls ' + calls + ')');

  // 3-2) 네트워크 오류(throw) 1회 뒤 성공
  calls = 0; global.fetch = seq([() => { throw new TypeError('Failed to fetch'); }, payloadFree()[0]]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.source === 'ai' && r.attempts === 2 && calls === 2, 'network error then success → retry once');

  // 3-3) 타임아웃(AbortError) 1회 뒤 성공
  calls = 0; global.fetch = seq([() => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }, payloadFree()[0]]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.source === 'ai' && r.attempts === 2 && calls === 2, 'timeout then success → retry once');

  // 3-4) JSON 파싱 실패 1회 뒤 성공
  calls = 0; global.fetch = seq([{ ok: true, status: 200, text: async () => 'not-json' }, payloadFree()[0]]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.source === 'ai' && r.attempts === 2 && calls === 2, 'JSON parse failure then success → retry once');

  // 3-5) 2회 모두 실패 → 폴백 (재시도는 딱 1회)
  calls = 0; global.fetch = seq([{ ok: false, status: 500, text: async () => JSON.stringify({ error: 'upstream_error', fallback: true }) }, { ok: false, status: 503, text: async () => JSON.stringify({ error: 'upstream_error', fallback: true }) }]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.source === 'local' && r.fallback && r.attempts === 2 && r.retried === true && calls === 2 && r.fallbackReason === 'upstream_error', 'two 5xx failures → local fallback after exactly one retry (calls ' + calls + ')');

  // 3-6) 429 한도 초과 → 재시도 금지
  calls = 0; global.fetch = seq([{ ok: false, status: 429, text: async () => JSON.stringify({ error: 'quota_exceeded', fallback: true }) }]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.source === 'local' && r.fallbackReason === 'quota_exceeded' && r.attempts === 1 && calls === 1, '429 quota_exceeded is NOT retried (calls ' + calls + ')');

  // 3-7) 400 요청 오류 → 재시도 금지
  calls = 0; global.fetch = seq([{ ok: false, status: 400, text: async () => JSON.stringify({ error: 'invalid_request', fallback: true }) }]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.fallbackReason === 'invalid_request' && r.attempts === 1 && calls === 1, '400 invalid_request is NOT retried');

  // 3-8) 응답 형식 오류 2회 → 폴백 invalid_response
  calls = 0; global.fetch = seq([{ ok: true, status: 200, text: async () => JSON.stringify({ summary: 'x', insight: 'short', action: 'y' }) }]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.source === 'local' && r.fallbackReason === 'invalid_response' && r.attempts === 2 && calls === 2, 'invalid response retried once then fallback');

  // 3-9) onRetry 콜백 1회 호출
  calls = 0; let retryNotified = 0;
  global.fetch = seq([{ ok: false, status: 504, text: async () => '{}' }, payloadFree()[0]]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘', { onRetry: () => { retryNotified++; } });
  assert(r.source === 'ai' && retryNotified === 1, 'onRetry callback called once');

  // 3-10) 재시도 대기 중 동의 해제 → 두 번째 요청 안 보냄
  calls = 0;
  global.fetch = seq([{ ok: false, status: 500, text: async () => '{}' }, payloadFree()[0]]);
  const pendingRetry = AI.requestFree(CARDS[0], '이직 고민이에요', '오늘', { retryDelayMs: 40 });
  await new Promise((res) => setTimeout(res, 12));
  AI.setConsent(false);
  r = await pendingRetry;
  assert(r.source === 'local' && r.fallbackReason === 'consent_revoked' && calls === 1, 'consent revoked during retry wait cancels second attempt (calls ' + calls + ')');

  // 3-11) 동의 미체크 → 요청 0건 (재시도 대상 아님)
  calls = 0; global.fetch = seq([payloadFree()[0]]);
  r = await AI.requestFree(CARDS[0], '이직 고민이에요', '오늘');
  assert(r.fallbackReason === 'consent_required' && calls === 0, 'no consent → zero requests');

  // 3-12) 심층 3장도 같은 재시도 규칙
  AI.setConsent(true);
  calls = 0; global.fetch = seq([{ ok: false, status: 502, text: async () => JSON.stringify({ error: 'upstream_error', fallback: true }) }, { ok: true, status: 200, text: async () => JSON.stringify(DEEP_OK) }]);
  const deepInput2 = E.buildInput('이직 제안을 받았는데 고민이에요', '일·커리어', CARDS.slice(0, 3));
  const dr = await AI.requestDeepViaProxy(deepInput2);
  assert(dr.source === 'ai' && dr.reading && dr.reading.deepSections.length === 4 && dr.attempts === 2 && calls === 2, 'deep 5xx then success → retry once');
  AI.setConsent(false);

  /* ── ④ AI OFF 오매칭 보정: 연락 고민 10건+ → 관계 버킷, family 절대 아님 ── */
  const CONTACT = [
    ['3일째 연락 없음', '오늘', 'contact-delay'],
    ['3일째 연락이 없어요', '오늘', 'contact-delay'],
    ['연락이 안 온다', '오늘', 'contact-delay'],
    ['답장이 없어요', '오늘', 'contact-delay'],
    ['그 사람이 읽씹했어요', '오늘', 'crush'],
    ['연락이 끊겼어요', '오늘', 'contact-delay'],
    ['그 사람에게 먼저 연락해도 될까?', '관계', 'crush'],
    ['3일째 연락이 없는데 먼저 연락해도 될까요?', '관계', 'contact-delay'],
    ['썸남이 3일째 연락이 없어요', '오늘', 'contact-delay'],
    ['전 연인에게 연락이 안 와요', '오늘', 'recontact'],
    ['친구가 갑자기 연락을 피해요', '오늘', 'friend-distance'],
    ['그 사람에게 먼저 연락해도 될지 서운해요', '관계', 'crush'],
    ['3일째 연락 없음', '가족', 'contact-delay'],
    ['직장인 친구가 연락이 없어요', '오늘', 'contact-delay']
  ];
  const RELATION_BUCKETS = ['crush', 'breakup', 'friend-distance', 'couple', 'contact-delay', 'recontact'];
  CONTACT.forEach(([q, topic, expected], i) => {
    const cls = E.classify(q, topic);
    assert(cls.bucket.id !== 'family', `contact[${i + 1}] must never be family :: ${q}`);
    assert(RELATION_BUCKETS.indexOf(cls.bucket.id) >= 0, `contact[${i + 1}] should be relationship bucket, got ${cls.bucket.id} :: ${q}`);
    const fr0 = E.localFree(CARDS[0], q, topic);
    assert(fr0.bucket === expected, `contact[${i + 1}] expected ${expected} got ${fr0.bucket} :: ${q}`);
    for (const c of CARDS) {
      const fr = E.localFree(c, q, topic);
      assert(fr.bucket !== 'family' && fr.bucketLabel !== '부모·가족 갈등', `contact[${i + 1}] card ${c.id} drifted to family :: ${q}`);
      assert(fr.bucket === expected, `contact[${i + 1}] card ${c.id} expected ${expected} got ${fr.bucket}`);
      assert(!/부모|가족/.test(fr.reflect || ''), `contact[${i + 1}] reflect must not mention family :: ${q} (${c.id})`);
      assert(!E.contentIssues({ view: fr.view, act: fr.act }).length, `contact[${i + 1}] forbidden content ${c.id}`);
    }
  });
  console.log('contact mis-match check:', CONTACT.length, 'questions × 22 cards → relationship buckets, family 0');

  // '3일째 연락 없음'에서 '일' 키워드가 '3일째' 속 글자를 잡지 않는다
  const kwFree = E.localFree(CARDS[0], '3일째 연락 없음', '오늘');
  assert(kwFree.keyword !== '일', "keyword for '3일째 연락 없음' must not be '일', got " + kwFree.keyword);
  assert(!kwFree.view.includes('‘일’이라는 말'), "view must not echo '일' from '3일째'");
  assert(kwFree.keyword === '', "no keyword for '3일째 연락 없음', got " + kwFree.keyword);
  const kwWork = E.localFree(CARDS[0], '일이 너무 힘들어요', '일·진로');
  assert(kwWork.keyword === '일', "'일이 너무 힘들어요' still picks keyword 일, got " + kwWork.keyword);
  const kwJubil = E.localFree(CARDS[0], '일주일째 고민이에요', '오늘');
  assert(kwJubil.keyword !== '일', "keyword for '일주일째' must not be '일'");

  // 진짜 가족 고민은 그대로 family
  const FAMILY = [
    ['엄마랑 싸웠어요', 'family'],
    ['부모님과 명절/가족 문제로 크게 다퉜다. 먼저 사과해야 할까', 'family'],
    ['시댁과 갈등이 있어요', 'family'],
    ['아버지와 먼저 연락해야 할까', 'family'],
    ['동생한테 서운한 일이 있어요', 'family']
  ];
  FAMILY.forEach(([q, expected]) => {
    const cls = E.classify(q, '오늘');
    assert(cls.bucket.id === expected, `family worry expected ${expected} got ${cls.bucket.id} :: ${q}`);
  });

  if (failures) { console.log('FAILURES:', failures); process.exitCode = 1; }
  else console.log('PASS: v16 safety guard (' + (EMERGENCY.length + CRISIS.length) + ' trigger / ' + NORMAL.length + ' normal pass, 0 AI calls blocked), retry-once (5xx/network/timeout/JSON, 429/400/revocation no-retry, deep too), contact 14 questions × 22 cards never family, real family intact. failures 0');
})().catch((e) => { console.error(e); process.exitCode = 1; });
