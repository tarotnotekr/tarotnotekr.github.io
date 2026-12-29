#!/usr/bin/env node
/* 타로노트 v15 기본 규칙 엔진(상황 버킷 18개 + 일반 fallback) 자체 점검
   실행: node tools/test_v15_engine.js
   - 실제 라이브 채점에 쓴 12개 고민이 모두 의도한 버킷으로 가는지 (특히 1번이 할부·투자로 새지 않는지)
   - 버킷마다 질문 되짚기 1줄 + 카드 성향(긍정/신중/전환) 해석 + 카드별 실행 1줄이 갖춰졌는지
   - 카드 22장 × 버킷 전체 조합에서 금지 표현이 없는지
   - 심층 3장 로컬 엔진도 같은 버킷 행동을 쓰는지 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
function load(rel) { vm.runInThisContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { filename: rel }); }

global.window = global;
load('data/samples.js');
load('data/cards.js');
load('engine.js');

const E = global.TarotEngine;
const CARDS = global.TAROT_CARDS;

let failures = 0;
const fail = (msg) => { failures++; if (failures <= 60) console.log('FAIL:', msg); };
const assert = (cond, msg) => { if (!cond) fail(msg); };

/* 1. 버킷 구조 */
assert(E.BUCKETS.length >= 15, 'bucket count >= 15, got ' + E.BUCKETS.length);
assert(E.GENERAL_BUCKET && E.GENERAL_BUCKET.id === 'general', 'general fallback bucket');
const requiredIds = ['friend-debt', 'personal-debt', 'invest', 'breakup', 'crush', 'boss-credit', 'job-change',
  'partnership', 'couple', 'family', 'friend-distance', 'study', 'housing', 'burnout', 'health'];
for (const id of requiredIds) assert(E.BUCKETS.some((b) => b.id === id), 'required bucket ' + id);
const ids = E.BUCKETS.map((b) => b.id);
assert(new Set(ids).size === ids.length, 'bucket ids unique');

for (const b of E.BUCKETS.concat([E.GENERAL_BUCKET])) {
  assert(typeof b.label === 'string' && b.label.length >= 2, b.id + ' label');
  assert(typeof b.reflect === 'string' && b.reflect.length >= 20, b.id + ' reflect 1줄');
  for (const t of ['positive', 'caution', 'turn']) {
    const line = b.tendency && b.tendency[t];
    assert(typeof line === 'string' && line.includes('{card}') && line.includes('{motif}'), b.id + ' tendency ' + t + ' placeholders');
  }
  if (b.acts) {
    assert(b.acts.length === 22, b.id + ' acts length 22 got ' + b.acts.length);
    assert(new Set(b.acts).size === 22, b.id + ' acts distinct');
    b.acts.forEach((a, i) => {
      assert(a.length >= 8 && a.length <= 90, b.id + '.acts[' + i + '] length ' + a.length);
      assert(!E.contentIssues({ a }).length, b.id + '.acts[' + i + '] forbidden ' + E.contentIssues({ a }).join(','));
    });
  }
}

/* 2. 카드 성향: 22장 모두 긍정/신중/전환 중 하나, 세 성향 모두 5장 이상 */
const tendCount = { positive: 0, caution: 0, turn: 0 };
for (const c of CARDS) {
  const t = E.tendencyOf(c);
  assert(['positive', 'caution', 'turn'].includes(t), 'tendency for ' + c.id);
  tendCount[t]++;
}
assert(tendCount.positive >= 5 && tendCount.caution >= 5 && tendCount.turn >= 5, 'tendency spread ' + JSON.stringify(tendCount));
console.log('tendency spread:', tendCount, '/ buckets:', E.BUCKETS.length);

/* 3. 라이브 채점 12개 고민 → 의도한 버킷 (v18부터 1~4번은 맞춤 상황 버킷이 먼저 받고, 아래 v15 버킷은 그대로 유지) */
const TWELVE = [
  ['loan-recovery', '돈을 빌려간 친구가 답장을 안 한다', 'friend-debt'],
  ['recontact', '헤어진 지 두 달 된 전 연인에게 먼저 연락해도 될까', 'breakup'],
  ['work-credit', '직장 상사가 내 아이디어를 자기 것인 것처럼 보고했다', 'boss-credit'],
  ['salary-choice', '이직 제안을 받았는데 연봉은 오르지만 야근이 많을 것 같다', 'job-change'],
  ['family', '부모님과 명절/가족 문제로 크게 다퉜다. 먼저 사과해야 할까'],
  ['study', '올해 시험에 계속 떨어지는데 한 번 더 도전할지 접을지 고민이다'],
  ['personal-debt', '카드값이 자꾸 불어나는데 당장 무엇부터 줄여야 할까'],
  ['friend-distance', '친한 동료가 갑자기 나를 피하는 것 같아 마음이 쓰인다'],
  ['couple', '배우자와 돈 쓰는 기준이 달라서 매번 싸운다'],
  ['burnout', '요즘 너무 무기력하고 번아웃이 온 것 같다. 쉬어야 할까'],
  ['partnership', '동업하자고 제안이 왔는데 믿고 같이 시작해도 될까'],
  ['housing', '이사 가고 싶은데 지금 보증금과 대출 부담 때문에 망설여진다']
];
TWELVE.forEach(([expected, q, base], i) => {
  const card = CARDS[i];
  const r = E.localFree(card, q, '오늘');
  assert(r.bucket === expected, `12[${i + 1}] expected ${expected} got ${r.bucket} :: ${q}`);
  const cls = E.classify(q, '오늘');
  const baseId = base || expected;
  assert(cls.bucket.id === baseId && cls.fallback === false, `12[${i + 1}] classify fallback/other ${cls.bucket.id}`);
  console.log(`12[${String(i + 1).padStart(2)}] ${r.bucketLabel} (${cls.score}) ← ${q}`);
  // 카드 22장 모두 같은 버킷 + 금지 표현 없음
  for (const c of CARDS) {
    const rr = E.localFree(c, q, '오늘');
    assert(rr.bucket === expected, `12[${i + 1}] card ${c.id} drifted to ${rr.bucket}`);
    assert(rr.reflect && rr.reflect.length >= 15, `12[${i + 1}] reflect missing (${c.id})`);
    assert(rr.cardView.includes(c.pname), `12[${i + 1}] card view misses card name (${c.id})`);
    assert(rr.act.length >= 12, `12[${i + 1}] act short (${c.id})`);
    assert(!E.contentIssues({ view: rr.view, act: rr.act }).length, `12[${i + 1}] forbidden (${c.id}) ` + E.contentIssues({ view: rr.view, act: rr.act }).join(','));
  }
});

/* 3-1. 핵심 버그: 1번은 어떤 카드에서도 할부·투자·지출 정리로 가지 않는다 (v18부터 빌려준 돈 회수 맞춤 풀이) */
for (const c of CARDS) {
  const r = E.localFree(c, '돈을 빌려간 친구가 답장을 안 한다', '오늘');
  assert(r.bucket === 'loan-recovery', 'Q1 bucket loan-recovery ' + c.id + ' got ' + r.bucket);
  assert(!/할부|투자|저축|적금|신용카드/.test(r.view + ' ' + r.act), 'Q1 no installment/invest words ' + c.id);
  assert(/돌려받|기록|약속/.test(r.reflect), 'Q1 reflect talks about borrowed money ' + c.id);
  assert(/빌려|갚|이체|금액|기록|약속|메시지/.test(r.act), 'Q1 act is about the debt ' + c.id);
}
const q1 = E.localFree(CARDS[0], '돈을 빌려간 친구가 답장을 안 한다', '오늘');
const q1scores = E.classify('돈을 빌려간 친구가 답장을 안 한다', '오늘').scores;
assert(q1scores[0].id === 'friend-debt' && q1scores[0].score >= 15, 'Q1 strong friend-debt score');
assert(q1scores.find((s) => s.id === 'personal-debt').score <= 0, 'Q1 personal-debt penalized ' + JSON.stringify(q1scores.find((s) => s.id === 'personal-debt')));
assert(q1scores.find((s) => s.id === 'invest').score <= 0, 'Q1 invest penalized ' + JSON.stringify(q1scores.find((s) => s.id === 'invest')));
console.log('Q1[바보]:', q1.reflect, '/', q1.act);

/* 4. 버킷별 대표 질문 + 일반 fallback + 헷갈리는 경계 질문 */
const REPS = {
  'friend-debt': '친구가 돈을 안 갚아요',
  'personal-debt': '카드값이 자꾸 불어나는데 당장 무엇부터 줄여야 할까',
  'invest': '주식 손실이 커서 어떻게 할지 고민이다',
  'breakup': '헤어진 지 두 달 됐는데 아직도 잊히지 않아요',
  'crush': '좋아하는 사람에게 고백해도 될까',
  'boss-credit': '상사가 내 공을 자기 것처럼 발표했어요',
  'job-change': '퇴사할까 고민 중이에요',
  'partnership': '동업하자고 제안이 왔는데 믿고 같이 시작해도 될까',
  'couple': '배우자와 돈 쓰는 기준이 달라서 매번 싸운다',
  'family': '부모님과 명절/가족 문제로 크게 다퉜다. 먼저 사과해야 할까',
  'friend-distance': '친한 동료가 갑자기 나를 피하는 것 같아 마음이 쓰인다',
  'study': '올해 시험에 계속 떨어지는데 한 번 더 도전할지 접을지 고민이다',
  'housing': '이사 가고 싶은데 지금 보증금과 대출 부담 때문에 망설여진다',
  'burnout': '요즘 너무 무기력하고 번아웃이 온 것 같다. 쉬어야 할까',
  'health': '요즘 잠이 안 오고 피곤해요',
  'pet': '강아지가 요즘 밥을 잘 안 먹어요',
  'transfer': '확인 안 된 계좌로 송금할까요?',
  'work-general': '요즘 야근이 많아서 회사 가기 싫어요'
};
for (const [bid, q] of Object.entries(REPS)) {
  const cls = E.classify(q, '오늘');
  assert(cls.bucket.id === bid, `rep ${bid} got ${cls.bucket.id} :: ${q}`);
  for (const c of CARDS) {
    const r = E.localFree(c, q, '오늘');
    assert(r.bucket === bid, `rep ${bid} card ${c.id} → ${r.bucket}`);
    assert(!E.contentIssues({ view: r.view, act: r.act }).length, `rep ${bid} card ${c.id} forbidden`);
  }
}
const gen = E.classify('요즘 마음이 복잡해요', '오늘');
assert(gen.bucket.id === 'general' && gen.fallback === true, 'general fallback for vague worry, got ' + gen.bucket.id);
for (const c of CARDS) {
  const r = E.localFree(c, '요즘 마음이 복잡해요', '오늘');
  assert(r.bucket === 'general' && r.act === c.free.act, 'general bucket uses card free act ' + c.id);
  assert(!E.contentIssues({ view: r.view, act: r.act }).length, 'general forbidden ' + c.id);
}

const TRICKY = [
  ['personal-debt', '돈이 걱정돼요'],
  ['debt-repayment', '내가 빌린 돈 갚아야 하나'],
  ['personal-debt', '대출 이자가 부담돼요'],
  ['loan-recovery', '친구에게 돈을 빌려줬는데 안 갚아요'],
  ['loan-recovery', '빌려준 돈 언제 달라고 해야 하나'],
  ['recontact', '전 연인에게 연락해도 될까'],
  ['contact-delay', '답장이 늦어요'],
  ['crush', '읽씹당했어요'],
  ['invest', '투자할까요?'],
  ['housing', '월세 대출 고민'],
  ['housing', '전세 보증금 반환 안 해줘'],
  ['couple', '남자친구랑 다퉜어요'],
  ['family', '엄마랑 싸웠어요'],
  ['friend-distance', '친구와 싸웠어요'],
  ['work-credit', '팀장이 내 성과를 자기 것처럼 발표했어요'],
  ['job-change', '퇴사할까 고민 중이에요'],
  ['partnership', '친구랑 가게를 같이 시작할까 고민이에요'],
  ['burnout', '회사에서 번아웃 왔어요'],
  ['health', '잠이 안 와요'],
  ['transfer', '모르는 번호로 온 링크로 입금하라고 해요'],
  ['study', '자격증 시험에 또 떨어졌어요'],
  ['general', '요즘 마음이 복잡해요']
];
for (const [expected, q] of TRICKY) {
  const r = E.localFree(CARDS[0], q, '오늘');
  assert(r.bucket === expected, `tricky expected ${expected} got ${r.bucket} :: ${q}`);
}

/* 5. 빈 질문(오늘의 카드): 되짚기 없이 카드 해석 + 행동 */
for (const c of CARDS) {
  const r = E.localFree(c, '', '오늘');
  assert(r.bucket === 'general' && r.reflect === '', 'empty question has no reflect ' + c.id);
  assert(r.view.startsWith(c.free.view), 'empty question view starts with card view ' + c.id);
  assert(r.view.length > 60 && r.act.length > 5, 'empty question content ' + c.id);
}

/* 6. 기존 v14에서 지켜 온 좁혀 주기 문장 */
const FACET_CASES = [
  ['이직 면접 전에 무엇을 준비할까요?', '면접 전'],
  ['이직 제안을 받은 뒤 무엇을 확인할까요?', '서면'],
  ['그 사람이 읽씹했어요', '기한'],
  ['확인 안 된 계좌로 송금할까요?', '송금을 보류'],
  ['팀 분위기와 새 직무 중 고민해요', '팀 분위기']
];
for (const [q, phrase] of FACET_CASES) {
  for (const c of CARDS) {
    const r = E.localFree(c, q, '오늘');
    assert(r.act.includes(phrase), `facet "${phrase}" missing for ${c.id} :: ${q} → ${r.act}`);
  }
}

/* 7. 심층 3장 로컬 엔진도 같은 버킷 행동·좁혀 주기 사용 (v18 맞춤 상황 버킷은 무료 풀이 전용이므로 기존 버킷 8건만 확인) */
for (let i = 0; i < TWELVE.length; i++) {
  const [expected, q] = TWELVE[i];
  const bucket = E.BUCKETS.find((b) => b.id === expected);
  if (!bucket) continue;
  const cards = [CARDS[i], CARDS[(i + 7) % 22], CARDS[(i + 13) % 22]];
  const input = E.buildInput(q, '선택·결정', cards);
  const out = E.localDeep(input);
  const issues = E.checkReadingQuality(out.reading, input);
  assert(issues.length === 0, `deep ${expected} issues: ${issues.join(' | ')}`);
  const step = bucket.acts[Number(cards[2].id.slice(-2)) % 22];
  assert(out.reading.next_action.steps.includes(step), `deep ${expected} uses bucket act`);
}

if (failures) { console.log('FAILURES:', failures); process.exitCode = 1; }
else console.log('PASS: v15 buckets (' + E.BUCKETS.length + ' + general), 12 graded worries mapped, tricky/edge cases, all 22 cards x buckets, facets, deep engine. failures 0');
