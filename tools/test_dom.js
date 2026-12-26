#!/usr/bin/env node
/* 타로노트 화면 동작 점검 (jsdom이 설치된 환경에서만 실행)
   실행: NODE_PATH=<jsdom 경로> node tools/test_dom.js
   (ESM import는 NODE_PATH를 따르지 않으므로 JSDOM_MODULE=<jsdom 경로>도 지원)
   무료 1장 → 심층 게이트 → TAROT30 해금 → 3장 선택 → 심층 풀이 → 꼬리질문 1회 → 종료 안내,
   화면 다이어트(중복 제거), 오늘의 카드 고정, 기록장(localStorage) 저장·메모·삭제,
   공유 링크 복사, AI 설정 기본 닫힘, 새로고침 복원까지 확인합니다. */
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

  let copied = null;
  try {
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText: (t) => { copied = t; return Promise.resolve(); } },
      configurable: true
    });
  } catch (e) {
    window.navigator.clipboard = { writeText: (t) => { copied = t; return Promise.resolve(); } };
  }

  const scripts = ['config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js', 'app.js'];
  for (const file of scripts) {
    let code = fs.readFileSync(path.join(ROOT, file), 'utf8');
    // 기본 DOM 점검은 AI_PROXY_URL을 비운 '로컬 모드'를 검증합니다(설정이 켜져 있어도 동일하게 확인).
    // AI_PROXY_URL이 채워진 'AI 연결 모드'는 아래 12) 섹션의 mock 테스트가 담당합니다.
    if (file === 'config.js') code += '\nwindow.TAROTNOTE_CONFIG.AI_PROXY_URL = "";';
    window.eval(code + '\n//# sourceURL=' + file);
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
  const journalStore = () => JSON.parse(window.localStorage.getItem('tarotnote_journal_v1') || '[]');
  const dailyStore = () => JSON.parse(window.localStorage.getItem('tarotnote_daily_v1') || 'null');
  const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));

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

  /* 0-a) 화면 다이어트 · 중복 제거 · 접이식 설정 */
  const noticeHeads = [...document.querySelectorAll('h3')].filter((h) => h.textContent.includes('3장 심층 풀이를 보시기 전에'));
  assert(noticeHeads.length === 1, 'single deep notice heading (no duplicate)');
  assert(document.querySelectorAll('#pass, .pass-panel').length === 0, 'duplicate bottom pass panel removed');
  assert(document.querySelectorAll('input[placeholder="이용권 코드"]').length === 1, 'single pass code input');
  assert(document.querySelectorAll('.gumroad-link').length === 1, 'single gumroad link');
  assert([...document.querySelectorAll('h3')].filter((h) => h.textContent.includes('30일 동안')).length === 1, 'single price pass box');
  assert($('ai-settings').tagName === 'DETAILS' && $('ai-settings').open === false, 'ai settings folded (details closed) by default');
  const pm = document.querySelector('.privacy-more');
  assert(!!pm && pm.tagName === 'DETAILS' && pm.open === false, 'detailed privacy folded by default');
  assert(document.querySelector('.privacy-note').textContent.includes('이름·생년월일 없이 무료 1장'), 'one-line privacy copy');
  assert($('journal-all').tagName === 'DETAILS' && $('journal-all').open === false, 'journal list folded by default');
  assert(!!$('journal-empty') && visible($('journal-empty')), 'journal empty state visible');
  assert(!visible($('shared-banner')), 'shared banner hidden without ?cards');
  assert(!!$('daily-draw'), 'daily card button present');

  /* 0-b) 첫 화면 무료 우선 · 고민별 빠른 시작 칩 */
  assert(!document.querySelector('.price-compare'), 'hero price compare badge removed');
  assert(!bodyText.includes('전화 타로'), 'no price compare copy on first screen');
  assert(document.querySelector('.hero-free-note').textContent.includes('무료 1장 · 가입 없이 바로 보기'), 'hero free-first note');
  assert($('tab-free').classList.contains('is-active') && $('tab-free').getAttribute('aria-selected') === 'true' && !$('tab-deep').classList.contains('is-active'), 'free tab active by default');
  assert($('flow-free').hidden === false && $('flow-deep').hidden === true, 'free flow shown by default');
  // 심층 게이트는 제목 + 3줄 + 버튼 하나, 코드 입력은 접힌 상태
  assert(document.querySelector('.gate-cta').textContent.trim() === '$2.99로 30일 열기', 'single gate CTA with price');
  const gateCode = document.querySelector('details.gate-code');
  assert(!!gateCode && gateCode.open === false, 'pass code input folded by default');
  assert(gateCode.contains($('gate-code')), 'pass code input lives inside folded details');
  assert(document.querySelectorAll('#deep-gate .gate-card > .btn').length === 1 && document.querySelectorAll('#deep-gate .gate-card > .btn.gumroad-link').length === 1, 'gate shows a single button/link');
  assert(document.querySelectorAll('#deep-gate .gate-code .btn').length === 1, 'code redeem button folded inside details');
  assert(!bodyText.includes('Gumroad에서 결제하기'), 'verbose gate label removed');
  const freeQuick = document.querySelectorAll('.quick-chip[data-target="q-free"]');
  const deepQuick = document.querySelectorAll('.quick-chip[data-target="q-deep"]');
  assert(freeQuick.length === 4, 'free quick start 4 chips');
  assert(deepQuick.length === 4, 'deep quick start 4 chips');
  assert([...freeQuick].map((b) => b.textContent).join('|') === '연애·재회|이직·직장|금전|펫타로', 'quick start labels');
  const freeQuickHint = document.querySelector('.quick-hint[data-hint-for="q-free"]');
  const deepQuickHint = document.querySelector('.quick-hint[data-hint-for="q-deep"]');
  assert(!!freeQuickHint && freeQuickHint.hidden === true, 'free quick hint hidden initially');
  assert(!!deepQuickHint && deepQuickHint.hidden === true, 'deep quick hint hidden initially');

  /* 0-b-1) 빠른 시작 칩: 빈 입력칸에만 채우고, 이미 적은 글은 덮어쓰지 않는다 */
  $('q-free').value = '';
  click(freeQuick[0]);
  assert($('q-free').value === freeQuick[0].getAttribute('data-text'), 'quick chip fills empty question');
  assert(freeQuick[0].getAttribute('aria-pressed') === 'true' && freeQuick[0].classList.contains('is-selected'), 'quick chip selected state');
  assert(freeQuick[1].getAttribute('aria-pressed') === 'false', 'other quick chips unselected');
  assert(document.activeElement === $('q-free'), 'quick chip focuses question field');
  assert(freeQuickHint.hidden === true, 'quick hint stays hidden after fill');
  $('q-free').value = '이미 적어 둔 질문이에요.';
  $('q-free').dispatchEvent(new window.Event('input', { bubbles: true }));
  click(freeQuick[3]);
  assert($('q-free').value === '이미 적어 둔 질문이에요.', 'quick chip does not overwrite existing text');
  assert(freeQuick[3].getAttribute('aria-pressed') === 'false' && freeQuick[0].getAttribute('aria-pressed') === 'false', 'quick chip not selected when text kept');
  assert(!freeQuickHint.hidden && freeQuickHint.textContent.includes('그대로 두었어요. 바꾸려면 지운 뒤 눌러 주세요.'), 'quick hint shown when text exists');
  assert(document.activeElement === $('q-free'), 'quick chip keeps focus on question field when text kept');
  $('q-free').value = '';
  $('q-free').dispatchEvent(new window.Event('input', { bubbles: true }));
  assert(freeQuickHint.hidden === true, 'quick hint cleared by manual edit');
  click(freeQuick[3]);
  assert($('q-free').value === freeQuick[3].getAttribute('data-text'), 'quick chip fills again after clearing');
  assert(freeQuick[3].getAttribute('aria-pressed') === 'true' && freeQuick[0].getAttribute('aria-pressed') === 'false', 'quick chip selection switches when empty');
  assert(freeQuickHint.hidden === true, 'quick hint cleared after fill');
  $('q-free').value = '직접 고쳐 쓴 질문이에요.';
  $('q-free').dispatchEvent(new window.Event('input', { bubbles: true }));
  assert([...freeQuick].every((b) => b.getAttribute('aria-pressed') === 'false'), 'manual edit clears quick chip selection');

  /* 0-b-2) 고민 문장 함께 저장 체크박스: 기본 해제(opt-in) */
  const saveQFree = $('save-question-free');
  const saveQDeep = $('save-question-deep');
  assert(!!saveQFree && saveQFree.type === 'checkbox' && saveQFree.checked === false, 'free save-question checkbox exists and default off');
  assert(!!saveQDeep && saveQDeep.type === 'checkbox' && saveQDeep.checked === false, 'deep save-question checkbox exists and default off');
  assert(saveQFree.closest('label').textContent.includes('이 기기에 내 고민 문장도 함께 저장'), 'save-question label wording');
  assert(saveQFree.closest('label').textContent.includes('공용 PC에서는 끄기 권장'), 'save-question shared-pc hint');
  assert(document.body.textContent.includes('이 기기 브라우저에만 저장되며 서버로 전송되지 않아요'), 'journal privacy note wording');

  /* 0-c) 오늘의 카드: 날짜 시드 기반 하루 1장 고정 */
  const appApi = window.TarotNoteApp;
  assert(!!appApi && typeof appApi.dailyCardIdFor === 'function', 'app API exposed');

  /* 0-a-2) 개인정보 한 줄 안내 · AI_PROXY_URL 미설정(빈 URL) 기본 동작 */
  const privacyTips = document.querySelectorAll('.privacy-tip');
  assert(privacyTips.length === 2, 'privacy tip line in both free and deep');
  assert([...privacyTips].every((t) => t.textContent.trim() === '실명·전화번호·계좌번호 같은 개인정보는 빼고 고민만 적어 주세요.'), 'privacy tip wording');
  assert($('q-free').nextElementSibling === privacyTips[0] && $('q-deep').nextElementSibling === privacyTips[1], 'privacy tip right under question inputs');
  const proxyNotes = document.querySelectorAll('[data-ai-proxy-note]');
  assert(proxyNotes.length === 2 && [...proxyNotes].every((n) => n.hidden === true), 'ai proxy notes hidden when AI_PROXY_URL empty');
  assert(document.querySelector('.privacy-note').textContent.includes('고민은 내 기기에서만 처리'), 'privacy note local wording when proxy empty');
  assert([...document.querySelectorAll('[data-notice-local-only]')].every((n) => n.hidden === false), 'local-only notice lines visible when proxy empty');
  assert(appApi.aiProxyEnabled() === false, 'ai proxy disabled when AI_PROXY_URL empty');
  const todayKey = appApi.dateKey();
  const expectedDaily = appApi.dailyCardIdFor(todayKey);
  assert(expectedDaily === appApi.dailyCardIdFor(todayKey), 'daily seed deterministic');
  assert(appApi.dailyCardIdFor('2026-12-24') === appApi.dailyCardIdFor('2026-12-24'), 'same date same card');
  click($('daily-draw'));
  await sleep(20);
  assert(visible($('daily-result')), 'daily result visible');
  const dailyId = $('daily-result').querySelector('.tarot-art').getAttribute('data-card');
  assert(dailyId === expectedDaily, 'daily card matches date seed');
  assert($('daily-result').textContent.includes('오늘의 카드'), 'daily eyebrow text');
  assert(dailyStore() && dailyStore().cardId === dailyId && dailyStore().date === todayKey, 'daily stored in localStorage');
  assert($('journal-count').textContent === '1개', 'daily saved to journal');
  assert(journalStore().length === 1 && journalStore()[0].type === 'daily', 'journal daily entry stored');
  assert($('daily-result').querySelector('[data-share-png="daily"]') && $('daily-result').querySelector('[data-share-link="daily"]'), 'daily share buttons present');
  click($('daily-draw'));
  await sleep(10);
  assert($('daily-result').querySelector('.tarot-art').getAttribute('data-card') === dailyId, 'daily stays same card on repeat click');
  assert(journalStore().length === 1, 'daily not duplicated on repeat click');
  assert($('daily-draw').textContent.includes('다시 보기'), 'daily button label updated');

  /* 1) 무료 1장 */
  $('q-free').value = '요즘 회사 일이 손에 잘 안 잡혀요. 어떻게 하면 좋을까요?';
  const freeQuestion = $('q-free').value;
  const freeTopic = $('topics-free').children[1];
  click(freeTopic);
  assert($('topics-free').children[1].getAttribute('aria-checked') === 'true', 'topic selected');
  click($('deck-free').children[3]);
  await sleep(30);
  assert(visible($('free-picked')), 'free reveal visible');
  assert($('result-free').textContent.includes('오늘의 관점'), 'free view shown');
  assert($('result-free').textContent.includes('오늘 해볼 일'), 'free action shown');
  assert($('result-free').textContent.includes('이 기기 안에서만'), 'free local note');
  assert($('free-picked').textContent.includes('일·진로'), 'free topic shown');
  assert(visible($('free-reset')), 'free reset shown');
  assert($('deck-free').children[3].disabled === true, 'picked card disables deck');
  assert(fetchCalls === 0, 'free flow sends no network request');

  /* 1-b) 기록장 저장 · 메모 · 필터 · 개별 삭제 */
  assert(journalStore().length === 2, 'free pick saved to journal');
  const latestEntry = journalStore()[0];
  const pickedFreeId = $('free-picked').querySelector('.tarot-art').getAttribute('data-card');
  assert(latestEntry.type === 'one' && latestEntry.typeLabel === '1장', 'journal free entry type');
  assert(latestEntry.cards[0].id === pickedFreeId && latestEntry.cards[0].orientation === 'upright', 'journal stores card id + orientation');
  assert(latestEntry.question === '', 'journal stores no question by default (opt-in off)');
  assert(latestEntry.topic === '일·진로', 'journal stores topic');
  assert(!!latestEntry.summary && latestEntry.summary.length > 4, 'journal stores short summary');
  assert(latestEntry.createdAt > 0, 'journal stores timestamp');
  assert($('journal-count').textContent === '2개', 'journal count updated');
  assert(visible($('journal-latest')), 'journal latest preview visible');
  assert($('journal-latest').textContent.includes('정방향'), 'journal shows upright orientation');
  const memoInput = $('journal-latest').querySelector('[data-journal-memo="' + latestEntry.id + '"]');
  assert(!!memoInput, 'journal memo input present');
  memoInput.value = '오늘 해볼 일 메모';
  memoInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert(journalStore()[0].memo === '오늘 해볼 일 메모', 'journal memo saved to localStorage');
  const listMemo = $('journal-list').querySelector('[data-journal-memo="' + latestEntry.id + '"]');
  assert(listMemo && listMemo.value === '오늘 해볼 일 메모', 'journal memo synced to list copy');
  assert(!$('journal-latest').querySelector('[data-journal-reuse]'), 'reuse question button hidden when question not stored');

  // 필터 탭: 3장 기록 없음 → 빈 안내
  click(document.querySelector('.journal-tab[data-filter="deep"]'));
  assert($('journal-list').children.length === 0 && visible($('journal-list-empty')), 'journal filter empty state');
  click(document.querySelector('.journal-tab[data-filter="all"]'));
  assert($('journal-list').children.length === 2, 'journal filter all shows all');

  // 개별 삭제: 오늘의 카드 기록 삭제
  const dailyEntry = journalStore().find((e) => e.type === 'daily');
  const delBtn = $('journal-list').querySelector('[data-journal-delete="' + dailyEntry.id + '"]');
  assert(!!delBtn, 'journal delete button present');
  click(delBtn);
  assert(journalStore().length === 1 && journalStore()[0].type === 'one', 'individual journal delete removes only that entry');
  assert($('journal-count').textContent === '1개', 'journal count after delete');
  assert(visible($('toast')), 'toast shown after delete');

  /* 1-c) 공유 링크 복사 (무료) */
  const freeShareBtn = $('result-free').querySelector('[data-share-link="free"]');
  const freePngBtn = $('result-free').querySelector('[data-share-png="free"]');
  assert(!!freeShareBtn && !!freePngBtn, 'free share buttons present');
  copied = null;
  click(freeShareBtn);
  await sleep(20);
  assert(copied === 'https://tarotnotekr.github.io/?cards=' + pickedFreeId, 'share link copied with card id');
  assert($('result-free').querySelector('[data-share-status="free"]').textContent.includes('링크를 복사했어요'), 'share status feedback');
  assert(visible($('toast')) && $('toast').textContent.includes('링크를 복사했어요'), 'share toast feedback');
  // 캔버스 미지원 환경에서는 안내만 표시 (에러 없음)
  const origGetContext = window.HTMLCanvasElement.prototype.getContext;
  window.HTMLCanvasElement.prototype.getContext = function () { return null; };
  click(freePngBtn);
  await sleep(10);
  assert($('result-free').querySelector('[data-share-status="free"]').textContent.includes('지원하지 않아요'), 'png graceful fallback without canvas');
  window.HTMLCanvasElement.prototype.getContext = origGetContext;

  /* 1-d) 고민 문장 함께 저장 opt-in: 체크한 뽑기만 질문 원문 저장 */
  click($('free-reset'));
  saveQFree.checked = true;
  saveQFree.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert(saveQDeep.checked === true, 'save-question checkbox synced on to deep');
  $('q-free').value = freeQuestion;
  $('q-free').dispatchEvent(new window.Event('input', { bubbles: true }));
  click($('deck-free').children[4]);
  await sleep(30);
  assert(journalStore().length === 2, 'opt-in free pick adds journal entry');
  const optInEntry = journalStore()[0];
  assert(optInEntry.type === 'one' && optInEntry.question === freeQuestion, 'question stored when opt-in checked');
  assert(optInEntry.question.length <= 500, 'stored question capped at 500');
  assert(!!$('journal-latest').querySelector('[data-journal-reuse]'), 'reuse question button shown for stored question');
  click($('journal-latest').querySelector('[data-journal-delete="' + optInEntry.id + '"]'));
  assert(journalStore().length === 1, 'opt-in entry can be deleted');
  saveQFree.checked = false;
  saveQFree.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert(saveQDeep.checked === false, 'save-question checkbox synced off to deep');

  /* 2) 무료 → 심층 전환: 안내 문구·게이트 */
  const toDeep = $('result-free').querySelector('[data-switch="deep"]');
  assert(!!toDeep, 'deep switch button present');
  assert(toDeep.textContent === '더 깊게 보기 (카드 3장)', 'deep switch label');
  assert($('result-free').lastElementChild === toDeep || $('result-free').querySelector('.reading-card').lastElementChild === toDeep, 'deep switch is the last element of free result');
  click(toDeep);
  await sleep(10);
  assert(visible($('flow-deep')) && !visible($('flow-free')), 'deep flow active');
  assert(visible($('deep-gate')) && !visible($('deep-body')), 'gate shown before pass code');
  assert($('q-deep').value.includes('회사 일이'), 'question carried to deep');
  const noticeText = $('deep-notice').textContent;
  assert(noticeText.includes('3장 심층 풀이를 보시기 전에'), 'notice heading');
  assert(noticeText.includes('서버로 보내지 않아요'), 'notice free local');
  assert(noticeText.includes('카드 3장이 AI 풀이를 만들기 위해 서버로 전송돼요'), 'notice transfer');
  assert(noticeText.includes('이름이나 생년월일은 보내지 않아요'), 'notice no pii');
  assert(noticeText.includes('고민 내용, 선택한 주제, 뽑은 카드 3장'), 'notice items');
  assert(noticeText.includes('기기 안 풀이로 만들어요'), 'dynamic notice local');
  assert($('deep-run').getAttribute('aria-describedby') === 'deep-notice', 'run button describedby single notice');

  /* 3) 코드: 오류 → TAROT30 해금 */
  $('gate-code').value = 'WRONGCODE';
  click($('gate-redeem'));
  assert($('gate-status').className.includes('is-error'), 'wrong code error');
  assert(visible($('deep-gate')), 'still gated');
  $('gate-code').value = 'tarot30';
  click($('gate-redeem'));
  await sleep(10);
  assert(!visible($('deep-gate')) && visible($('deep-body')), 'TAROT30 unlocks deep body');
  assert($('gate-status').textContent.includes('코드가 적용됐어요'), 'gate status applied');
  assert($('deep-pass-note').textContent.includes('이용 중'), 'pass status active in deep body');
  assert($('deep-pass-note').textContent.includes('D-30'), 'pass D-30');
  assert($('deck-deep').children.length === 22, 'deep deck rendered after unlock');
  $('q-deep').value = '';
  click(deepQuick[2]);
  assert($('q-deep').value === deepQuick[2].getAttribute('data-text'), 'deep quick chip fills empty question');
  assert(deepQuick[2].getAttribute('aria-pressed') === 'true' && document.activeElement === $('q-deep'), 'deep quick chip selected and focused');
  // 심층 입력칸에도 이미 적은 글이 있으면 덮어쓰지 않고 안내만 보여준다
  $('q-deep').value = '이미 적은 심층 질문이에요.';
  $('q-deep').dispatchEvent(new window.Event('input', { bubbles: true }));
  click(deepQuick[0]);
  assert($('q-deep').value === '이미 적은 심층 질문이에요.', 'deep quick chip does not overwrite existing text');
  assert(!deepQuickHint.hidden && deepQuickHint.textContent.includes('그대로 두었어요'), 'deep quick hint shown when text exists');

  /* 4) 카드 3장 선택 */
  assert($('deep-run').disabled === true, 'run disabled before 3 picks');
  $('q-deep').value = '요즘 사람들과의 관계에서 자꾸 같은 자리에서 넘어져요. 어떻게 바라보면 좋을까요?';
  const deepQuestion = $('q-deep').value;
  const deck = $('deck-deep');
  click(deck.children[0]);
  assert($('deep-slots').textContent.includes('2번 자리 · 놓친 점'), 'slot guide 2');
  click(deck.children[5]);
  assert($('deep-run').disabled === true, 'run disabled at 2 picks');
  click(deck.children[9]);
  await sleep(10);
  assert($('deep-run').disabled === false, 'run enabled at 3 picks');
  assert($('deep-picked').children.length === 3, '3 picked cards shown');
  assert($('deep-picked').textContent.includes('지금 반복되는 패턴'), 'slot 1 label');
  assert($('deep-picked').textContent.includes('놓친 점'), 'slot 2 label');
  assert($('deep-picked').textContent.includes('다음 행동'), 'slot 3 label');

  /* 5) 심층 풀이 실행 (로컬) */
  click($('deep-run'));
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

  /* 5-b) 심층 결과 기록장 저장 + 공유 */
  assert(journalStore().length === 2, 'deep result saved to journal');
  const deepEntry = journalStore()[0];
  assert(deepEntry.type === 'deep' && deepEntry.typeLabel === '3장', 'journal deep entry type');
  assert(deepEntry.cards.length === 3 && deepEntry.cards.every((c) => c.id && c.name_ko), 'journal deep entry has 3 cards');
  assert(deepEntry.question === '', 'journal deep stores no question by default (opt-in off)');
  assert(deepEntry.summary.length > 4, 'journal deep summary stored');
  assert($('journal-count').textContent === '2개', 'journal count after deep');

  const deepLinkBtn = rd.querySelector('[data-share-link="deep"]');
  const deepPngBtn = rd.querySelector('[data-share-png="deep"]');
  assert(!!deepLinkBtn && !!deepPngBtn, 'deep share buttons present');
  copied = null;
  click(deepLinkBtn);
  await sleep(20);
  assert(!!copied && /^https:\/\/tarotnotekr\.github\.io\/\?cards=/.test(copied), 'deep share link copied');
  const copiedIds = decodeURIComponent(copied.split('?cards=')[1]).split(',');
  assert(copiedIds.length === 3, 'deep share link contains 3 card ids');

  /* 6) 꼬리질문 1회 (칩 클릭) */
  const firstChip = rd.querySelector('.followup-chip');
  const chipQ = firstChip.textContent;
  click(firstChip);
  await sleep(400);
  assert(!!$('followup-result'), 'followup answer shown');
  assert($('followup-result').textContent.includes(chipQ), 'followup echoes question');
  assert($('followup-result').textContent.includes('다음에는') || $('followup-result').querySelectorAll('p').length >= 4, 'followup answer fields');
  assert(!$('followup-input'), 'input removed after one followup');
  assert($('followup-area').textContent.includes('이번 질문은 여기까지예요'), 'end note shown');
  assert(rd.querySelectorAll('.followup-chip').length === 0, 'chips removed after use');
  assert(!!rd.querySelector('[data-share-link="deep"]'), 'share buttons persist after followup rerender');

  /* 7) 새 고민으로 다시 뽑기 */
  const again = rd.querySelector('[data-action="deep-reset-again"]');
  assert(!!again, 'reset-again button');
  click(again);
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
  click($('ai-save'));
  assert($('ai-status').textContent.includes('OpenAI'), 'ai saved status');
  assert(document.querySelector('[data-notice-dynamic]').textContent.includes('OpenAI'), 'notice dynamic switched to AI');
  click($('ai-clear'));
  assert($('ai-status').textContent.includes('기기 안 풀이'), 'ai cleared');
  assert(document.querySelector('[data-notice-dynamic]').textContent.includes('기기 안 풀이'), 'notice dynamic back to local');
  $('ai-settings').open = false;

  /* 9) 무료 다시 뽑기 */
  click($('tab-free'));
  click($('free-reset'));
  assert($('free-picked').hidden === true && $('result-free').innerHTML === '', 'free reset clears');
  assert($('deck-free').children.length === 22 && !$('deck-free').children[0].disabled, 'free deck usable again');

  /* 10) 전체 지우기 (두 번 확인) */
  assert(journalStore().length === 2, 'journal still has 2 entries before clear');
  click($('journal-clear'));
  assert($('journal-clear').getAttribute('data-confirm') === '1' && $('journal-clear').textContent.includes('한 번 더'), 'clear needs second click');
  assert(journalStore().length === 2, 'first click does not clear');
  click($('journal-clear'));
  assert(journalStore().length === 0, 'second click clears journal');
  assert($('journal-count').textContent === '0개' && visible($('journal-empty')), 'journal empty after clear');
  assert($('journal-latest').hidden === true, 'latest hidden after clear');

  /* 10-b) 심층 opt-in: 체크하면 질문 원문도 기록장에 저장 */
  click($('tab-deep'));
  assert(saveQDeep.checked === false, 'deep checkbox off before opt-in');
  saveQDeep.checked = true;
  saveQDeep.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert(saveQFree.checked === true, 'deep checkbox syncs on to free');
  const deepOptQ = '심층에도 질문을 저장해 볼까요?';
  $('q-deep').value = deepOptQ;
  $('q-deep').dispatchEvent(new window.Event('input', { bubbles: true }));
  const ddeck = $('deck-deep');
  click(ddeck.children[0]);
  click(ddeck.children[1]);
  click(ddeck.children[2]);
  await sleep(10);
  click($('deep-run'));
  await sleep(400);
  assert(journalStore().length === 1 && journalStore()[0].type === 'deep', 'deep opt-in result recorded');
  assert(journalStore()[0].question === deepOptQ, 'deep question stored when opt-in checked');
  click($('journal-latest').querySelector('[data-journal-delete="' + journalStore()[0].id + '"]'));
  assert(journalStore().length === 0, 'deep opt-in entry deleted');
  saveQDeep.checked = false;
  saveQDeep.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert(saveQFree.checked === false, 'deep checkbox syncs off to free');

  /* 11) 새로고침 재현: 저장된 기록장·오늘의 카드·공유 링크 복원 */
  const dom2 = new JSDOM(html, { url: 'https://tarotnotekr.github.io/?cards=major-00,major-05', runScripts: 'outside-only', pretendToBeVisual: true });
  const w2 = dom2.window;
  const d2 = w2.document;
  w2.fetch = window.fetch;
  const seedJournal = [{
    id: 'j-seed', createdAt: Date.now(), day: appApi.dateKey(), type: 'one', typeLabel: '1장', topic: '관계',
    question: '다시 방문한 질문', cards: [{ id: 'major-00', name_ko: '바보', orientation: 'upright' }],
    summary: '오늘 해볼 작은 걸음', memo: '저장된 메모'
  }];
  w2.localStorage.setItem('tarotnote_journal_v1', JSON.stringify(seedJournal));
  w2.localStorage.setItem('tarotnote_daily_v1', JSON.stringify({ date: appApi.dateKey(), cardId: expectedDaily }));
  for (const file of scripts) {
    w2.eval(fs.readFileSync(path.join(ROOT, file), 'utf8') + '\n//# sourceURL=reload-' + file);
  }
  if (d2.readyState === 'loading') {
    await new Promise((res) => d2.addEventListener('DOMContentLoaded', res));
  }
  await sleep(30);
  assert(d2.getElementById('journal-count').textContent === '1개', 'reload restores journal count');
  assert(!d2.getElementById('journal-latest').hidden, 'reload shows latest journal preview');
  assert(d2.getElementById('journal-latest').textContent.includes('다시 방문한 질문'), 'reload shows previous question');
  assert(d2.getElementById('journal-latest').textContent.includes('바보'), 'reload shows previous card');
  assert(d2.getElementById('journal-latest').querySelector('[data-journal-memo]').value === '저장된 메모', 'reload restores memo');
  assert(!d2.getElementById('daily-result').hidden, 'reload shows same-day daily card');
  assert(d2.getElementById('daily-result').querySelector('.tarot-art').getAttribute('data-card') === expectedDaily, 'reload daily card unchanged');
  assert(!d2.getElementById('shared-banner').hidden, 'shared banner visible with ?cards');
  assert(d2.getElementById('shared-cards').textContent.includes('바보') && d2.getElementById('shared-cards').textContent.includes('The Fool'), 'shared banner shows shared card');
  assert(d2.getElementById('shared-cards').children.length === 2, 'shared banner shows 2 cards');
  d2.getElementById('shared-dismiss').dispatchEvent(new w2.Event('click', { bubbles: true }));
  assert(d2.getElementById('shared-banner').hidden, 'shared banner can be dismissed');
  dom2.window.close();

  /* 12) 무료 Gemini Worker(AI_PROXY_URL) 연동: mock 성공 · 429 폴백 */
  const PROXY_URL = 'https://tarotnote-ai-proxy.example.workers.dev';
  const FREE_LOADING_TEXT = '카드를 읽으며 사연을 살펴보는 중이에요...';
  const FALLBACK_BADGE_TEXT = '오늘 AI 풀이량이 잠시 마감되어 기본 풀이를 보여드려요.';
  const freeAiResp = {
    summary: '급여와 이직 사이, 기다림의 값을 먼저 따져볼 때예요',
    insight: '급여가 제때 나오지 않는 상황에서 기다리는 시간이 불안한 게 당연해요. 정의의 저울은 받아야 할 것과 기다릴 수 있는 것을 나눠 보라고 말해요.',
    action: '최근 3개월 급여 입금 내역과 근로계약서상 지급일을 한 장에 정리해 보세요.',
    disclaimer: '이 풀이는 참고용이며, 최종 선택은 본인 몫이에요.'
  };
  const deepAiResp = {
    summary: '기다림의 끝을 정하기 전에 조건을 숫자로 확인해 보세요',
    insight: '급여가 밀린 회사에 남을지 이직할지 사이에서, 지금은 양쪽 조건을 같은 표에 놓고 비교하는 게 먼저예요.',
    deepSections: [
      { title: '상황 진단', body: '1번 카드의 저울은 지금 회사에서 받아야 할 것과 실제로 받은 것의 차이를 보여 줘요.' },
      { title: '숨은 변수와 주의점', body: '2번 카드의 등불은 혼자 불안을 키우기보다 기록으로 사실을 남기라는 조언이에요.' },
      { title: '흐름과 선택 기준', body: '3번 카드의 샘물은 작은 조건부터 확인해 선택의 기준을 세우는 방향을 가리켜요.' },
      { title: '현실 체크리스트', items: ['급여 지급일과 미지급 기간을 급여명세서·이체 내역으로 정리하기', '이직처의 채용 일정과 조건을 확인하기', '생활비로 버틸 수 있는 개월 수를 계산하기'] }
    ],
    action: '오늘 급여 이체 내역과 계약서상 지급일을 나란히 적어 보세요.',
    disclaimer: '이 풀이는 참고용이며, 최종 선택과 책임은 본인에게 있어요.'
  };

  async function bootProxyDom(proxyUrl, fetchImpl) {
    const pdom = new JSDOM(html, { url: 'https://tarotnotekr.github.io/', runScripts: 'outside-only', pretendToBeVisual: true });
    const pw = pdom.window;
    const pd = pw.document;
    pw.fetch = fetchImpl;
    pw.addEventListener('error', (e) => errors.push('proxy: ' + String(e.error || e.message)));
    pw.console.error = (...a) => errors.push('proxy: ' + a.join(' '));
    for (const file of scripts) {
      let code = fs.readFileSync(path.join(ROOT, file), 'utf8');
      if (file === 'config.js') {
        code += '\nwindow.TAROTNOTE_CONFIG.AI_PROXY_URL = ' + JSON.stringify(proxyUrl) + ';';
      }
      pw.eval(code + '\n//# sourceURL=proxy-' + file);
    }
    if (pd.readyState === 'loading') {
      await new Promise((res) => pd.addEventListener('DOMContentLoaded', res));
    }
    await sleep(30);
    return { dom: pdom, w: pw, d: pd };
  }

  /* 12-a) Worker mock 성공: 로딩 → AI 결과 표시, 요청 형식 확인 */
  {
    const calls = [];
    const fetchMock = (url, opts) => new Promise((resolve) => {
      let body = null;
      try { body = JSON.parse(opts.body); } catch (e) {}
      calls.push({ url, opts, body, resolve });
    });
    const { dom: pdom, w: pw, d: pd } = await bootProxyDom(PROXY_URL, fetchMock);
    const p$ = (id) => pd.getElementById(id);
    const pclick = (elm) => elm.dispatchEvent(new pw.Event('click', { bubbles: true }));

    assert(pw.TarotNoteApp.aiProxyEnabled() === true, 'proxy enabled with AI_PROXY_URL');
    assert(pw.TarotAI.proxyEndpoint() === PROXY_URL + '/reading', 'proxy endpoint appends /reading');
    assert(!pd.querySelector('[data-ai-proxy-note]').hidden, 'ai proxy training note visible');
    assert(pd.querySelector('[data-ai-proxy-note]').textContent.includes('Google 제품'), 'ai proxy note mentions google product improvement');
    assert(pd.querySelector('.privacy-note').textContent.includes('무료 AI(Gemini)'), 'privacy note switches to AI wording');
    assert(pd.querySelector('[data-privacy-more-free]').textContent.includes('Cloudflare Worker'), 'privacy detail switches to transfer wording');
    assert(pd.querySelector('[data-notice-dynamic]').textContent.includes('무료 AI(Gemini)'), 'deep notice dynamic text mentions free AI');
    assert(pd.querySelector('[data-notice-dynamic]').textContent.includes('무료 1장을 뽑으면'), 'proxy notice covers free 1-card transfer');
    assert([...pd.querySelectorAll('[data-notice-local-only]')].every((n) => n.hidden === true), 'local-only notice lines hidden when proxy on');
    assert(pd.querySelector('[data-notice-sendlist]').textContent.includes('무료 1장은 1장'), 'send list mentions free 1 card when proxy on');

    const pq = pd.getElementById('q-free');
    pq.value = '회사를 이직해야 할까요? 급여가 못나온다는데 기다려야하는지..';
    pq.dispatchEvent(new pw.Event('input', { bubbles: true }));
    pclick(pd.getElementById('deck-free').children[3]);
    await sleep(10);
    assert(p$('result-free').textContent.includes(FREE_LOADING_TEXT), 'free loading text shown');
    assert(calls.length === 1 && calls[0].url === PROXY_URL + '/reading' && calls[0].opts.method === 'POST', 'free proxy call url/method');
    assert(calls[0].body.mode === 'free' && calls[0].body.question.includes('급여가 못나온다는데'), 'free proxy body question');
    assert(calls[0].body.cards.length === 1 && !!calls[0].body.cards[0].id && !!calls[0].body.cards[0].nameKo && calls[0].body.cards[0].reversed === false && calls[0].body.cards[0].positionLabel === '오늘의 한 장', 'free proxy body card shape');

    calls[0].resolve({ ok: true, status: 200, text: async () => JSON.stringify(freeAiResp) });
    await sleep(30);
    const fres = p$('result-free');
    assert(fres.textContent.includes(freeAiResp.summary), 'free AI summary shown');
    assert(fres.textContent.includes('핵심 통찰') && fres.textContent.includes(freeAiResp.insight), 'free AI insight shown');
    assert(fres.textContent.includes('지금 해볼 일') && fres.textContent.includes(freeAiResp.action), 'free AI action shown');
    assert(fres.textContent.includes('Google 제품·머신러닝 개선'), 'free AI training note in result');
    assert(fres.textContent.includes('AI 풀이 · Gemini'), 'free AI source meta');
    assert(!fres.querySelector('.ai-fallback-badge'), 'free AI no fallback badge');
    const pj = JSON.parse(pw.localStorage.getItem('tarotnote_journal_v1') || '[]');
    assert(pj.length === 1 && pj[0].summary === freeAiResp.summary, 'free AI summary saved to journal');

    pclick(p$('tab-deep'));
    p$('gate-code').value = 'TAROT30';
    pclick(p$('gate-redeem'));
    await sleep(10);
    const deepAiQ = '급여가 밀린 회사에 계속 있어야 할까요? 이직 준비를 해야 할까요?';
    p$('q-deep').value = deepAiQ;
    p$('q-deep').dispatchEvent(new pw.Event('input', { bubbles: true }));
    const pdeck = p$('deck-deep');
    pclick(pdeck.children[0]);
    pclick(pdeck.children[1]);
    pclick(pdeck.children[2]);
    await sleep(10);
    pclick(p$('deep-run'));
    await sleep(10);
    assert(p$('deep-status').textContent.includes(FREE_LOADING_TEXT), 'deep loading text shown');
    assert(calls.length === 2 && calls[1].body.mode === 'deep' && calls[1].body.question === deepAiQ, 'deep proxy called with mode/question');
    assert(calls[1].body.cards.length === 3, 'deep body has 3 cards');
    assert(calls[1].body.cards.every((c) => !!c.id && !!c.nameKo && typeof c.reversed === 'boolean' && !!c.positionLabel), 'deep card shape');
    assert(calls[1].body.cards.map((c) => c.positionLabel).join('|') === '지금 반복되는 패턴|놓친 점|다음 행동', 'deep card position labels');

    calls[1].resolve({ ok: true, status: 200, text: async () => JSON.stringify(deepAiResp) });
    await sleep(30);
    const prd = p$('result-deep');
    assert(prd.textContent.includes(deepAiResp.summary), 'deep AI summary shown');
    assert(prd.textContent.includes('핵심 통찰') && prd.textContent.includes(deepAiResp.insight), 'deep AI insight shown');
    assert(prd.textContent.includes('상황 진단') && prd.textContent.includes(deepAiResp.deepSections[0].body), 'deep AI situation section');
    assert(prd.textContent.includes('숨은 변수와 주의점') && prd.textContent.includes(deepAiResp.deepSections[1].body), 'deep AI hidden variable section');
    assert(prd.textContent.includes('흐름과 선택 기준') && prd.textContent.includes(deepAiResp.deepSections[2].body), 'deep AI flow section');
    assert(prd.textContent.includes('현실 체크리스트') && prd.querySelectorAll('.action-steps li').length === 3, 'deep AI checklist 3 items');
    assert(prd.textContent.includes(deepAiResp.action), 'deep AI action shown');
    assert(prd.textContent.includes('AI 풀이 · Gemini'), 'deep AI source meta');
    assert(!prd.querySelector('.ai-fallback-badge'), 'deep AI no fallback badge');
    assert(prd.querySelectorAll('.followup-chip').length === 3, 'deep AI followup chips filled from local engine');
    const fchip2 = prd.querySelector('.followup-chip');
    pclick(fchip2);
    await sleep(400);
    assert(!!p$('followup-result'), 'deep AI followup answered locally');
    pdom.window.close();
  }

  /* 12-b) Worker 429(한도 초과) → 로컬 폴백 + 안내 배지 */
  {
    const calls = [];
    const fetch429 = async (url, opts) => {
      let body = null;
      try { body = JSON.parse(opts.body); } catch (e) {}
      calls.push({ url, opts, body });
      return { ok: false, status: 429, text: async () => JSON.stringify({ error: 'quota_exceeded', fallback: true }) };
    };
    const { dom: fdom, w: fw, d: fd } = await bootProxyDom(PROXY_URL, fetch429);
    const f$ = (id) => fd.getElementById(id);
    const fclick = (elm) => elm.dispatchEvent(new fw.Event('click', { bubbles: true }));

    f$('q-free').value = '이직 고민이에요';
    f$('q-free').dispatchEvent(new fw.Event('input', { bubbles: true }));
    fclick(fd.getElementById('deck-free').children[2]);
    await sleep(40);
    const fres = f$('result-free');
    assert(fres.textContent.includes('오늘의 관점') && fres.textContent.includes('오늘 해볼 일'), 'free falls back to local reading on 429');
    const fbadge = fres.querySelector('.ai-fallback-badge');
    assert(!!fbadge && fbadge.textContent === FALLBACK_BADGE_TEXT, 'free fallback badge text');
    assert(fres.textContent.includes('기본 풀이는 이 기기 안에서 만들었어요.'), 'free fallback local note');
    assert(!fres.textContent.includes('서버로 보내지 않았어요'), 'free fallback does not claim local-only');
    const fj = JSON.parse(fw.localStorage.getItem('tarotnote_journal_v1') || '[]');
    assert(fj.length === 1 && fj[0].type === 'one', 'free fallback journal saved');

    fclick(f$('tab-deep'));
    f$('gate-code').value = 'TAROT30';
    fclick(f$('gate-redeem'));
    await sleep(10);
    f$('q-deep').value = '심층 이직 고민이에요';
    f$('q-deep').dispatchEvent(new fw.Event('input', { bubbles: true }));
    const fdeck = f$('deck-deep');
    fclick(fdeck.children[0]);
    fclick(fdeck.children[1]);
    fclick(fdeck.children[2]);
    await sleep(10);
    fclick(f$('deep-run'));
    await sleep(40);
    const frd = f$('result-deep');
    assert(frd.textContent.includes('지금 반복되는 패턴') && frd.textContent.includes('기기 내 풀이'), 'deep falls back to local reading on 429');
    const fdbadge = frd.querySelector('.ai-fallback-badge');
    assert(!!fdbadge && fdbadge.textContent === FALLBACK_BADGE_TEXT, 'deep fallback badge text');
    assert(calls.length === 2 && calls[0].body.mode === 'free' && calls[1].body.mode === 'deep', 'both proxy requests reached worker mock');
    fdom.window.close();
  }

  if (errors.length) { failures += errors.length; console.log('PAGE ERRORS:', errors.slice(0, 5)); }
  console.log(failures ? `FAILURES: ${failures}` : 'OK: all DOM flow tests passed');
  process.exit(failures ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
