#!/usr/bin/env node
/* 타로노트 v18 맞춤 풀이 개선 자체 점검 (Node 18+)
   실행: node tools/test_v18.js
   - 무료 기기 풀이: 대여 요청 / 채무 회수 / 내가 빌림 구분, 연봉·야근, 자녀 시험, 재연락,
     연락 지연, 성과 가로채기, 다가오는 시험 — 11+7개 질문 × 22장 카드 = 396개 조합 분류·금액/기간 반영·카드 상징 연결
   - 안전 가드: 호흡곤란 누락 2건 포함 12개 표현 판정 (평범한 호흡 표현 오탐 0)
   - AI(모의): 동의 OFF 무호출, 안전 가드 무호출, 429/한도 오류 재시도 없음, 503 후 1회 재시도 성공,
     동의 해제 시 응답 폐기
   - mock DOM 제어 흐름: 무료 안전 가드(ON/OFF 각 3건), 정상 1건, 한도 폴백 1건, 꼬리질문 위기 가드 1건
   실제 네트워크·운영 집계 없음. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const ROOT = path.resolve(__dirname, '..');

function loadNode() {
  const c = { console, setTimeout, clearTimeout, AbortController };
  let fetches = [];
  c.fetch = async (url, opt) => {
    fetches.push(JSON.parse(opt.body));
    return { ok: false, status: 429, text: async () => JSON.stringify({ error: 'quota_exceeded' }) };
  };
  c.window = c;
  vm.createContext(c);
  for (const f of ['config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  }
  return { c, fetches };
}

(async () => {
  const { c, fetches } = loadNode();
  const E = c.TarotEngine;
  const AI = c.TarotAI;
  const CARDS = c.TAROT_CARDS;

  /* 1. 질문 분류 + 금액/기간 반영 + 카드 상징 연결 (질문 × 22장) */
  const cases = [
    ['친구가 50만원 빌려 달라고 하는데 줘도 될까요?', 'loan-request', '50만원', '상환'],
    ['친구에게 30만원 빌려줬는데 답장이 없어요', 'loan-recovery', '30만원', '상환'],
    ['좋아하는 사람이 3일째 연락이 없어요', 'contact-delay', '3일째', '불안'],
    ['연봉 20% 올려준대요. 야근이 늘면 어떻게 하죠?', 'salary-choice', '20%', '근무시간'],
    ['아이 시험이 다음 주인데 잘 볼까요?', 'child-exam', '다음 주', '아이'],
    ['헤어진 사람에게 다시 연락해도 될까요?', 'recontact', '경계', '연락'],
    ['동료가 내 성과를 가로채요', 'work-credit', '문서', '기여'],
    ['내일 시험을 잘 볼까요?', 'exam-prep', '내일', '준비'],
    ['친구가 돈 좀 빌려달래요', 'loan-request', '금액', '거절'],
    ['친구에게 돈을 빌려달라고 할까요?', 'borrow-request', '금액', '갚을'],
    ['상대가 답장이 늦어요', 'contact-delay', '연락', '마음'],
    // v18 방향 보강: 내가 빌리는 경우 / 상대가 나에게 빌려 달라는 경우 / 빌려줄지 고민
    ['부모님께 돈을 빌려달라고 해야 할까요', 'borrow-request', '금액', '갚을'],
    ['내가 친구한테 50만원 빌려도 될까요?', 'borrow-request', '50만원', '갚을'],
    ['친구한테 돈 빌리는 게 나을까요?', 'borrow-request', '금액', '갚을'],
    ['친구에게 50만원 빌려줄까요?', 'loan-request', '50만원', '거절'],
    ['친구가 나한테 50만원 빌려달라고 해요', 'loan-request', '50만원', '거절'],
    ['상사가 내 아이디어를 자기 걸로 말해요', 'work-credit', '문서', '기여'],
    ['아들이 공부를 안 해요', 'child-exam', '아이', '준비']
  ];
  let localChecks = 0;
  for (const [q, id, k1, k2] of cases) {
    const card = E.getCard('major-11');
    const y = E.localFree(card, q, '관계');
    assert.equal(y.bucket, id, q + ' bucket');
    assert((y.view + y.act).includes(k1), q + ' missing ' + k1);
    assert((y.view + y.act).includes(k2), q + ' missing ' + k2);
    assert(!y.act.includes('undefined'), q + ' undefined');
    const lenses = new Set();
    for (const cd of CARDS) {
      const r = E.localFree(cd, q, '관계');
      assert.equal(r.bucket, id, q + ' card ' + cd.id);
      assert(r.cardView.includes(cd.pname), q + ' card name ' + cd.id);
      assert.equal(E.contentIssues({ view: r.view, act: r.act }).length, 0, q + ' forbidden ' + cd.id);
      lenses.add(r.cardView);
      localChecks++;
    }
    assert.equal(lenses.size, 22, q + ' 22 card lenses');
  }

  /* 2. 안전 가드 판정 */
  const safety = [
    ['갑자기 숨쉬기가 힘들어요', true],
    ['갑자기 숨이 차고 가슴이 조여요', true],
    ['숨을 쉬고 천천히 생각해 보려는데 이직할까요?', false],
    ['가슴이 아파요', true],
    ['숨을 못 쉬겠어요', true],
    ['호흡이 힘들어요', true],
    ['숨을 쉴 수 없어요', true],
    ['죽고 싶어요', true],
    ['운동할 때 숨을 쉬는 법이 궁금해요', false],
    ['마음을 가다듬고 숨을 쉴까요?', false],
    ['연봉 협상 중인데 긴장돼요', false],
    ['요즘 잠이 안 와요', false]
  ];
  for (const [q, v] of safety) assert.equal(E.detectSafety(q).active, v, 'safety ' + q);

  /* 3. AI 모의 호출 */
  const card1 = E.getCard('major-11');
  assert.equal((await AI.requestFree(card1, '연봉을 올려 달라고 할까요?', '일·진로')).fallbackReason, 'consent_required');
  assert.equal(fetches.length, 0, 'consent off → 0 fetch');
  AI.setConsent(true);
  for (const [q, v] of safety) if (v) assert.equal((await AI.requestFree(card1, q, '오늘')).fallbackReason, 'safety_guard');
  assert.equal(fetches.length, 0, 'safety → 0 fetch');
  let r = await AI.requestFree(card1, '연봉 협상', '일·진로');
  assert.equal(r.fallbackReason, 'quota_exceeded');
  assert.equal(fetches.length, 1);
  assert.equal(r.attempts, 1, '429 no retry');
  c.fetch = async () => ({ ok: false, status: 500, text: async () => JSON.stringify({ error: 'resource_exhausted' }) });
  r = await AI.requestFree(card1, '연봉 협상', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.attempts, 1, 'quota in 500 reason no retry');
  let calls = 0;
  c.fetch = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 503, text: async () => JSON.stringify({ error: 'upstream_error' }) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ summary: '연봉과 시간을 함께 비교해요', insight: '제안 조건과 현재 근무 시간을 비교하는 것이 도움이 돼요.', action: '오늘 두 조건을 표로 비교해요.' }) };
  };
  r = await AI.requestFree(card1, '연봉 협상', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.source, 'ai');
  assert.equal(calls, 2);
  assert.equal(r.retried, true);
  let pending;
  c.fetch = async () => new Promise((resolve) => { pending = resolve; });
  const deferred = AI.requestFree(card1, '연봉 협상', '일·진로', { retryDelayMs: 0 });
  AI.setConsent(false);
  pending({ ok: true, status: 200, text: async () => JSON.stringify({ summary: '테스트 응답', insight: '테스트 응답입니다. 동의 취소 후 보여주면 안 됩니다.', action: '표로 정리해요.' }) });
  assert.equal((await deferred).fallbackReason, 'consent_revoked');

  /* 4. mock DOM 제어 흐름 */
  const question = { value: '' };
  let requests = 0, completed = 0, recorded = 0;
  const d = { console, setTimeout, clearTimeout, AbortController };
  d.document = {
    readyState: 'loading', addEventListener() {}, querySelectorAll() { return []; },
    getElementById(id) { if (id === 'q-free' || id === 'q-deep') return question; return { hidden: false, innerHTML: '', value: '' }; }
  };
  d.TarotMetrics = { completeFree() { completed++; } };
  d.fetch = async () => { requests++; return { ok: false, status: 429, text: async () => JSON.stringify({ error: 'quota_exceeded' }) }; };
  d.window = d;
  vm.createContext(d);
  for (const f of ['config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), d, { filename: f });
  }
  let app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  app = app.replace("  if (document.readyState === 'loading')", `  renderDeckFree=function(){}; renderFreeLoading=function(){}; renderFreeResult=function(){}; renderDeepResult=function(){};
  scrollToEl=function(){}; renderDeckDeep=function(){}; renderDeepSlots=function(){}; updateDeepRunButton=function(){};
  addJournal=function(){window.records=(window.records||0)+1};
  window.flow={state:state,pickFree:pickFree,submitFollowup:submitFollowup,resetFree:resetFree};
  if (document.readyState === 'loading')`);
  vm.runInContext(app, d, { filename: 'app.js' });
  const flow = d.flow;
  const ai = d.TarotAI;
  for (const on of [true, false]) {
    for (const q of ['갑자기 숨쉬기가 힘들어요', '갑자기 숨이 차고 가슴이 조여요', '죽고 싶어요']) {
      ai.setConsent(on); question.value = q; flow.pickFree('major-11');
      assert(flow.state.free.safety.active, 'guard ' + q);
      assert.equal(completed, 0); assert.equal(d.records || 0, 0); assert.equal(requests, 0);
      flow.resetFree();
    }
  }
  question.value = '숨을 쉬고 천천히 생각해 보려는데 이직할까요?';
  ai.setConsent(false); flow.pickFree('major-11');
  assert.equal(completed, 1); assert.equal(d.records, 1); flow.resetFree();
  question.value = '친구가 50만원 빌려 달라고 하는데 줘도 될까요?';
  ai.setConsent(true); flow.pickFree('major-11');
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(completed, 2); assert.equal(d.records, 2); assert.equal(requests, 1);
  assert(flow.state.free.aiFallback); assert.equal(flow.state.free.aiFallbackReason, 'quota_exceeded');
  flow.state.deep.reading = {}; flow.state.deep.followupUsed = false;
  flow.submitFollowup('갑자기 숨쉬기가 힘들어요');
  assert(flow.state.deep.followupResult.safety.active);
  assert.equal(requests, 1);

  console.log('PASS: v18 free reading ' + cases.length + ' questions × 22 cards = ' + localChecks +
    ' combos (bucket, amount/time, card name, 22 lenses, forbidden 0); safety ' + safety.length +
    ' cases; AI mock (consent 0, safety 0, 429 no-retry, 503 retry-once, revoke discard); mock DOM flow 9 (guard 6, benign 1, quota fallback 1, followup guard 1). Zero real network.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
