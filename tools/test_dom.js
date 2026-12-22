#!/usr/bin/env node
/* 타로노트 화면 동작 점검 (jsdom이 설치된 환경에서만 실행)
   실행: NODE_PATH=<jsdom 경로> node tools/test_dom.js
   무료 1장 → 심층 게이트 → TAROT30 해금 → 3장 선택 → 심층 풀이 → 꼬리질문 1회 → 종료 안내까지 확인합니다. */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(/<link[^>]+fonts\.googleapis\.com[^>]*>/g, '')
  .replace(/<link[^>]+fonts\.gstatic\.com[^>]*>/g, '');

(async () => {
  let JSDOM;
  try {
    const mod = await import(process.env.JSDOM_MODULE || 'jsdom');
    JSDOM = mod.JSDOM || (mod.default && mod.default.JSDOM);
  } catch (e) {
    console.log('SKIP: jsdom not installed (' + e.message + ')');
    process.exit(0);
  }

  const dom = new JSDOM(html, { url: 'https://tarotnotekr.github.io/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const document = window.document;

  let fetchCalls = 0;
  window.fetch = function () { fetchCalls++; return Promise.reject(new Error('network disabled in test')); };

  const scripts = ['config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js', 'app.js'];
  for (const file of scripts) {
    window.eval(fs.readFileSync(path.join(ROOT, file), 'utf8') + '\n//# sourceURL=' + file);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (document.readyState === 'loading') {
    await new Promise((res) => document.addEventListener('DOMContentLoaded', res));
  }
  await sleep(30);
  let failures = 0;
  const fail = (msg) => { failures++; console.log('FAIL:', msg); };
  const assert = (cond, msg) => { if (!cond) fail(msg); };
  const $ = (id) => document.getElementById(id);
  const visible = (el) => !!el && !el.hidden;

  const errors = [];
  window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));
  window.console.error = (...a) => errors.push(a.join(' '));

  /* 초기 상태 */
  assert($('deck-free').children.length === 22, 'free deck has 22 cards');
  assert($('topics-free').children.length === 4, 'free topics 4');
  assert($('topics-deep').children.length === 8, 'deep topics 8');
  assert(!visible($('flow-deep')), 'deep flow hidden initially');
  assert(!visible($('flow-deep')) && visible($('deep-gate')), 'deep flow hidden, gate ready inside it');
  assert(visible($('deep-body')) === false, 'deep body hidden initially');
  assert(document.querySelector('.gumroad-link').getAttribute('href') === 'https://acadora.gumroad.com/l/tarotnote-30day-pass', 'gumroad product link from config');
  assert(document.querySelector('.price').textContent === '$2.99', 'price label $2.99');
  const bodyText = document.body.textContent;
  assert(!bodyText.includes('유료 운영 여부는 아직'), 'no pending-paid wording');
  assert(!/\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/.test(bodyText), 'no phone number');

  /* 0) 가격 비교 문구 · 고민별 빠른 시작 칩 */
  assert(bodyText.includes('전화 타로 10분 12,000원'), 'price compare copy in hero');
  assert(document.querySelector('.price-compare .price').textContent === '$2.99', 'price compare uses config price');
  const freeQuick = document.querySelectorAll('.quick-chip[data-target="q-free"]');
  const deepQuick = document.querySelectorAll('.quick-chip[data-target="q-deep"]');
  assert(freeQuick.length === 4, 'free quick start 4 chips');
  assert(deepQuick.length === 4, 'deep quick start 4 chips');
  assert([...freeQuick].map((b) => b.textContent).join('|') === '연애·재회|이직·직장|금전|펫타로', 'quick start labels');
  $('q-free').value = '이미 적어 둔 질문이에요.';
  freeQuick[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('q-free').value === freeQuick[0].getAttribute('data-text'), 'quick chip fills question');
  assert(freeQuick[0].getAttribute('aria-pressed') === 'true' && freeQuick[0].classList.contains('is-selected'), 'quick chip selected state');
  assert(freeQuick[1].getAttribute('aria-pressed') === 'false', 'other quick chips unselected');
  assert(document.activeElement === $('q-free'), 'quick chip focuses question field');
  freeQuick[3].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('q-free').value === freeQuick[3].getAttribute('data-text'), 'quick chip replaces existing text');
  assert(freeQuick[3].getAttribute('aria-pressed') === 'true' && freeQuick[0].getAttribute('aria-pressed') === 'false', 'quick chip selection switches');
  $('q-free').value = '직접 고쳐 쓴 질문이에요.';
  $('q-free').dispatchEvent(new window.Event('input', { bubbles: true }));
  assert([...freeQuick].every((b) => b.getAttribute('aria-pressed') === 'false'), 'manual edit clears quick chip selection');

  /* 1) 무료 1장 */
  $('q-free').value = '요즘 회사 일이 손에 잘 안 잡혀요. 어떻게 하면 좋을까요?';
  const freeTopic = $('topics-free').children[1];
  freeTopic.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('topics-free').children[1].getAttribute('aria-checked') === 'true', 'topic selected');
  $('deck-free').children[3].dispatchEvent(new window.Event('click', { bubbles: true }));
  await sleep(30);
  assert(visible($('free-picked')), 'free reveal visible');
  assert($('result-free').textContent.includes('오늘의 관점'), 'free view shown');
  assert($('result-free').textContent.includes('오늘 해볼 일'), 'free action shown');
  assert($('result-free').textContent.includes('이 기기 안에서만'), 'free local note');
  assert($('free-picked').textContent.includes('일·진로'), 'free topic shown');
  assert(visible($('free-reset')), 'free reset shown');
  assert($('deck-free').children[3].disabled === true, 'picked card disables deck');
  assert(fetchCalls === 0, 'free flow sends no network request');

  /* 2) 무료 → 심층 전환: 안내 문구·게이트 */
  const toDeep = $('result-free').querySelector('[data-switch="deep"]');
  assert(!!toDeep, 'deep switch button present');
  toDeep.dispatchEvent(new window.Event('click', { bubbles: true }));
  await sleep(10);
  assert(visible($('flow-deep')) && !visible($('flow-free')), 'deep flow active');
  assert(visible($('deep-gate')) && !visible($('deep-body')), 'gate shown before pass code');
  assert($('q-deep').value.includes('회사 일이'), 'question carried to deep');
  const noticeText = $('deep-notice-gate').textContent;
  assert(noticeText.includes('3장 심층 풀이를 보시기 전에'), 'notice heading');
  assert(noticeText.includes('서버로 보내지 않아요'), 'notice free local');
  assert(noticeText.includes('카드 3장이 AI 풀이를 만들기 위해 서버로 전송돼요'), 'notice transfer');
  assert(noticeText.includes('이름이나 생년월일은 보내지 않아요'), 'notice no pii');
  assert(noticeText.includes('고민 내용, 선택한 주제, 뽑은 카드 3장'), 'notice items');
  assert(noticeText.includes('기기 안 풀이로 만들어요'), 'dynamic notice local');

  /* 3) 코드: 오류 → TAROT30 해금 */
  $('gate-code').value = 'WRONGCODE';
  $('gate-redeem').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('gate-status').className.includes('is-error'), 'wrong code error');
  assert(visible($('deep-gate')), 'still gated');
  $('gate-code').value = 'tarot30';
  $('gate-redeem').dispatchEvent(new window.Event('click', { bubbles: true }));
  await sleep(10);
  assert(!visible($('deep-gate')) && visible($('deep-body')), 'TAROT30 unlocks deep body');
  assert($('pass-status').textContent.includes('이용 중'), 'pass status active');
  assert($('pass-status').textContent.includes('D-30'), 'pass D-30');
  assert($('deck-deep').children.length === 22, 'deep deck rendered after unlock');
  deepQuick[2].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('q-deep').value === deepQuick[2].getAttribute('data-text'), 'deep quick chip fills question');
  assert(deepQuick[2].getAttribute('aria-pressed') === 'true' && document.activeElement === $('q-deep'), 'deep quick chip selected and focused');

  /* 4) 카드 3장 선택 */
  assert($('deep-run').disabled === true, 'run disabled before 3 picks');
  $('q-deep').value = '요즘 사람들과의 관계에서 자꾸 같은 자리에서 넘어져요. 어떻게 바라보면 좋을까요?';
  const deck = $('deck-deep');
  deck.children[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('deep-slots').textContent.includes('2번 자리 · 놓친 점'), 'slot guide 2');
  deck.children[5].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('deep-run').disabled === true, 'run disabled at 2 picks');
  deck.children[9].dispatchEvent(new window.Event('click', { bubbles: true }));
  await sleep(10);
  assert($('deep-run').disabled === false, 'run enabled at 3 picks');
  assert($('deep-picked').children.length === 3, '3 picked cards shown');
  assert($('deep-picked').textContent.includes('지금 반복되는 패턴'), 'slot 1 label');
  assert($('deep-picked').textContent.includes('놓친 점'), 'slot 2 label');
  assert($('deep-picked').textContent.includes('다음 행동'), 'slot 3 label');

  /* 5) 심층 풀이 실행 (로컬) */
  $('deep-run').dispatchEvent(new window.Event('click', { bubbles: true }));
  await sleep(400);
  const rd = $('result-deep');
  assert(rd.textContent.includes('지금 반복되는 패턴'), 'result pattern');
  assert(rd.textContent.includes('놓친 점'), 'result blind');
  assert(rd.textContent.includes('3장 연결 풀이'), 'result story');
  assert(rd.textContent.includes('다음 행동'), 'result action');
  assert(rd.textContent.includes('주의할 점'), 'result watch');
  assert(rd.textContent.includes('카드 근거:'), 'result card basis');
  assert(rd.textContent.includes('기기 내 풀이'), 'result source meta');
  assert(rd.querySelectorAll('.followup-chip').length === 3, '3 followup chips');
  assert(!!$('followup-input') && !!$('followup-submit'), 'followup input exists');
  assert(rd.querySelectorAll('.action-steps li').length === 3, '3 action steps');
  assert(fetchCalls === 0, 'local deep sends no network request');

  /* 6) 꼬리질문 1회 (칩 클릭) */
  const firstChip = rd.querySelector('.followup-chip');
  const chipQ = firstChip.textContent;
  firstChip.dispatchEvent(new window.Event('click', { bubbles: true }));
  await sleep(400);
  assert(!!$('followup-result'), 'followup answer shown');
  assert($('followup-result').textContent.includes(chipQ), 'followup echoes question');
  assert($('followup-result').textContent.includes('다음에는') || $('followup-result').querySelectorAll('p').length >= 4, 'followup answer fields');
  assert(!$('followup-input'), 'input removed after one followup');
  assert($('followup-area').textContent.includes('이번 질문은 여기까지예요'), 'end note shown');
  assert(rd.querySelectorAll('.followup-chip').length === 0, 'chips removed after use');

  /* 7) 새 고민으로 다시 뽑기 */
  const again = rd.querySelector('[data-action="deep-reset-again"]');
  assert(!!again, 'reset-again button');
  again.dispatchEvent(new window.Event('click', { bubbles: true }));
  await sleep(20);
  assert(rd.innerHTML === '', 'result cleared on reset');
  assert($('deep-run').disabled === true, 'run disabled after reset');
  assert($('deep-picked').hidden === true, 'picked row hidden after reset');
  assert(!$('followup-input'), 'no leftover followup');

  /* 8) AI 설정 UI */
  $('ai-settings').open = true;
  $('ai-provider').value = 'openai';
  $('ai-provider').dispatchEvent(new window.Event('change', { bubbles: true }));
  assert(!$('ai-key').classList.contains('is-hidden'), 'key field visible for openai');
  $('ai-key').value = 'sk-test-key';
  $('ai-save').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('ai-status').textContent.includes('OpenAI'), 'ai saved status');
  assert(document.querySelector('[data-notice-dynamic]').textContent.includes('OpenAI'), 'notice dynamic switched to AI');
  $('ai-clear').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('ai-status').textContent.includes('기기 안 풀이'), 'ai cleared');
  assert(document.querySelector('[data-notice-dynamic]').textContent.includes('기기 안 풀이'), 'notice dynamic back to local');

  /* 9) 무료 다시 뽑기 */
  $('tab-free').dispatchEvent(new window.Event('click', { bubbles: true }));
  $('free-reset').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert($('free-picked').hidden === true && $('result-free').innerHTML === '', 'free reset clears');
  assert($('deck-free').children.length === 22 && !$('deck-free').children[0].disabled, 'free deck usable again');

  if (errors.length) { failures += errors.length; console.log('PAGE ERRORS:', errors.slice(0, 5)); }
  console.log(failures ? `FAILURES: ${failures}` : 'OK: all DOM flow tests passed');
  process.exit(failures ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
