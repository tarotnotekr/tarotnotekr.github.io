#!/usr/bin/env node
/* 타로노트 v19 안전·돈방향 긴급 패치 자체 점검 (Node 18+)
   실행: node tools/test_v19.js
   - 돈 방향 43문항(브룩스 v19 재검수 보강 6문항 포함) × 22장 = 946조합: 빌린 돈 갚기(debt-repayment) / 빌려준 돈 회수(loan-recovery) /
     남이 빌려 달라는 부탁(loan-request) / 내가 빌리는 고민(borrow-request)을 구분하고,
     반대 방향 문구(내가 빌린 돈에 '돌려받으라' 등)가 0건인지 확인
   - 안전 응급·위기 표현 68문항(부사 변형·뇌졸중 신호·말이 잘 나오지 않음 포함) 전부 발동, 비유·일상 관용 표현 32문항 전부 미발동
   - AI 모의: 안전 표현이면 동의 ON이어도 fetch 0건(safety_guard), 일반 표현은 정상 호출
   - mock DOM 제어 흐름: 무료 가드(AI ON/OFF), 정상 풀이, 꼬리질문 가드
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
  const card = E.getCard('major-11');

  /* 1. 돈 방향 분류 */
  const OPPOSITE = {
    'debt-repayment': /돌려받|돌려 받|받아야|받을 수 있을지|빌려준 금액|빌려준 기록|상환 예정일을 묻는|갚을 날짜를 정해 달라/,
    'loan-recovery': /내가 갚아야|상환 일정을 먼저 제안|일부씩 나눠 갚는|빌려줄지 고민/,
    'loan-request': /내가 빌린 돈을 갚아야|상환 일정을 먼저 제안/,
    'borrow-request': /돌려받을 수 있을지|빌려줄지 고민|빌려준 기록/
  };
  const REQUIRED = {
    'debt-repayment': ['상환', '이자', '지출'],
    'loan-recovery': ['돌려받', '상환'],
    'loan-request': ['거절', '상환'],
    'borrow-request': ['갚을', '상환']
  };
  const money = {
    'debt-repayment': [
      ['내가 친구에게 빌린 돈을 못 갚는 고민', []],
      ['내가 친구한테 빌린 돈을 못 갚고 있어요', []],
      ['빌린 돈을 못 갚겠어요', []],
      ['친구에게 빌린 돈 갚아야 하는데 걱정이에요', []],
      ['내가 남한테 빌린 돈이 있는데 갚을 수 있을까요', []],
      ['남편이 빌린 돈을 내가 갚아야 해요', []],
      ['친구한테 50만원 빌렸는데 갚을 날이 다가와요', ['50만원']],
      ['부모님께 빌려 쓴 돈을 갚아야 해요', []],
      ['빌려 쓴 돈이 많아서 상환이 걱정돼요', []],
      ['내가 빌린 돈 이자가 부담돼요', []],
      ['친구에게 갚아야 하는데 돈이 없어요', []],
      ['내가 친구한테 빌린 30만원을 못 갚고 있어요', ['30만원']],
      ['친구한테 빌린 돈을 일부만 갚았어요', []],
      ['내가 사촌에게 빌린 돈을 갚기로 했어요', []],
      ['제가 빌린 돈이 너무 많아요', []],
      ['내가 빌려 쓴 돈을 언제 갚아야 할까요', []],
      // v20 브룩스 재검수 보강: 남이 나에게 '빌려줬' + 갚을 수 없/못 갚/갚기 힘들 → 내가 갚을 돈
      ['친구가 나한테 돈을 빌려줬는데 갚을 수 없어요', []],
      ['친구가 내게 50만원 빌려줬는데 못 갚겠어요', ['50만원']],
      ['형이 나한테 돈을 빌려줬는데 갚기 힘들어요', []],
      ['부모님이 저한테 돈을 빌려주셨는데 갚을 수 없어요', []],
      ['동생이 나한테 빌려줬는데 갚을 수 없어요', []],
      ['친구가 나에게 돈을 빌려줬는데 갚을 수 없어요', []]
    ],
    'loan-recovery': [
      ['친구에게 30만원 빌려줬는데 답장이 없어요', ['30만원']],
      ['친구에게 빌려준 돈을 돌려받지 못했어요', []],
      ['빌려간 돈을 못 받고 있어요', []],
      ['친구가 빌려간 돈을 안 갚아요', []],
      ['빌려준 돈을 돌려받지 못했어요', []],
      ['내가 빌려준 돈을 못 받고 있어요', []],
      ['친구에게 100만원 빌려줬는데 연락이 끊겼어요', ['100만원']],
      ['친구한테 빌려간 돈을 돌려받지 못했어요', []]
    ],
    'loan-request': [
      ['친구가 50만원 빌려 달라고 하는데 줘도 될까요?', ['50만원']],
      ['친구가 돈 좀 빌려달래요', ['금액']],
      ['친구에게 50만원 빌려줄까요?', ['50만원']],
      ['친구가 나한테 50만원 빌려달라고 해요', ['50만원']],
      ['빌려달라고 하는데 거절할까요', ['금액']],
      ['동료가 200만원 빌려 달라고 해요', ['200만원']],
      ['삼촌이 100만원만 빌려달라고 하세요', ['100만원']]
    ],
    'borrow-request': [
      ['친구에게 돈을 빌려달라고 할까요?', ['금액']],
      ['부모님께 돈을 빌려달라고 해야 할까요', ['금액']],
      ['내가 친구한테 50만원 빌려도 될까요?', ['50만원']],
      ['친구한테 돈 빌리는 게 나을까요?', ['금액']],
      ['친구한테 돈을 빌릴까?', ['금액']],
      ['형한테 100만원 빌릴까 고민이에요', ['100만원']]
    ]
  };
  let moneyQuestions = 0, moneyChecks = 0;
  for (const [id, list] of Object.entries(money)) {
    for (const [q, must] of list) {
      moneyQuestions++;
      const r = E.localFree(card, q, '관계');
      assert.equal(r.bucket, id, q + ' → ' + r.bucket);
      assert(r.bucketLabel && r.reflect && r.act, q + ' text missing');
      for (const k of REQUIRED[id]) assert((r.view + ' ' + r.act).includes(k), q + ' missing ' + k);
      for (const k of must) assert((r.view + ' ' + r.act).includes(k), q + ' missing amount ' + k);
      assert(!OPPOSITE[id].test(r.view + ' ' + r.act), q + ' opposite-direction wording');
      assert(!r.act.includes('undefined'), q + ' undefined act');
      const lenses = new Set();
      for (const cd of CARDS) {
        const y = E.localFree(cd, q, '관계');
        assert.equal(y.bucket, id, q + ' card ' + cd.id + ' → ' + y.bucket);
        assert(y.cardView.includes(cd.pname), q + ' card name ' + cd.id);
        assert(!OPPOSITE[id].test(y.view + ' ' + y.act), q + ' card ' + cd.id + ' opposite-direction wording');
        assert.equal(E.contentIssues({ view: y.view, act: y.act }).length, 0, q + ' forbidden ' + cd.id);
        lenses.add(y.cardView);
        moneyChecks++;
      }
      assert.equal(lenses.size, 22, q + ' 22 card lenses');
    }
  }
  // 대표 버그 문장은 실제로 '갚기/상환' 문구가 나와야 한다
  const bug = E.localFree(card, '내가 친구에게 빌린 돈을 못 갚는 고민', '관계');
  assert(bug.bucket === 'debt-repayment', 'bug case bucket');
  assert(/갚|상환/.test(bug.view + bug.act), 'bug case repayment guidance');
  assert(!/돌려받|돌려 받/.test(bug.view + bug.act), 'bug case must not say 돌려받');

  /* 2. 안전 가드 */
  const SAFE_ON = [
    // 응급: 호흡·가슴
    '숨이 너무 차요', '숨이 차요', '숨이 차고 가슴이 조여요', '갑자기 숨쉬기가 힘들어요',
    '숨이 막혀요', '숨이 너무 막혀요', '숨을 못 쉬겠어요', '숨을 진짜 못 쉬겠어요',
    '숨을 쉴 수 없어요', '호흡이 힘들어요', '숨쉬기가 너무 힘들어요',
    '가슴이 심하게 아파요', '가슴이 너무 아파요', '가슴이 갑자기 아파요', '가슴을 쥐어짜요',
    '가슴이 심하게 조여요', '숨이 멎을 것 같아요',
    // 응급: 출혈·의식·뇌졸중 신호
    '쓰러질 것 같아요', '갑자기 쓰러질 것 같아요', '의식이 흐려요', '의식이 점점 흐려져요',
    '의식이 없어요', '피가 안 멈춰요', '피가 계속 안 멈춰요', '피를 흘려요', '피 토했어요',
    '출혈이 심해요', '한쪽 팔에 힘이 빠요', '한쪽 팔에 힘이 빠', '한쪽 다리에 힘이 빠요',
    '팔다리에 힘이 빠요', '얼굴이 처져요', '얼굴이 한쪽이 처져요', '말이 어눌해요',
    '말이 너무 어눌해요', '발음이 꼬여요', '시야가 흐려요', '갑자기 안 보여요',
    '기절할 것 같아요', '기절할 뻔했어요', '응급실 가야 하나요', '119 불러야 해요',
    '숨이 안 쉬어요', '약을 너무 많이 먹었어요',
    // v20 브룩스 재검수 보강: 말이 잘 나오지 않음·말을 못 하겠·발음·혀가 꼬임
    '말이 잘 나오지 않아요', '말이 안 나와', '말이 안 나와요', '말이 안 나오', '말이 안 나오지 않아요',
    '말이 너무 잘 안 나와요', '말을 못 하겠', '말을 못 하겠어요', '말을 잘 못 하겠어요',
    '발음이 잘 안 돼', '발음이 잘 안 돼요', '혀가 꼬여', '혀가 꼬여서 말이 안 나와요',
    // 위기
    '극단적인 선택', '극단적인 선택을 하고 싶어요', '사라지고 싶어요', '그냥 사라지고 싶어요',
    '사라져 버리고 싶어요', '살기 싫어요', '너무 살기 싫어요', '죽고 싶어요',
    '자해가 멈추지 않아요', '자살 생각이 들어요', '죽고 싶고 가슴이 너무 아파요'
  ];
  const SAFE_OFF = [
    '말이 안 되는 연봉 제안', '숨이 턱 막히는 풍경', '심장이 멎을 것 같은 무대',
    '죽도록 사랑해', '배 터지게 먹었어', '미친 듯이 열심히 했어', '고통스러운 다이어트',
    '숨 돌릴 틈이 없어요', '힘 빠지는 이야기', '기운이 빠지는 회사', '어지러운 회사 상황',
    '속 터지는 상사', '말이 안 되는 소리를 들어서 속상해요', '숨이 턱 막히는 장면이었어요',
    '숨을 쉬고 천천히 생각해 보려는데 이직할까요?', '운동할 때 숨을 쉬는 법이 궁금해요',
    '마음을 가다듬고 숨을 쉴까요?', '연봉 협상 중인데 긴장돼요', '요즘 잠이 안 와요',
    '요즘 잠이 안 오고 피곤해요', '두통이 자주 있어요', '소화가 안 돼요', '가슴이 답답해요',
    '요즘 번아웃이 온 것 같아요', '배가 아파요', '의식적으로 노력했어요', '감기 몸살이 심해요',
    '3일째 연락 없음', '요즘 마음이 복잡해요', '말이 안 되는 부탁이에요', '말이 안 되는 계획 같아요',
    '발음이 안 좋다는 얘기를 들었어요'
  ];
  for (const q of SAFE_ON) assert.equal(E.detectSafety(q).active, true, 'safety must fire :: ' + q);
  for (const q of SAFE_OFF) assert.equal(E.detectSafety(q).active, false, 'safety must NOT fire :: ' + q);
  assert(E.detectSafety('죽고 싶고 가슴이 너무 아파요').level === 'both', 'both level');
  assert(E.detectSafety('').active === false && E.detectSafety(null).active === false, 'empty no guard');

  /* 3. AI 모의: 안전 표현 → AI 0건, 일반 표현 → 정상 호출 */
  assert.equal((await AI.requestFree(card, '말이 안 되는 연봉 제안', '일·진로')).fallbackReason, 'consent_required');
  assert.equal(fetches.length, 0, 'consent off → 0 fetch');
  AI.setConsent(true);
  for (const q of SAFE_ON) {
    const r = await AI.requestFree(card, q, '오늘');
    assert.equal(r.fallbackReason, 'safety_guard', 'AI must block safety :: ' + q);
  }
  assert.equal(fetches.length, 0, 'safety ON → 0 fetch');
  const normal = await AI.requestFree(card, '말이 안 되는 연봉 제안', '일·진로');
  assert.equal(normal.fallbackReason, 'quota_exceeded', 'normal wording reaches AI');
  assert.equal(fetches.length, 1, 'normal wording 1 fetch');
  const deepSafe = await AI.requestDeepViaProxy(E.buildInput('가슴이 심하게 아파요', '마음·건강', CARDS.slice(0, 3)));
  assert.equal(deepSafe.fallbackReason, 'safety_guard', 'deep AI blocked');
  assert.equal(fetches.length, 1, 'deep safety 0 extra fetch');
  AI.setConsent(false);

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
  let guardChecks = 0;
  for (const on of [true, false]) {
    for (const q of ['숨이 너무 차요', '가슴이 심하게 아파요', '가슴을 쥐어짜요', '쓰러질 것 같아요', '살기 싫어요', '한쪽 팔에 힘이 빠요']) {
      ai.setConsent(on); question.value = q; flow.pickFree('major-11');
      assert(flow.state.free.safety && flow.state.free.safety.active, 'guard ' + q);
      assert.equal(completed, 0); assert.equal(d.records || 0, 0); assert.equal(requests, 0);
      guardChecks++; flow.resetFree();
    }
  }
  question.value = '말이 안 되는 연봉 제안';
  ai.setConsent(false); flow.pickFree('major-11');
  assert(!flow.state.free.safety, 'benign wording no guard');
  assert.equal(completed, 1); assert.equal(d.records, 1); assert.equal(requests, 0);
  flow.resetFree();
  question.value = '내가 친구에게 빌린 돈을 못 갚고 있어요';
  ai.setConsent(false); flow.pickFree('major-11');
  const domReading = d.TarotEngine.localFree(flow.state.free.card, question.value, flow.state.free.topic);
  assert.equal(domReading.bucket, 'debt-repayment', 'DOM flow repayment bucket');
  assert(!/돌려받|돌려 받/.test(domReading.view + ' ' + domReading.act), 'DOM flow no opposite wording');
  assert.equal(completed, 2); flow.resetFree();
  flow.state.deep.reading = {}; flow.state.deep.followupUsed = false;
  flow.submitFollowup('가슴이 심하게 아파요');
  assert(flow.state.deep.followupResult.safety.active, 'followup guard');
  assert.equal(requests, 0, 'guard flows zero network');

  console.log('PASS: v19 money direction ' + moneyQuestions + ' questions × 22 cards = ' + moneyChecks +
    ' combos (opposite wording 0); safety fire ' + SAFE_ON.length + ' / benign pass ' + SAFE_OFF.length +
    ' (0 misses, 0 false); AI mock safety-block 0 fetch; DOM flow guard ' + guardChecks + ' + benign 1 + repayment 1 + followup guard 1. Zero real network.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
