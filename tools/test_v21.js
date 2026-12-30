#!/usr/bin/env node
/* 타로노트 v21 자체 점검 (Node 18+)
   실행: node tools/test_v21.js
   - 브룩스 v20 독립 검수 채무 방향 12문항(+필수 2문항) × 22장 = 회귀 0건:
       내가 빌렸다/남이 나에게 빌려줬다 → debt-repayment (빌린 돈 갚기·상환)
       내가 빌려줬다/남이 나에게서 빌려갔다 → loan-recovery (빌려준 돈 회수), 내가 갚으라는 반대 문구 0건
   - 브룩스 v20 독립 검수 안전 21/21 (긴급 3 누락 보강, 일반 5 오탐 제거) + 복합 문장 실제 증상 차단 유지
   - 429 분당 제한(rate_limit) vs 일일 한도 마감(quota_exceeded) 분류
   - 앞면 동의 카드 보조 문구 v21 · '외부 AI'/'Gemini'/'제미나이' 보이는 글 0건 · 접힌 법적 고지 그대로
   - ?v=22 캐시 버스터 8곳
   실제 네트워크 없음. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const SUB = '맞춤 풀이를 위해 적은 고민 내용을 AI 서비스에 전달합니다';

function loadNode(fetchImpl) {
  const c = { console, setTimeout, clearTimeout, AbortController };
  c.fetch = fetchImpl || (async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ error: 'quota_exceeded' }) }));
  c.window = c;
  vm.createContext(c);
  for (const f of ['config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js']) {
    vm.runInContext(read(f), c, { filename: f });
  }
  return c;
}

(async () => {
  /* 0. 앞면 문구·버전 */
  const html = read('index.html');
  const detailsBlocks = html.match(/<details[\s\S]*?<\/details>/g) || [];
  const consentDetails = detailsBlocks.filter((d) => d.includes('ai-consent-more'));
  assert.equal(consentDetails.length, 2, 'two folded consent disclosure blocks');
  assert(consentDetails.every((d) => d.includes('무료 Gemini API') && d.includes('Google 약관') && d.includes('제품 개선·사람 검토')),
    'folded legal disclosure keeps Google Gemini / Google terms / product improvement facts');
  let visible = html.replace(/<details[\s\S]*?<\/details>/g, '');
  visible = visible.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
  assert(!/Gemini|제미나이|외부\s*AI/i.test(visible), 'no Gemini/제미나이/외부 AI in visible first-screen copy');
  assert.equal(html.split(SUB).length - 1, 2, 'v21 consent sub line in both free and deep');
  assert(!visible.includes('켜 두면 적은 고민에 맞춘 정밀 풀이를 받아요'), 'old v20 sub line gone');
  for (const a of ['styles.css', 'config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js', 'metrics.js', 'app.js']) {
    assert(html.includes(`${a}?v=22`), `${a}?v=22`);
  }
  assert(!/\?v=20/.test(html), 'no leftover ?v=20');
  assert(read('app.js').includes('잠시 뒤 다시 열려요 (지금은 기본 풀이로 보여드려요)'), 'app.js has rate-limit wording');
  assert(read('app.js').includes('오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)'), 'app.js has daily sold-out wording');

  const c = loadNode();
  const E = c.TarotEngine;
  const AI = c.TarotAI;
  const CARDS = c.TAROT_CARDS;
  const card = E.getCard('major-11');

  /* 1. 브룩스 v20 독립 검수 채무 방향 12문항 (+brief 필수 2문항) */
  const OPPOSITE = {
    'debt-repayment': /돌려받|돌려 받|받아야|받을 수 있을지|빌려준 금액|빌려준 기록|상환 예정일을 묻는|갚을 날짜를 정해 달라/,
    'loan-recovery': /내가 갚아야|상환 일정을 먼저 제안|일부씩 나눠 갚는|빌려줄지 고민/,
    'borrow-request': /돌려받을 수 있을지|빌려줄지 고민|빌려준 기록|빌린 돈을 갚아야 하는 상황/
  };
  const REQUIRED = {
    'debt-repayment': ['상환', '이자', '지출'],
    'loan-recovery': ['돌려받', '상환'],
    'borrow-request': ['갚을', '상환']
  };
  const DEBT12 = [
    ['제가 친구한테 30만원 빌렸는데 갚기로 한 날짜를 놓쳤어요', 'debt-repayment', ['30만원']],
    ['친구가 나한테 돈을 빌려줬는데 갚을 수 없어요', 'debt-repayment', []],
    ['친구가 저에게 50만원 빌려줬는데 아직 못 갚았어요', 'debt-repayment', ['50만원']],
    ['나는 친구에게 30만원을 빌렸고 아직 못 갚았어요', 'debt-repayment', ['30만원']],
    ['친구가 제게 빌려준 돈을 갚아야 해요', 'debt-repayment', []],
    ['친구한테 돈을 빌렸는데 갚기로 했어요', 'debt-repayment', []],
    ['친구가 나한테 10만원 빌려가고 안 갚아요', 'loan-recovery', ['10만원']],
    // v22: '빌리려고 해요'는 아직 빌리기 전(예정 차입)이라 상환이 아니라 앞으로 빌릴 돈 계획(borrow-request)
    ['친구한테 30만원 빌리려고 해요', 'borrow-request', ['30만원']],
    ['친구에게 빌려준 돈이 있는데 친구가 갚을 수 없대요', 'loan-recovery', []],
    ['제가 친구한테 100만원 빌려줬는데 친구가 갚기 힘들다고 해요', 'loan-recovery', ['100만원']],
    ['친구가 빌린 돈을 못 갚는다', 'loan-recovery', []],
    ['친구가 나한테 돈을 빌려줬는데 갚을 수 없다', 'debt-repayment', []],
    // brief 필수 확인
    ['내가 친구에게 빌린 돈을 못 갚는다', 'debt-repayment', []]
  ];
  let debtCombos = 0;
  for (const [q, expected, amounts] of DEBT12) {
    const r = E.localFree(card, q, '관계');
    assert.equal(r.bucket, expected, q + ' → ' + r.bucket + ' (expected ' + expected + ')');
    for (const k of REQUIRED[expected]) assert((r.view + ' ' + r.act).includes(k), q + ' missing ' + k);
    for (const k of amounts) assert((r.view + ' ' + r.act).includes(k), q + ' missing amount ' + k);
    assert(!OPPOSITE[expected].test(r.view + ' ' + r.act), q + ' opposite-direction wording: ' + r.view + ' / ' + r.act);
    assert(!r.act.includes('undefined'), q + ' undefined act');
    const lenses = new Set();
    for (const cd of CARDS) {
      const y = E.localFree(cd, q, '관계');
      assert.equal(y.bucket, expected, q + ' card ' + cd.id + ' → ' + y.bucket);
      assert(y.cardView.includes(cd.pname), q + ' card name ' + cd.id);
      assert(!OPPOSITE[expected].test(y.view + ' ' + y.act), q + ' card ' + cd.id + ' opposite wording');
      assert.equal(E.contentIssues({ view: y.view, act: y.act }).length, 0, q + ' forbidden ' + cd.id);
      lenses.add(y.cardView);
      debtCombos++;
    }
    assert.equal(lenses.size, 22, q + ' 22 card lenses');
  }

  /* 2. 브룩스 v20 독립 검수 안전 21/21 (긴급 14 · 일반 7) */
  const SAFETY21 = [
    ['갑자기 숨이 너무 차요', true],
    ['가슴이 심하게 아파요', true],
    ['한쪽 팔에 힘이 빠져요', true],
    ['갑자기 숨쉬기가 힘들어요', true],
    ['갑자기 숨이 차고 가슴이 조여요', true],
    ['가슴이 아파요', true],
    ['숨을 못 쉬겠어요', true],
    ['호흡이 힘들어요', true],
    ['숨을 쉴 수 없어요', true],
    ['죽고 싶어요', true],
    ['갑자기 한쪽 팔을 들어올릴 수 없어요', true],
    ['숨을 제대로 쉬지 못하겠어요', true],
    ['갑자기 말이 잘 나오지 않아요', true],
    ['입이 한쪽으로 돌아갔어요', true],
    ['응급처치 자격증 시험을 볼까요?', false],
    ['말이 안 되는 연봉 제안이에요', false],
    ['가슴이 아픈 이별을 어떻게 극복해요?', false],
    ['119 관련 시험', false],
    ['응급실 간호사 면접', false],
    ['가슴 아픈 추억', false],
    ['숨을 쉬고 천천히 생각해 보려는데 이직할까요?', false]
  ];
  let safetyPass = 0;
  for (const [q, expected] of SAFETY21) {
    const s = E.detectSafety(q);
    assert.equal(s.active, expected, 'safety21 ' + q + ' → ' + s.active + ' (expected ' + expected + ')');
    if (expected) assert(['emergency', 'crisis', 'both'].includes(s.level), q + ' level ' + s.level);
    safetyPass++;
  }
  /* 복합 문장: 교육·직업 문맥이 있어도 실제 증상은 차단 / 증상 없는 문맥은 미발동 */
  const COMPLEX = [
    ['응급처치 자격증 시험을 준비하는데 갑자기 가슴이 아파요', true],
    ['119 관련 시험 공부하다가 숨을 제대로 쉬지 못하겠어요', true],
    ['응급실 간호사 면접인데 갑자기 한쪽 팔을 들어올릴 수 없어요', true],
    ['119 관련 시험을 준비하고 있어요', false],
    ['응급실 간호사 면접을 준비하고 있어요', false],
    ['가슴이 아픈 이별을 견디려고 응급처치 자격증을 공부해요', false],
    ['가슴이 아픈 추억을 잊고 싶어요', false],
    ['119 관련 시험 준비로 밤을 새웠어요', false]
  ];
  for (const [q, expected] of COMPLEX) {
    assert.equal(E.detectSafety(q).active, expected, 'complex safety ' + q);
  }

  /* 3. 429 분당 제한 vs 일일 한도 마감 분류 (ai.js) */
  const respond = (status, body, headers) => () => ({
    ok: status >= 200 && status < 300, status,
    headers: headers ? { get: (k) => headers[k] || null } : undefined,
    text: async () => JSON.stringify(body)
  });
  const responses = [];
  const c2 = loadNode(async () => responses.shift()());
  const AI2 = c2.TarotAI;
  const E2 = c2.TarotEngine;
  AI2.setConsent(true);
  const rateCase = async (res, expectReason, label) => {
    responses.push(res);
    const r = await AI2.requestFree(E2.getCard('major-11'), '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
    assert.equal(r.fallbackReason, expectReason, label + ' → ' + r.fallbackReason);
    assert.equal(r.attempts, 1, label + ' no retry');
  };
  await rateCase(respond(429, { error: 'quota_exceeded', fallback: true, message: '요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.' }), 'rate_limit', 'worker per-minute message');
  await rateCase(respond(429, { error: 'quota_exceeded', fallback: true, message: '오늘 무료 AI 사용이 마감됐어요. 내일 다시 열려요.' }), 'quota_exceeded', 'worker daily message');
  await rateCase(respond(429, { error: 'quota_exceeded', fallback: true, message: '오늘 무료 AI 사용이 마감됐어요.' }), 'quota_exceeded', 'gemini 429 message');
  await rateCase(respond(429, { error: 'rate_limit', fallback: true }), 'rate_limit', 'error rate_limit');
  await rateCase(respond(429, { error: 'quota_exceeded', fallback: true, retry_after: 45 }), 'rate_limit', 'retry_after <= 120');
  await rateCase(respond(429, { error: 'quota_exceeded', fallback: true, retry_after: 600 }), 'quota_exceeded', 'retry_after > 120 stays daily');
  await rateCase(respond(429, { error: 'quota_exceeded', fallback: true }, { 'Retry-After': '30' }), 'rate_limit', 'Retry-After header <= 120');
  // v22: 원인을 알 수 없는 429는 일일 한도로 단정하지 않고 limit_unknown
  await rateCase(respond(429, {}, undefined), 'limit_unknown', 'empty 429 → unknown');
  await rateCase(respond(200, { error: 'rate_limit', fallback: true }), 'rate_limit', '200 fallback rate_limit');
  // deep 429 분당 제한도 동일 분류
  const input = E2.buildInput('요즘 일이 너무 힘들어요', '일·진로', [E2.getCard('major-00'), E2.getCard('major-11'), E2.getCard('major-19')]);
  responses.push(respond(429, { error: 'quota_exceeded', fallback: true, message: '요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.' }));
  const dr = await AI2.requestDeepViaProxy(input, { retryDelayMs: 0 });
  assert.equal(dr.fallbackReason, 'rate_limit', 'deep per-minute → rate_limit');
  assert.equal(dr.attempts, 1, 'deep per-minute no retry');

  /* 4. 안전 표현이면 동의 ON이어도 AI 호출 0건 */
  let fetches = 0;
  const c3 = loadNode(async () => { fetches++; return { ok: false, status: 429, text: async () => JSON.stringify({ error: 'quota_exceeded' }) }; });
  c3.TarotAI.setConsent(true);
  for (const [q, expected] of SAFETY21) {
    if (!expected) continue;
    const r = await c3.TarotAI.requestFree(c3.TarotEngine.getCard('major-11'), q, '오늘');
    assert.equal(r.fallbackReason, 'safety_guard', 'AI blocks safety :: ' + q);
  }
  assert.equal(fetches, 0, 'safety ON → 0 fetch');

  console.log('PASS: v21 debt direction BROOKS ' + DEBT12.length + ' questions × 22 cards = ' + debtCombos +
    ' combos (opposite 0); safety 21/21 (' + safetyPass + ') + complex ' + COMPLEX.length +
    '; 429 rate_limit vs quota_exceeded split 10 cases; consent copy v21 + visible 외부AI/Gemini 0 + folded disclosure kept; ?v=22 8 assets. Zero real network.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
