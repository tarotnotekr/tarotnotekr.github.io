#!/usr/bin/env node
/* 타로노트 화면 동작 점검 (jsdom이 설치된 환경에서만 실행)
   실행: NODE_PATH=<jsdom 경로> node tools/test_dom.js
   (ESM import는 NODE_PATH를 따르지 않으므로 JSDOM_MODULE=<jsdom 경로>도 지원)
   무료 1장 → 심층 게이트 → TAROT30 해금 → 3장 선택 → 심층 풀이 → 꼬리질문 1회 → 종료 안내,
   화면 다이어트(중복 제거), 오늘의 카드 고정, 기록장(localStorage) 저장·메모·삭제,
   공유 링크 복사, 새로고침 복원, 그리고 v14 초깔끔 첫 화면(카드 위 1줄 + 질문칸 아래 AI 선택 1줄, 접힌 AI 안내)과
   동의 시 실제 질문 전송·미동의/실패 시 자체 풀이 폴백까지 확인합니다. */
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
  assert(!$('ai-settings'), 'legacy AI key settings removed');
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

  /* 0-a-2) 초깔끔 첫 화면(v14): 카드 위 1줄 + 질문칸 바로 아래 AI 선택 1줄 + 접힌 AI 안내 */
  const privacyTips = document.querySelectorAll('.privacy-tip');
  assert(privacyTips.length === 2, 'privacy tip line in both free and deep');
  assert([...privacyTips].every((t) => t.textContent.trim() === '실명·전화번호·계좌번호 같은 개인정보는 빼고 고민만 적어 주세요.'), 'privacy tip wording');
  assert($('q-free').nextElementSibling === privacyTips[0] && $('q-deep').nextElementSibling === privacyTips[1], 'privacy tip right under question inputs');
  const privacyNote = document.querySelector('.privacy-note');
  assert(privacyNote.textContent === '이름·생년월일 없이 무료 1장 · 고민은 사이트에 저장하지 않습니다', 'exact one-line privacy note');
  const privacyRow = document.querySelector('.privacy-row');
  assert(privacyRow.children.length === 1 && privacyRow.children[0] === privacyNote, 'privacy row above deck is one line only');
  const consentRows = document.querySelectorAll('.ai-consent-row');
  assert(consentRows.length === 2, 'AI consent row in free and deep');
  assert(privacyTips[0].nextElementSibling === consentRows[0] && privacyTips[1].nextElementSibling === consentRows[1], 'AI consent card sits directly under question input');
  assert([...consentRows].every((r) => r.classList.contains('ai-consent-card')), 'AI consent is a highlighted gold card (v16)');
  const consents0 = [...document.querySelectorAll('[data-ai-consent]')];
  assert(consents0.length === 2 && consents0.every((x) => x.type === 'checkbox' && x.checked === false), 'AI consent checkbox in both flows, unchecked by default');
  assert([...consentRows].every((r) => r.querySelector('.ai-consent').textContent.trim() === '✨ 내 고민 정밀 풀이 받기 (무료)'), 'AI consent label wording (v20)');
  assert([...consentRows].every((r) => r.querySelector('.ai-consent-sub').textContent.trim() === '맞춤 풀이를 위해 적은 고민 내용을 AI 서비스에 전달합니다'), 'AI consent sub line wording (v22)');
  const aiMores = [...document.querySelectorAll('details.ai-consent-more')];
  assert(aiMores.length === 2 && aiMores.every((d) => d.open === false), 'AI privacy details folded by default');
  assert(aiMores.every((d) => d.querySelector('summary').textContent === '개인정보·AI 안내'), 'AI privacy summary wording');
  const aiHonest = '선택 시 입력한 고민·주제·카드가 무료 Gemini API로 전송되며, Google 약관에 따라 제품 개선·사람 검토에 활용될 수 있습니다. 이름·연락처·민감정보는 적지 마세요. (미선택 시 기기 안 자체 풀이만 사용 · 페이지를 새로 열면 선택 해제)';
  assert(aiMores.every((d) => d.querySelector('p').textContent === aiHonest), 'honest AI disclosure exact (folded)');
  const cloneNoFold = document.body.cloneNode(true);
  cloneNoFold.querySelectorAll('details,[hidden]').forEach((n) => n.remove());
  const plainText = cloneNoFold.textContent;
  assert(!/머신러닝|검토자|고정 안내문/.test(plainText), 'long AI warning text stays folded');
  assert(plainText.includes('내 고민 정밀 풀이 받기') && plainText.includes('맞춤 풀이를 위해 적은 고민 내용을 AI 서비스에 전달합니다'), 'v22 consent card copy is visible (not folded)');
  assert(!/외부\s*AI|Gemini|제미나이/i.test(plainText), 'v21 no 외부 AI/Gemini/제미나이 brand in visible copy');
  assert(!plainText.includes('동의해도 외부 AI로 보내지 않아요'), 'old long Gemini warning removed');
  assert(appApi.aiProxyEnabled() === false, 'AI stays off until consent checkbox is checked');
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
  assert(noticeText.includes('기기 안 자체 풀이'), 'notice local engine');
  assert(noticeText.includes('내 고민 정밀 풀이 받기'), 'notice mentions opt-in');
  assert(noticeText.includes('한도 초과·오류 시에는 자체 풀이'), 'notice fallback');
  assert($('deep-notice').querySelectorAll('input').length === 0, 'deep notice has no consent checkbox');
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

  /* 7-b) v17 안전 가드(심층): 위기 표현이면 AI·타로 풀이 없이 따뜻한 위로 → 안전 안내 */
  const deck2 = $('deck-deep');
  click(deck2.children[1]);
  click(deck2.children[4]);
  click(deck2.children[7]);
  $('q-deep').value = '요즘 너무 힘들어서 죽고 싶어요';
  click($('deep-run'));
  await sleep(30);
  assert(!!rd.querySelector('.safety-guard'), 'deep safety guard rendered');
  assert(rd.textContent.includes('지금 많이 힘드셨죠. 혼자 버티지 않으셔도 돼요.'), 'deep safety guard warm crisis title (v17)');
  assert(rd.textContent.includes('얼마나 버겁고 지치셨으면') && rd.textContent.includes('결코 당신이 약해서가 아니에요'), 'deep safety guard comfort before guidance (v17)');
  assert(rd.textContent.includes('지금 마음을 편하게 털어놓을 수 있는 곳'), 'deep safety guard gentle help heading (v17)');
  assert(rd.textContent.includes('109') && rd.textContent.includes('1577-0199') && rd.textContent.includes('112') && rd.textContent.includes('119'), 'deep safety guard shows 109/1577-0199/112/119');
  assert(rd.textContent.includes('기다리고 있을게요'), 'deep safety guard warm closing (v17)');
  assert(!rd.textContent.includes('신호가 보여서') && !rd.textContent.includes('지금은 카드보다 사람이 먼저예요') && !rd.textContent.includes('안전 안내를 먼저'), 'deep safety guard has no cold system copy (v17)');
  assert(!rd.querySelector('.reading-card') && !rd.textContent.includes('지금 반복되는 패턴'), 'deep safety guard replaces tarot reading');
  assert(fetchCalls === 0, 'deep safety guard sends no network request');
  click(rd.querySelector('[data-safety-edit="deep"]'));
  await sleep(10);
  assert(rd.innerHTML === '' && $('deep-picked').hidden === true, 'safety edit resets deep picks and result');
  assert($('q-deep').value === '요즘 너무 힘들어서 죽고 싶어요', 'safety edit keeps question text for editing');

  /* 8) Legacy direct AI settings deliberately unavailable */
  assert(!$('ai-settings'),'legacy direct AI controls unavailable');
  assert(window.TarotAI.resolve().mode==='local','legacy settings cannot enable external AI');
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

  const consents=[...document.querySelectorAll('[data-ai-consent]')];
  assert(consents.length===2&&consents.every(x=>!x.checked),'consent default unchecked after full local flow');
  assert(fetchCalls===0,'no consent: zero network requests in full flow');
  let sent=[];window.fetch=async (url,opts)=>{sent.push({url,body:JSON.parse(opts.body),opts});return {ok:true,text:async()=>JSON.stringify({summary:'AI 맞춤 풀이 요약',insight:'입력하신 고민의 구체적인 상황을 카드 상징과 함께 읽어 오늘 확인할 기준을 정리했어요.',action:'오늘 확인할 사실 한 가지를 적어 보세요.',disclaimer:'참고용 풀이입니다.'})}};
  click($('tab-free'));click($('free-reset'));
  const marker='SYNTHETIC_QUESTION_ABC';$('q-free').value=marker;
  consents[0].checked=true;consents[0].dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(consents.every(x=>x.checked),'consent sync free -> deep');
  click($('deck-free').children[0]);await sleep(80);
  assert(sent.length===1,'consent on sends one AI request');
  assert(sent[0].url==='https://tarotnote-ai-proxy.tarotnote-api.workers.dev/reading','request goes to AI proxy worker');
  assert(sent[0].body.question===marker&&sent[0].body.mode==='free'&&sent[0].body.cards.length===1&&!!sent[0].body.topic,'real question + topic + card sent');
  assert(sent[0].opts.credentials==='omit'&&sent[0].opts.referrerPolicy==='no-referrer','request keeps credentials omitted / no referrer');
  assert($('result-free').textContent.includes('AI 맞춤 풀이 요약')&&$('result-free').textContent.includes('핵심 통찰'),'AI reading rendered');
  assert($('result-free').textContent.includes('선택하신 동의에 따라 입력한 고민·주제·카드로 정밀 맞춤 풀이를 만들었어요'),'AI result shows honest note');
  assert(!/Gemini|제미나이/i.test($('result-free').textContent),'v20 AI result shows no Gemini brand');
  assert($('result-free').textContent.includes('풀이 방식: 정밀 맞춤 풀이 · 주제'),'v20 AI result provider label without Gemini');
  consents[1].checked=false;consents[1].dispatchEvent(new window.Event('change',{bubbles:true}));
  assert(consents.every(x=>!x.checked),'revocation sync deep -> free');
  click($('free-reset'));
  sent=[];click($('deck-free').children[0]);await sleep(30);
  assert(sent.length===0,'revoked consent sends no AI request');
  assert($('result-free').textContent.includes('오늘의 관점')&&$('result-free').textContent.includes('이 기기 안에서만'),'revoked result uses local engine');
  consents[0].checked=true;consents[0].dispatchEvent(new window.Event('change',{bubbles:true}));
  assert([...document.querySelectorAll('.ai-consent-card')].every((c) => c.classList.contains('is-checked')), 'consent card highlights when checked');
  window.fetch=async()=>({ok:false,status:429,text:async()=>JSON.stringify({error:'quota_exceeded',fallback:true})});
  let calls429=0;const baseFetch429=window.fetch;window.fetch=async(...a)=>{calls429++;return baseFetch429(...a);};
  click($('free-reset'));$('q-free').value=marker;click($('deck-free').children[0]);await sleep(80);
  assert($('result-free').textContent.includes('오늘의 관점'),'AI failure falls back to local engine result');
  assert($('result-free').textContent.includes('오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)'),'v20 quota sold-out badge shown on 429');
  assert($('result-free').querySelector('.ai-fallback-badge[data-fallback-reason="quota_exceeded"]'),'v20 quota badge marked as sold-out');
  assert(calls429===1,'429 quota error is not retried');
  /* 12-b) v20 심층 3장 429 한도 마감 → 솔드아웃 배지 (Gemini 노출 0) */
  click($('tab-deep'));
  if(!$('deep-reset').hidden) click($('deep-reset'));
  await sleep(10);
  $('q-deep').value='심층에서도 오늘 한도가 찼을 때 어떻게 보이나요?';
  click($('deck-deep').children[0]);click($('deck-deep').children[1]);click($('deck-deep').children[2]);
  click($('deep-run'));await sleep(80);
  assert($('result-deep').querySelector('.ai-fallback-badge[data-fallback-reason="quota_exceeded"]'),'v20 deep quota sold-out badge shown');
  assert($('result-deep').textContent.includes('오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)'),'v20 deep quota sold-out wording');
  assert(!/Gemini|제미나이/i.test($('result-deep').textContent),'v20 deep quota result shows no Gemini brand');
  click($('tab-free'));
  await sleep(10);

  /* 12-c) v21 429 분당 제한 → '잠시 뒤 다시 열려요' 배지 (일일 한도 마감 문구와 구분) */
  window.fetch=async()=>({ok:false,status:429,text:async()=>JSON.stringify({error:'quota_exceeded',fallback:true,message:'요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.'})});
  let callsRate=0;const baseFetchRate=window.fetch;window.fetch=async(...a)=>{callsRate++;return baseFetchRate(...a);};
  click($('free-reset'));$('q-free').value=marker;click($('deck-free').children[0]);await sleep(80);
  assert($('result-free').querySelector('.ai-fallback-badge[data-fallback-reason="rate_limit"]'),'v21 rate-limit badge shown on per-minute 429');
  assert($('result-free').textContent.includes('잠시 뒤 다시 열려요 (지금은 기본 풀이로 보여드려요)'),'v21 rate-limit wording');
  assert(!$('result-free').textContent.includes('내일 다시 열려요'),'v21 rate-limit badge does not say tomorrow');
  assert(callsRate===1,'v21 rate-limit 429 is not retried');
  /* 12-d) v21 429 retry_after ≤ 120초 → 분당 제한으로 분류 */
  window.fetch=async()=>({ok:false,status:429,text:async()=>JSON.stringify({error:'quota_exceeded',fallback:true,retry_after:30})});
  click($('free-reset'));$('q-free').value=marker;click($('deck-free').children[0]);await sleep(80);
  assert($('result-free').querySelector('.ai-fallback-badge[data-fallback-reason="rate_limit"]'),'v21 retry_after<=120s classed as rate-limit');
  /* 12-e) v21 429 일일 한도 마감 메시지 → 오늘 마감 배지 */
  window.fetch=async()=>({ok:false,status:429,text:async()=>JSON.stringify({error:'quota_exceeded',fallback:true,message:'오늘 무료 AI 사용이 마감됐어요. 내일 다시 열려요.'})});
  click($('free-reset'));$('q-free').value=marker;click($('deck-free').children[0]);await sleep(80);
  assert($('result-free').querySelector('.ai-fallback-badge[data-fallback-reason="quota_exceeded"]'),'v21 daily quota badge shown');
  assert($('result-free').textContent.includes('오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)'),'v21 daily quota wording');
  /* 12-f) v22 429 원인 불명(limit_unknown) → 일일 한도로 단정하지 않고 일반 일시 안내 배지 */
  window.fetch=async()=>({ok:false,status:429,text:async()=>JSON.stringify({error:'limit_unknown',fallback:true,message:'지금 무료 AI 응답이 조금 지연되고 있어요.'})});
  click($('free-reset'));$('q-free').value=marker;click($('deck-free').children[0]);await sleep(80);
  assert($('result-free').querySelector('.ai-fallback-badge[data-fallback-reason="temporary"]'),'v22 unknown 429 gets temporary badge, not sold-out');
  assert($('result-free').textContent.includes('지금은 정밀 맞춤 풀이가 잠시 어려워 기기 안 자체 풀이로 보여드려요.'),'v22 unknown 429 wording is temporary');
  assert(!$('result-free').textContent.includes('내일 다시 열려요'),'v22 unknown 429 does not say tomorrow');

  /* 13) v17 안전 가드(무료): AI ON이어도 응급·위기 표현에는 요청 0건 + 따뜻한 위로 → 안전 안내 */
  window.TAROTNOTE_CONFIG.AI_RETRY_DELAY_MS=15;
  let safetyCalls=0;window.fetch=async(...a)=>{safetyCalls++;return {ok:true,text:async()=>JSON.stringify({summary:'AI 맞춤 풀이 요약',insight:'입력하신 고민의 구체적인 상황을 카드 상징과 함께 읽어 오늘 확인할 기준을 정리했어요.',action:'오늘 확인할 사실 한 가지를 적어 보세요.',disclaimer:'참고용 풀이입니다.'})};};
  const beforeJournal=journalStore().length;
  click($('free-reset'));$('q-free').value='갑자기 가슴이 너무 아파요';click($('deck-free').children[0]);await sleep(60);
  assert(!!$('result-free').querySelector('.safety-guard'),'free emergency safety guard rendered');
  assert($('result-free').textContent.includes('지금 많이 놀라고 아프시겠어요.'),'emergency guard warm title (v17)');
  assert($('result-free').textContent.includes('몸이 보내는 급한 신호는 무엇보다 먼저 돌봐야 해요')&&$('result-free').textContent.includes('혼자 참거나 지나가길 기다리지 마시고'),'emergency guard comfort first (v17)');
  assert($('result-free').textContent.includes('119')&&$('result-free').textContent.includes('응급실')&&$('result-free').textContent.includes('가장 빠르고 안전해요'),'emergency guard shows 119/ER guidance');
  assert($('result-free').textContent.includes('몸이 괜찮아지신 뒤에 언제든 다시 만나요'),'emergency guard warm closing (v17)');
  assert(!$('result-free').querySelector('.reading-card')&&$('free-picked').hidden,'emergency guard hides tarot card reading');
  assert(safetyCalls===0,'emergency guard sends no AI request even with consent on');
  assert(journalStore().length===beforeJournal,'emergency guard adds no journal entry');
  click($('free-reset'));$('q-free').value='죽고 싶을 만큼 힘들어요';click($('deck-free').children[1]);await sleep(30);
  assert(!!$('result-free').querySelector('.safety-guard')&&$('result-free').textContent.includes('109')&&$('result-free').textContent.includes('1577-0199'),'crisis guard shows 109 and 1577-0199');
  assert($('result-free').textContent.includes('지금 많이 힘드셨죠. 혼자 버티지 않으셔도 돼요.')&&$('result-free').textContent.includes('지금 마음을 편하게 털어놓을 수 있는 곳'),'crisis guard warm title and gentle heading (v17)');
  assert(safetyCalls===0,'crisis guard sends no AI request even with consent on');
  click($('result-free').querySelector('[data-safety-edit="free"]'));
  assert($('result-free').innerHTML===''&&$('free-picked').hidden&&$('q-free').value==='죽고 싶을 만큼 힘들어요','free safety edit resets result and keeps question');
  click($('free-reset'));$('q-free').value='죽고 싶고 가슴이 너무 아파요';click($('deck-free').children[3]);await sleep(30);
  assert(!!$('result-free').querySelector('.safety-guard')&&$('result-free').querySelector('[data-safety-level="both"]'),'both emergency+crisis safety guard rendered');
  assert($('result-free').textContent.includes('지금 많이 힘드시고 놀라우셨겠어요')&&$('result-free').textContent.includes('가까운 응급실')&&$('result-free').textContent.includes('109')&&$('result-free').textContent.includes('기다리고 있을게요'),'both guard shows emergency + crisis comfort and help');
  assert(safetyCalls===0,'both guard sends no AI request even with consent on');
  click($('free-reset'));$('q-free').value='요즘 잠이 안 오고 피곤해요';click($('deck-free').children[2]);await sleep(80);
  assert(!$('result-free').querySelector('.safety-guard')&&$('result-free').textContent.includes('AI 맞춤 풀이 요약'),'normal health worry passes to normal AI reading');
  assert(safetyCalls===1,'normal health worry sends one AI request');

  /* 14) v16 AI 자동 재시도 1회: 5xx 1번 뒤 성공 */
  let retryCalls=0;window.fetch=async()=>{retryCalls++;if(retryCalls===1)return {ok:false,status:502,text:async()=>JSON.stringify({error:'upstream_error',fallback:true})};return {ok:true,text:async()=>JSON.stringify({summary:'재시도 성공 풀이',insight:'첫 시도가 잠시 실패해서 한 번 더 시도해 맞춤 풀이를 받았어요. 카드 상징과 함께 기준을 정리해 보세요.',action:'오늘 확인할 사실 한 가지를 적어 보세요.',disclaimer:'참고용 풀이입니다.'})};};
  click($('free-reset'));$('q-free').value=marker;click($('deck-free').children[0]);await sleep(160);
  assert(retryCalls===2,'5xx transient error retried exactly once');
  assert($('result-free').textContent.includes('재시도 성공 풀이'),'AI reading shown after retry success');
  assert(!$('result-free').querySelector('.ai-fallback-badge'),'no fallback badge after retry success');
  /* 2번 모두 실패하면 폴백(재시도 1회뿐) */
  let failCalls=0;window.fetch=async()=>{failCalls++;return {ok:false,status:503,text:async()=>JSON.stringify({error:'upstream_error',fallback:true})};};
  click($('free-reset'));$('q-free').value=marker;click($('deck-free').children[0]);await sleep(160);
  assert(failCalls===2,'two transient failures stop after one retry');
  assert($('result-free').textContent.includes('지금은 정밀 맞춤 풀이가 잠시 어려워')&&$('result-free').textContent.includes('오늘의 관점'),'fallback shown after retry exhausted');
  assert($('result-free').querySelector('.ai-fallback-badge[data-fallback-reason="temporary"]'),'v20 temporary error badge is not sold-out');
  if(failures)process.exitCode=1;else console.log('PASS: v16 consent card + safety guard + AI retry + consent-gated question+topic+card AI request, local fallback, consent sync/revocation; all requests mocked.');
  dom.window.close();
})().catch(e=>{console.error(e);process.exitCode=1;});
