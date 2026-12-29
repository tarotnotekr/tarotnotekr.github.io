#!/usr/bin/env node
/* 타로노트 v20→v21 앞면 문구 · 한도/분당 제한 분류 자체 점검 (Node 18+)
   실행: node tools/test_v20.js
   - 보이는 화면(접힌 details 바깥)에 'Gemini' / '제미나이' / '외부 AI' 0건, 법적 고지(details 안쪽)는 그대로 유지
   - 동의 카드 제목·보조 설명이 v21 문구와 정확히 일치
   - 결과 화면 문구(ai.js providerLabel · app.js 안내문 · 폴백 배지)에 Gemini 0건
   - 하루 한도(429 / quota_exceeded / resource_exhausted) → 솔드아웃 문구, 분당 제한 → '잠시 뒤 다시 열려요', 일시 오류 → 일반 안내
   - ?v=21 캐시 버스터 8곳
   실제 네트워크 없음. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const TITLE = '✨ 내 고민 정밀 풀이 받기 (무료)';
const SUB = '켜 두면 AI가 적은 고민을 읽어 맞춤 풀이를 드려요 (저장 안 함)';
const SOLD_OUT = '오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)';
const RATE_LIMIT = '잠시 뒤 다시 열려요 (지금은 기본 풀이로 보여드려요)';
const TEMP = '지금은 정밀 맞춤 풀이가 잠시 어려워 기기 안 자체 풀이로 보여드려요.';

(async () => {
  const html = read('index.html');
  const appSrc = read('app.js');
  const aiSrc = read('ai.js');

  /* 1. index.html: 접힌 details 바깥의 보이는 글에 Gemini/제미나이 0건 */
  const detailsBlocks = html.match(/<details[\s\S]*?<\/details>/g) || [];
  assert.equal(detailsBlocks.length, 4, 'index.html details blocks (2 consent + 2 others expected)');
  const consentDetails = detailsBlocks.filter((d) => d.includes('ai-consent-more'));
  assert.equal(consentDetails.length, 2, 'two folded consent disclosure blocks');
  assert(consentDetails.every((d) => d.includes('무료 Gemini API') && d.includes('Google 약관') && d.includes('제품 개선·사람 검토')),
    'folded legal disclosure keeps Google Gemini / Google terms / product improvement facts');

  let visible = html.replace(/<details[\s\S]*?<\/details>/g, '');
  visible = visible.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
  assert(!/Gemini|제미나이|외부\s*AI/i.test(visible), 'no Gemini/제미나이/외부 AI in visible first-screen copy');
  assert(!visible.includes('무료 AI로 내 고민 정확히 풀이하기'), 'old consent label gone from visible copy');
  assert(visible.includes(TITLE), 'v20 consent title present');
  assert.equal(html.split(TITLE).length - 1, 2, 'v20 consent title in both free and deep');
  assert.equal(html.split(SUB).length - 1, 2, 'v20 consent sub line in both free and deep');
  assert(visible.includes('‘내 고민 정밀 풀이 받기’를 켜면'), 'deep notice refers to new label');
  assert(visible.includes('‘내 고민 정밀 풀이 받기’를 켠 경우에만'), 'footer refers to new label');

  /* 2. ?v=21 캐시 버스터 8곳 */
  const assets = ['styles.css', 'config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js', 'metrics.js', 'app.js'];
  for (const a of assets) {
    assert(html.includes(`${a}?v=21`), `${a}?v=21`);
  }
  assert(!/\?v=20/.test(html), 'no leftover ?v=20');

  /* 3. 스크립트 문자열에 Gemini/제미나이 0건 (화면 삽입 문구) */
  const stringRx = /(['"`])(?:(?!\1)[^\\]|\\.)*\1/g;
  for (const [name, src] of [['app.js', appSrc], ['ai.js', aiSrc]]) {
    const literals = src.match(stringRx) || [];
    const hits = literals.filter((s) => /Gemini|제미나이/i.test(s));
    assert.equal(hits.length, 0, name + ' visible string literals mention Gemini: ' + hits.join(' | '));
  }
  assert(appSrc.includes(SOLD_OUT), 'app.js has sold-out wording');
  assert(appSrc.includes(RATE_LIMIT), 'app.js has rate-limit wording');
  assert(appSrc.includes(TEMP), 'app.js has temporary fallback wording');
  assert(appSrc.includes("data-fallback-reason"), 'fallback badge carries reason marker');
  assert(!appSrc.includes('무료 Gemini 맞춤 풀이'), 'old Gemini result note removed');
  assert(!appSrc.includes('무료 AI 맞춤 풀이가 잠시 어려워'), 'old fallback badge removed');

  /* 4. ai.js providerLabel + AI mock 응답 분류 */
  const c = { console, setTimeout, clearTimeout, AbortController };
  let fetches = 0, nextResponse = null;
  c.fetch = async () => { fetches++; return nextResponse(); };
  c.window = c;
  vm.createContext(c);
  for (const f of ['config.js', 'data/samples.js', 'data/cards.js', 'engine.js', 'ai.js']) {
    vm.runInContext(read(f), c, { filename: f });
  }
  const AI = c.TarotAI;
  const E = c.TarotEngine;
  const card = E.getCard('major-11');
  assert.equal(AI.providerLabel('worker'), '정밀 맞춤 풀이', 'provider label without Gemini');
  assert.equal(AI.providerLabel('local'), '기기 내 풀이', 'local provider label');
  assert(!/Gemini|제미나이/i.test(AI.providerLabel('worker')), 'provider label no brand');

  const respond = (status, body) => () => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) });
  AI.setConsent(true);

  // 429 quota_exceeded → 재시도 없음, reason quota_exceeded
  nextResponse = respond(429, { error: 'quota_exceeded', fallback: true });
  let f0 = fetches;
  let r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallback, true); assert.equal(r.fallbackReason, 'quota_exceeded');
  assert.equal(r.attempts, 1); assert.equal(fetches - f0, 1, '429 not retried');

  // v21: 429 분당 제한(Worker message '1분 뒤에 다시') → rate_limit, 재시도 없음
  nextResponse = respond(429, { error: 'quota_exceeded', fallback: true, message: '요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.' });
  f0 = fetches;
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'rate_limit'); assert.equal(r.attempts, 1); assert.equal(fetches - f0, 1, 'rate-limit 429 not retried');

  // v21: retry_after ≤ 120초 → rate_limit
  nextResponse = respond(429, { error: 'quota_exceeded', fallback: true, retry_after: 40 });
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'rate_limit');

  // v21: error 'rate_limit' / 'daily_limit' 코드 분리
  nextResponse = respond(429, { error: 'rate_limit', fallback: true });
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'rate_limit');
  nextResponse = respond(429, { error: 'daily_limit', fallback: true });
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'quota_exceeded');

  // v21: 일일 한도 마감 message → quota_exceeded
  nextResponse = respond(429, { error: 'quota_exceeded', fallback: true, message: '오늘 무료 AI 사용이 마감됐어요. 내일 다시 열려요.' });
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'quota_exceeded');

  // 200 + fallback quota_exceeded → 재시도 없음
  nextResponse = respond(200, { error: 'quota_exceeded', fallback: true });
  f0 = fetches;
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'quota_exceeded'); assert.equal(r.attempts, 1); assert.equal(fetches - f0, 1);

  // 503 + resource_exhausted → 재시도 없음(한도 이유)
  nextResponse = respond(503, { error: 'resource_exhausted', fallback: true });
  f0 = fetches;
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'resource_exhausted'); assert.equal(r.attempts, 1); assert.equal(fetches - f0, 1);

  // 503 upstream_error 두 번 → 1회 재시도 후 upstream_error
  nextResponse = respond(503, { error: 'upstream_error', fallback: true });
  f0 = fetches;
  r = await AI.requestFree(card, '요즘 일이 너무 힘들어요', '일·진로', { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'upstream_error'); assert.equal(r.attempts, 2); assert.equal(fetches - f0, 2, 'temporary 503 retried once');

  // 429 deep도 재시도 없음
  nextResponse = respond(429, { error: 'quota_exceeded', fallback: true });
  const picked = [E.getCard('major-00'), E.getCard('major-11'), E.getCard('major-19')];
  const input = E.buildInput('요즘 일이 너무 힘들어요', '일·진로', picked);
  f0 = fetches;
  r = await AI.requestDeepViaProxy(input, { retryDelayMs: 0 });
  assert.equal(r.fallbackReason, 'quota_exceeded'); assert.equal(r.attempts, 1); assert.equal(fetches - f0, 1, 'deep 429 not retried');

  console.log('PASS: v21 front copy hides Gemini/제미나이/외부 AI (visible 0, folded legal disclosure kept), consent title/sub exact ×2, ?v=21 8 assets, providerLabel 정밀 맞춤 풀이, 429 rate_limit vs quota_exceeded vs daily_limit split, quota reasons no-retry → sold-out wording, temporary 503 retry-once → generic wording. Zero real network.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
