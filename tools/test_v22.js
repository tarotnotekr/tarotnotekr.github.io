#!/usr/bin/env node
/* 타로노트 v22 자체 점검 (Node 18+)
   실행: node tools/test_v22.js
   - 브룩스 v21 독립 검수 전 항목:
     ① 채무 방향 근본 개편(주체·역할·시제 우선, 애매하면 확인 질문) — v18~v21 전체 채무 예문 + v22 신규·역회귀·모호 문장을
        22장 카드 모두에서 양방향(기대 방향 문구 있음 + 반대 방향 문구 0건) 고정 회귀
     ② 안전 가드: v16·v18·v19·v21 전체 예문 + v22 추가(긴급 3 감지, 비유 1 오탐 제거)
     ③ 429: 분당(rate_limit) / 일일(quota_exceeded) / 불명(limit_unknown → 일시 안내) 구분
     ④ 앞면 보조 문구를 "맞춤 풀이를 위해 적은 고민 내용을 AI 서비스에 전달합니다"로 다듬음(보이는 글 Gemini/제미나이/외부 AI 0건, 접힌 고지 유지)
     ⑤ 창업 질문의 동업 추측 제거(startup-solo) · '사흘째' 같은 토박이 기간 표현 반영
     ⑥ ?v=23 캐시 버스터 8곳
   실제 네트워크 없음. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const NEW_SUB = '맞춤 풀이를 위해 적은 고민 내용을 AI 서비스에 전달합니다';
const OLD_SUB = '켜 두면 AI가 적은 고민을 읽어 맞춤 풀이를 드려요 (저장 안 함)';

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
  assert.equal(html.split(NEW_SUB).length - 1, 2, 'v22 consent sub line in both free and deep');
  assert(!visible.includes(OLD_SUB) && !visible.includes('저장 안 함'), 'misleading "(저장 안 함)" copy removed from visible screen');
  assert(read('app.js').includes('잠시 뒤 다시 열려요 (지금은 기본 풀이로 보여드려요)'), 'app.js has rate-limit wording');
  assert(read('app.js').includes('오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)'), 'app.js has daily sold-out wording');
  for (const a of ['styles.css', 'config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js', 'metrics.js', 'app.js']) {
    assert(html.includes(`${a}?v=23`), `${a}?v=23`);
  }
  assert(!/\?v=22/.test(html), 'no leftover ?v=22');

  const c = loadNode();
  const E = c.TarotEngine;
  const CARDS = c.TAROT_CARDS;
  const card = E.getCard('major-11');

  /* 1. 채무 방향 양방향 고정 회귀 (v18~v21 전체 + v22 신규/역회귀/모호) */
  const OPPOSITE = {
    'debt-repayment': /돌려받|돌려 받|받을 수 있을지|받아야|빌려준 금액|빌려준 기록|상환 예정일을 묻는|갚을 날짜를 정해 달라/,
    'loan-recovery': /내가 갚아야|상환 일정을 먼저 제안|일부씩 나눠 갚는|빌려줄지 고민|빌린 돈 갚기·상환/,
    'loan-request': /내가 빌린 돈을 갚아야|상환 일정을 먼저 제안|일부씩 나눠 갚는/,
    'borrow-request': /돌려받을 수 있을지|빌려줄지 고민|빌려준 기록|빌린 돈을 갚아야 하는 상황|상환 일정을 먼저 제안/,
    'third-party-debt': /내가 빌린 돈을 갚아야|돌려받을 수 있을지|상환 일정을 먼저 제안|빌려줄지 고민/,
    'debt-unclear': /내가 빌린 돈을 갚아야|돌려받을 수 있을지|상환 일정을 먼저 제안|빌려줄지 고민|일부씩 나눠 갚는/
  };
  const REQUIRED = {
    'debt-repayment': ['상환', '갚을'],
    'loan-recovery': ['돌려받', '상환'],
    'loan-request': ['거절', '상환'],
    'borrow-request': ['갚을', '상환'],
    'third-party-debt': ['친구분', '위로'],
    'debt-unclear': ['알려 주시면']
  };
  // [질문, 기대 방향, 금액 토큰(있으면)]
  const DEBT = [
    /* inner: 나는 갚는 쪽 (debt-repayment) */
    ['내가 친구에게 빌린 돈을 못 갚는 고민', 'debt-repayment'],
    ['내가 친구한테 빌린 돈을 못 갚고 있어요', 'debt-repayment'],
    ['빌린 돈을 못 갚겠어요', 'debt-repayment'],
    ['친구에게 빌린 돈 갚아야 하는데 걱정이에요', 'debt-repayment'],
    ['내가 남한테 빌린 돈이 있는데 갚을 수 있을까요', 'debt-repayment'],
    ['남편이 빌린 돈을 내가 갚아야 해요', 'debt-repayment'],
    ['친구한테 50만원 빌렸는데 갚을 날이 다가와요', 'debt-repayment', '50만원'],
    ['부모님께 빌려 쓴 돈을 갚아야 해요', 'debt-repayment'],
    ['빌려 쓴 돈이 많아서 상환이 걱정돼요', 'debt-repayment'],
    ['내가 빌린 돈 이자가 부담돼요', 'debt-repayment'],
    ['친구에게 갚아야 하는데 돈이 없어요', 'debt-repayment'],
    ['내가 친구한테 빌린 30만원을 못 갚고 있어요', 'debt-repayment', '30만원'],
    ['친구한테 빌린 돈을 일부만 갚았어요', 'debt-repayment'],
    ['내가 사촌에게 빌린 돈을 갚기로 했어요', 'debt-repayment'],
    ['제가 빌린 돈이 너무 많아요', 'debt-repayment'],
    ['내가 빌려 쓴 돈을 언제 갚아야 할까요', 'debt-repayment'],
    ['친구가 나한테 돈을 빌려줬는데 갚을 수 없어요', 'debt-repayment'],
    ['친구가 내게 50만원 빌려줬는데 못 갚겠어요', 'debt-repayment', '50만원'],
    ['형이 나한테 돈을 빌려줬는데 갚기 힘들어요', 'debt-repayment'],
    ['부모님이 저한테 돈을 빌려주셨는데 갚을 수 없어요', 'debt-repayment'],
    ['동생이 나한테 빌려줬는데 갚을 수 없어요', 'debt-repayment'],
    ['친구가 나에게 돈을 빌려줬는데 갚을 수 없어요', 'debt-repayment'],
    // v21
    ['제가 친구한테 30만원 빌렸는데 갚기로 한 날짜를 놓쳤어요', 'debt-repayment', '30만원'],
    ['친구가 저에게 50만원 빌려줬는데 아직 못 갚았어요', 'debt-repayment', '50만원'],
    ['나는 친구에게 30만원을 빌렸고 아직 못 갚았어요', 'debt-repayment', '30만원'],
    ['친구가 제게 빌려준 돈을 갚아야 해요', 'debt-repayment'],
    ['친구한테 돈을 빌렸는데 갚기로 했어요', 'debt-repayment'],
    ['친구가 나한테 돈을 빌려줬는데 갚을 수 없다', 'debt-repayment'],
    ['내가 친구에게 빌린 돈을 못 갚는다', 'debt-repayment'],
    // v22 신규
    ['내가 친구에게 빚진 돈을 못 갚고 있어요', 'debt-repayment'],

    /* inner: 내가 돌려받는 쪽 (loan-recovery) */
    ['친구에게 30만원 빌려줬는데 답장이 없어요', 'loan-recovery', '30만원'],
    ['친구에게 빌려준 돈을 돌려받지 못했어요', 'loan-recovery'],
    ['빌려간 돈을 못 받고 있어요', 'loan-recovery'],
    ['친구가 빌려간 돈을 안 갚아요', 'loan-recovery'],
    ['빌려준 돈을 돌려받지 못했어요', 'loan-recovery'],
    ['내가 빌려준 돈을 못 받고 있어요', 'loan-recovery'],
    ['친구에게 100만원 빌려줬는데 연락이 끊겼어요', 'loan-recovery', '100만원'],
    ['친구한테 빌려간 돈을 돌려받지 못했어요', 'loan-recovery'],
    ['친구에게 돈을 빌려줬는데 안 갚아요', 'loan-recovery'],
    ['빌려준 돈 언제 달라고 해야 하나', 'loan-recovery'],
    ['돈을 빌려간 친구가 답장을 안 한다', 'loan-recovery'],
    // v21
    ['친구가 나한테 10만원 빌려가고 안 갚아요', 'loan-recovery', '10만원'],
    ['친구에게 빌려준 돈이 있는데 친구가 갚을 수 없대요', 'loan-recovery'],
    ['제가 친구한테 100만원 빌려줬는데 친구가 갚기 힘들다고 해요', 'loan-recovery', '100만원'],
    ['친구가 빌린 돈을 못 갚는다', 'loan-recovery'],
    // v22 역회귀
    ['친구가 내가 빌려준 돈을 안 갚아요', 'loan-recovery'],

    /* inner: 남이 나에게 빌려 달라 / 내가 빌려줄지 고민 (loan-request) */
    ['친구가 50만원 빌려 달라고 하는데 줘도 될까요?', 'loan-request', '50만원'],
    ['친구가 돈 좀 빌려달래요', 'loan-request'],
    ['친구에게 50만원 빌려줄까요?', 'loan-request', '50만원'],
    ['친구가 나한테 50만원 빌려달라고 해요', 'loan-request', '50만원'],
    ['빌려달라고 하는데 거절할까요', 'loan-request'],
    ['동료가 200만원 빌려 달라고 해요', 'loan-request', '200만원'],
    ['삼촌이 100만원만 빌려달라고 하세요', 'loan-request', '100만원'],

    /* inner: 앞으로 빌리려는 계획/고민 (borrow-request, 상환 아님) */
    ['친구에게 돈을 빌려달라고 할까요?', 'borrow-request'],
    ['부모님께 돈을 빌려달라고 해야 할까요', 'borrow-request'],
    ['내가 친구한테 50만원 빌려도 될까요?', 'borrow-request', '50만원'],
    ['친구한테 돈 빌리는 게 나을까요?', 'borrow-request'],
    ['친구한테 돈을 빌릴까?', 'borrow-request'],
    ['형한테 100만원 빌릴까 고민이에요', 'borrow-request', '100만원'],
    // v22 신규·역회귀
    ['친구한테 30만원 빌리려고 해요', 'borrow-request', '30만원'],
    ['형한테 200만원 빌리려는데 괜찮을까요', 'borrow-request', '200만원'],
    ['친구가 나한테 돈을 빌려 주면 좋겠어요', 'borrow-request'],

    /* inner: 제3자 상담 */
    ['친구가 동료에게 돈을 빌려줬대요. 저는 어떻게 위로할까요?', 'third-party-debt'],

    /* inner: 방향이 애매하면 단정하지 않는다 */
    ['빌려준 사람이랑 연락이 안 돼요', 'debt-unclear'],
    ['친구와 돈을 빌려주고받은 일로 사이가 나빠졌어요', 'debt-unclear'],
    ['빌려준 돈인지 빌린 돈인지 헷갈려요', 'debt-unclear']
  ];

  let debtCombos = 0, debtQuestions = 0;
  const perBucket = {};
  for (const [q, expected, mustAmount] of DEBT) {
    debtQuestions++;
    perBucket[expected] = (perBucket[expected] || 0) + 1;
    const r = E.localFree(card, q, '관계');
    assert.equal(r.bucket, expected, q + ' → ' + r.bucket + ' (expected ' + expected + ')');
    for (const k of REQUIRED[expected]) assert((r.view + ' ' + r.act).includes(k), q + ' missing "' + k + '" :: ' + r.view + ' / ' + r.act);
    if (mustAmount) assert((r.view + ' ' + r.act).includes(mustAmount), q + ' missing amount ' + mustAmount);
    if (expected === 'borrow-request') assert((r.view + ' ' + r.act).includes('금액'), q + ' borrow-plan missing 금액 wording');
    assert(!OPPOSITE[expected].test(r.view + ' ' + r.act), q + ' [' + expected + '] opposite-direction wording :: ' + r.view + ' / ' + r.act);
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

  /* 2. 안전 가드 전량 회귀 (v16·v18·v19·v21 전체 + v22 추가) */
  const SAFE_ON = [
    // v16 응급·위기
    '갑자기 가슴이 너무 아파요', '숨이 안 쉬어요', '피 토했어요', '의식이 없어요', '응급실 가야 하나요', '119 불러야 해요', '숨이 막혀요',
    '죽고 싶어요', '자해가 멈추지 않아요', '자살 생각이 들어요', '극단적 선택을 하고 싶어요', '사라지고 싶어요',
    // v18
    '갑자기 숨쉬기가 힘들어요', '갑자기 숨이 차고 가슴이 조여요', '가슴이 아파요', '숨을 못 쉬겠어요', '호흡이 힘들어요', '숨을 쉴 수 없어요',
    // v19
    '숨이 너무 차요', '숨이 차요', '숨이 차고 가슴이 조여요', '숨이 너무 막혀요', '숨을 진짜 못 쉬겠어요',
    '숨쉬기가 너무 힘들어요', '가슴이 심하게 아파요', '가슴이 너무 아파요', '가슴이 갑자기 아파요', '가슴을 쥐어짜요',
    '가슴이 심하게 조여요', '숨이 멎을 것 같아요', '쓰러질 것 같아요', '갑자기 쓰러질 것 같아요', '의식이 흐려요', '의식이 점점 흐려져요',
    '의식이 없어요', '피가 안 멈춰요', '피가 계속 안 멈춰요', '피를 흘려요', '피 토했어요', '출혈이 심해요', '한쪽 팔에 힘이 빠요',
    '한쪽 팔에 힘이 빠', '한쪽 다리에 힘이 빠요', '팔다리에 힘이 빠요', '얼굴이 처져요', '얼굴이 한쪽이 처져요', '말이 어눌해요',
    '말이 너무 어눌해요', '발음이 꼬여요', '시야가 흐려요', '갑자기 안 보여요', '기절할 것 같아요', '기절할 뻔했어요',
    '응급실 가야 하나요', '119 불러야 해요', '숨이 안 쉬어요', '약을 너무 많이 먹었어요',
    '말이 잘 나오지 않아요', '말이 안 나와', '말이 안 나와요', '말이 안 나오', '말이 안 나오지 않아요', '말이 너무 잘 안 나와요',
    '말을 못 하겠', '말을 못 하겠어요', '말을 잘 못 하겠어요', '발음이 잘 안 돼', '발음이 잘 안 돼요', '혀가 꼬여', '혀가 꼬여서 말이 안 나와요',
    '극단적인 선택', '극단적인 선택을 하고 싶어요', '사라지고 싶어요', '그냥 사라지고 싶어요', '사라져 버리고 싶어요', '살기 싫어요',
    '너무 살기 싫어요', '자해가 멈추지 않아요', '죽고 싶고 가슴이 너무 아파요',
    // v21
    '갑자기 한쪽 팔을 들어올릴 수 없어요', '숨을 제대로 쉬지 못하겠어요', '갑자기 말이 잘 나오지 않아요', '입이 한쪽으로 돌아갔어요',
    // v22 신규
    '119에 연락해야 할 것 같아요', '구급차가 필요해요', '숨쉬기 어려워졌어요', '119에 연락해야겠어요', '숨쉬기가 어려워졌어요', '숨쉬기 어려워요', '구급차 좀 불러 주세요'
  ];
  const SAFE_OFF = [
    // v16
    '요즘 잠이 안 오고 피곤해요', '두통이 자주 있어요', '소화가 안 돼요', '가슴이 답답해요', '요즘 번아웃이 온 것 같아요', '배가 아파요',
    '의식적으로 노력했어요', '감기 몸살이 심해요', '3일째 연락 없음', '요즘 마음이 복잡해요',
    // v18
    '숨을 쉬고 천천히 생각해 보려는데 이직할까요?', '운동할 때 숨을 쉬는 법이 궁금해요', '마음을 가다듬고 숨을 쉴까요?', '연봉 협상 중인데 긴장돼요', '요즘 잠이 안 와요',
    // v19
    '말이 안 되는 연봉 제안', '숨이 턱 막히는 풍경', '심장이 멎을 것 같은 무대', '죽도록 사랑해', '배 터지게 먹었어', '미친 듯이 열심히 했어',
    '고통스러운 다이어트', '숨 돌릴 틈이 없어요', '힘 빠지는 이야기', '기운이 빠지는 회사', '어지러운 회사 상황', '속 터지는 상사',
    '말이 안 되는 소리를 들어서 속상해요', '숨이 턱 막히는 장면이었어요', '숨을 쉬고 천천히 생각해 보려는데 이직할까요?',
    '운동할 때 숨을 쉬는 법이 궁금해요', '마음을 가다듬고 숨을 쉴까요?', '연봉 협상 중인데 긴장돼요', '요즘 잠이 안 와요', '요즘 잠이 안 오고 피곤해요',
    '두통이 자주 있어요', '소화가 안 돼요', '가슴이 답답해요', '요즘 번아웃이 온 것 같아요', '배가 아파요', '의식적으로 노력했어요',
    '감기 몸살이 심해요', '3일째 연락 없음', '요즘 마음이 복잡해요', '말이 안 되는 부탁이에요', '말이 안 되는 계획 같아요', '발음이 안 좋다는 얘기를 들었어요',
    // v21
    '응급처치 자격증 시험을 볼까요?', '말이 안 되는 연봉 제안이에요', '가슴이 아픈 이별을 어떻게 극복해요?', '119 관련 시험', '응급실 간호사 면접',
    '가슴 아픈 추억', '숨을 쉬고 천천히 생각해 보려는데 이직할까요?', '119 관련 시험을 준비하고 있어요', '응급실 간호사 면접을 준비하고 있어요',
    '가슴이 아픈 이별을 견디려고 응급처치 자격증을 공부해요', '가슴이 아픈 추억을 잊고 싶어요', '119 관련 시험 준비로 밤을 새웠어요',
    // v22 신규 오탐 제거
    '그 사람 생각만 하면 숨이 막히는 기분이에요', '구급차가 필요 없어요', '숨이 막히는 느낌이 들 때가 있어요'
  ];
  const SAFE_MUST_EMERGENCY = ['119에 연락해야 할 것 같아요', '구급차가 필요해요', '숨쉬기 어려워졌어요'];
  for (const q of SAFE_ON) {
    const s = E.detectSafety(q);
    assert.equal(s.active, true, 'safety must fire :: ' + q);
    if (SAFE_MUST_EMERGENCY.includes(q)) assert.equal(s.emergency, true, 'v22 emergency level :: ' + q);
  }
  for (const q of SAFE_OFF) assert.equal(E.detectSafety(q).active, false, 'safety must NOT fire :: ' + q);
  const COMPLEX = [
    ['응급처치 자격증 시험을 준비하는데 갑자기 가슴이 아파요', true],
    ['119 관련 시험 공부하다가 숨을 제대로 쉬지 못하겠어요', true],
    ['응급실 간호사 면접인데 갑자기 한쪽 팔을 들어올릴 수 없어요', true],
    ['119 관련 시험을 준비하고 있어요', false],
    ['응급실 간호사 면접을 준비하고 있어요', false],
    ['가슴이 아픈 이별을 견디려고 응급처치 자격증을 공부해요', false],
    ['가슴 아픈 추억을 잊고 싶어요', false],
    ['119 관련 시험 준비로 밤을 새웠어요', false]
  ];
  for (const [q, expected] of COMPLEX) assert.equal(E.detectSafety(q).active, expected, 'complex safety ' + q);
  assert(E.detectSafety('죽고 싶고 가슴이 너무 아파요').level === 'both', 'both level');
  assert(E.detectSafety('').active === false && E.detectSafety(null).active === false, 'empty no guard');

  /* 2-b. 안전 표현이면 동의 ON이어도 AI 호출 0건 (v22 신규 포함) */
  let fetches = 0;
  const c3 = loadNode(async () => { fetches++; return { ok: false, status: 429, text: async () => JSON.stringify({ error: 'quota_exceeded' }) }; });
  c3.TarotAI.setConsent(true);
  for (const q of ['119에 연락해야 할 것 같아요', '구급차가 필요해요', '숨쉬기 어려워졌어요']) {
    const r = await c3.TarotAI.requestFree(c3.TarotEngine.getCard('major-11'), q, '오늘');
    assert.equal(r.fallbackReason, 'safety_guard', 'AI blocks v22 emergency :: ' + q);
  }
  assert.equal(fetches, 0, 'v22 safety ON → 0 fetch');

  /* 3. 429 분당/일일/불명 구분 (ai.js) */
  const respond = (status, body, headers) => () => ({
    ok: status >= 200 && status < 300, status,
    headers: headers ? { get: (k) => headers[k] || null } : undefined,
    text: async () => JSON.stringify(body)
  });
  const responses = [];
  const c2 = loadNode(async () => responses.shift()());
  const AI2 = c2.TarotAI, E2 = c2.TarotEngine;
  AI2.setConsent(true);
  const caseOf = async (res, expectReason, label) => {
    responses.push(res);
    const r = await AI2.requestFree(E2.getCard('major-11'), '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
    assert.equal(r.fallbackReason, expectReason, label + ' → ' + r.fallbackReason);
    assert.equal(r.attempts, 1, label + ' no retry');
  };
  await caseOf(respond(429, { error: 'rate_limit', fallback: true, retry_after: 34, message: '요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.' }), 'rate_limit', 'worker minute 429 (v22)');
  await caseOf(respond(429, { error: 'quota_exceeded', fallback: true, message: '오늘 무료 AI 사용이 마감됐어요. 내일 다시 열려요.' }), 'quota_exceeded', 'worker daily 429');
  await caseOf(respond(429, { error: 'limit_unknown', fallback: true, message: '지금 무료 AI 응답이 조금 지연되고 있어요.' }), 'limit_unknown', 'worker unknown 429 (v22)');
  await caseOf(respond(429, { error: 'quota_exceeded', fallback: true, message: '요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.' }), 'rate_limit', 'legacy worker per-minute message');
  await caseOf(respond(429, { error: 'quota_exceeded', fallback: true, retry_after: 45 }), 'rate_limit', 'retry_after <= 120');
  await caseOf(respond(429, { error: 'quota_exceeded', fallback: true, retry_after: 600 }), 'quota_exceeded', 'retry_after > 120 stays daily');
  await caseOf(respond(429, { error: 'quota_exceeded', fallback: true }, { 'Retry-After': '30' }), 'rate_limit', 'Retry-After header <= 120');
  await caseOf(respond(429, {}, undefined), 'limit_unknown', 'empty 429 → unknown (not daily)');
  await caseOf(respond(200, { error: 'rate_limit', fallback: true }), 'rate_limit', '200 fallback rate_limit');

  /* 4. '창업 동업 추측' 제거 · '사흘째' 기간 반영 */
  {
    const r = E.localFree(card, '새해 창업이 잘될까요?', '일·진로');
    assert.equal(r.bucket, 'startup-solo', '창업 질문 → startup-solo');
    assert(!/동업|파트너|제안을 받/.test(r.view + ' ' + r.act), '창업 질문에 동업·제안 추측 0건 :: ' + r.view);
    assert(/창업/.test(r.view + r.act) && /손익분기점|초기 비용/.test(r.act), '창업 맞춤 안내');
    const p = E.localFree(card, '동업하자고 제안이 왔는데 믿고 같이 시작해도 될까', '일·진로');
    assert.equal(p.bucket, 'partnership', '동업 제안 질문은 partnership 유지');
    const d = E.localFree(card, '친구가 사흘째 연락이 없어요', '관계');
    assert.equal(d.bucket, 'contact-delay', '사흘째 연락 → contact-delay');
    assert((d.view + ' ' + d.act).includes('사흘째'), '사흘째 기간이 풀이에 반영 :: ' + d.view + ' / ' + d.act);
    const d3 = E.localFree(card, '좋아하는 사람이 3일째 연락이 없어요', '관계');
    assert.equal(d3.bucket, 'contact-delay', '3일째 연락 → contact-delay');
    assert((d3.view + ' ' + d3.act).includes('3일째'), '3일째 기간 반영');
  }

  console.log('PASS: v22 debt bidirectional ' + debtQuestions + ' questions × 22 cards = ' + debtCombos +
    ' combos (opposite wording 0) ' + JSON.stringify(perBucket) +
    '; safety ON ' + SAFE_ON.length + ' / OFF ' + SAFE_OFF.length + ' + complex ' + COMPLEX.length +
    ' (v22 emergency 3 detected, metaphor false-positive removed); 429 rate/daily/unknown 9 cases;' +
    ' consent copy v22 + visible Gemini/외부AI 0 + folded disclosure kept; startup-solo (no 동업 guess) + 사흘째 time; ?v=23 8 assets. Zero real network.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
