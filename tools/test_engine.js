#!/usr/bin/env node
/* 타로노트 로컬 엔진·AI 폴백 자체 점검 (Node 18+)
   실행: node tools/test_engine.js
   브라우저 전역(window, localStorage, fetch)을 흉내 내어 engine.js / ai.js를 실제로 실행합니다. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function load(rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  vm.runInThisContext(code, { filename: rel });
}

const store = {};
global.window = global;
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

load('config.js');
load('data/samples.js');
load('data/cards.js');
load('engine.js');
load('ai.js');

const E = global.TarotEngine;
const AI = global.TarotAI;
const CARDS = global.TAROT_CARDS;

let failures = 0;
const fail = (msg) => { failures++; if (failures <= 40) console.log('FAIL:', msg); };
const assert = (cond, msg) => { if (!cond) fail(msg); };

/* 1. 데이터 기본 점검 */
assert(CARDS.length === 22, 'card count 22');
const ids = new Set(CARDS.map((c) => c.id));
assert(ids.size === 22, 'unique ids');

/* 2. 무료 1장: 22장 모두 키워드 유무와 무관하게 동작 */
for (const c of CARDS) {
  const r1 = E.localFree(c, '', '오늘');
  assert(r1.view.length > 20 && r1.act.length > 5, 'free empty q ' + c.id);
  const r2 = E.localFree(c, '요즘 야근이 많아서 회사 가기 싫어요', '일·진로');
  assert(r2.view.includes('야근'), 'free keyword echo ' + c.id);
  assert(!E.contentIssues({ view: r2.view, act: r2.act }).length, 'free forbidden ' + c.id);
}

/* 3. 심층 3장: 22×21×20 조합 전부 검증 */
let n = 0;
let maxLen = { pattern: 0, connection_story: 0, watch_out: 0 };
const questions = ['', '요즘 마음이 복잡해요', '이직할까요? 다음 달부터 아이를 6시에 데리러 가야 해요. 요즘 주 4일 야근해요.'];
for (const a of CARDS) for (const b of CARDS) for (const d of CARDS) {
  if (a.id === b.id || b.id === d.id || a.id === d.id) continue;
  n++;
  const q = questions[n % questions.length];
  const input = E.buildInput(q, '마음·건강', [a, b, d]);
  const out = E.localDeep(input);
  const issues = E.checkReadingQuality(out.reading, input);
  if (issues.length) fail(`deep ${a.id}/${b.id}/${d.id}: ${issues.join(' | ')}`);
  maxLen.pattern = Math.max(maxLen.pattern, out.reading.pattern.length);
  maxLen.connection_story = Math.max(maxLen.connection_story, out.reading.connection_story.length);
  maxLen.watch_out = Math.max(maxLen.watch_out, out.reading.watch_out.length);
  if (n % 97 === 0) {
    const fu = E.localFollowup(input, out.reading, '회사 동료에게 어떻게 말하면 좋을까요?');
    const issues2 = E.checkFollowupQuality(fu.followup);
    if (issues2.length) fail(`followup ${a.id}/${b.id}/${d.id}: ${issues2.join(' | ')}`);
  }
}
assert(n === 9240, 'combo count ' + n);
console.log('deep combos checked:', n, 'max lengths:', maxLen);

/* 4. 샘플 조합 A/B/C */
const sampleQ = '이직할까요? 지금 회사 일은 좋은데, 다음 달부터 아이를 오후 6시까지 데리러 가야 해요. 요즘 주 4일 야근해요.';
const combos = [['A', ['major-11', 'major-09', 'major-17']], ['B', ['major-15', 'major-16', 'major-14']], ['C', ['major-00', 'major-12', 'major-07']]];
for (const [key, cardIds] of combos) {
  const picked = cardIds.map(E.getCard);
  const input = E.buildInput(sampleQ, '일·커리어', picked);
  const out = E.localDeep(input);
  assert(out.source === 'sample' && out.sampleKey === key, 'sample match ' + key + ' got ' + out.source + '/' + out.sampleKey);
  assert(E.checkReadingQuality(out.reading, input).length === 0, 'sample schema ' + key);
  // 다른 질문에서는 샘플이 아니라 일반 엔진으로
  const input2 = E.buildInput('오늘 기분이 조금 가라앉아요', '마음·건강', picked);
  const out2 = E.localDeep(input2);
  assert(out2.source === 'local', 'non-sample context should use local engine ' + key);
  // 꼬리질문: 스펙 예시 질문과 일치하면 샘플 답변
  const firstQ = Object.keys(global.TAROT_SAMPLES.combos.find((c) => c.key === key).followups)[0];
  const fuSample = E.localFollowup(input, out.reading, firstQ);
  assert(fuSample.source === 'sample', 'sample followup ' + key);
  assert(E.checkFollowupQuality(fuSample.followup).length === 0, 'sample followup schema ' + key);
  const fuOther = E.localFollowup(input, out.reading, '이걸 다음 주에 어떻게 해볼까요?');
  assert(fuOther.source === 'local' && E.checkFollowupQuality(fuOther.followup).length === 0, 'local followup on sample combo ' + key);
  // suggested_followups 개수/다른 각도
  assert(new Set(out.reading.suggested_followups).size === 3, 'followups distinct ' + key);
}

/* 5. AI 연결: 설정 없음 → 로컬 */
assert(AI.resolve().mode === 'local', 'default mode local');

/* 6. AI 연결: OpenAI 성공 시나리오 (fetch 스텁) */
const sampleOut = global.TAROT_SAMPLES.combos[0].reading;
let calls = [];
global.fetch = async (url, opts) => {
  calls.push({ url, opts });
  return {
    ok: true, status: 200,
    text: async () => JSON.stringify({
      choices: [{ message: { content: JSON.stringify(sampleOut) } }]
    })
  };
};
AI.saveSettings({ provider: 'openai', key: 'sk-test', model: '', endpoint: '' });
assert(AI.resolve().mode === 'ai' && AI.resolve().provider === 'openai' && AI.resolve().model === 'gpt-4o-mini', 'openai resolve');

(async () => {
  const picked = ['major-11', 'major-09', 'major-17'].map(E.getCard);
  const input = E.buildInput(sampleQ, '일·커리어', picked);
  const r = await AI.requestDeep(input);
  assert(r.source === 'ai' && r.provider === 'openai', 'ai deep result source ' + r.source);
  assert(calls.length === 1 && calls[0].url.includes('api.openai.com/v1/chat/completions'), 'openai url');
  const body = JSON.parse(calls[0].opts.body);
  assert(body.response_format.type === 'json_schema' && body.response_format.json_schema.strict === true, 'openai json schema');
  assert(body.messages[0].role === 'system' && body.messages[0].content.includes('타로노트의 3장 심층 풀이'), 'system prompt');
  assert(body.messages[1].content.includes('"question"'), 'user input json');

  // 7. AI 응답이 깨졌을 때 → 재시도 후 로컬 폴백
  calls = [];
  global.fetch = async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'not json' } }] }) }; };
  const r2 = await AI.requestDeep(input);
  assert(r2.fallback === true && r2.source === 'sample' && r2.sampleKey === 'A', 'fallback to local');
  assert(calls.length === 2, 'one retry then fallback, calls=' + calls.length);

  // 8. Anthropic 꼬리질문 성공 시나리오 (prefill '{' 합치기)
  calls = [];
  const followJson = global.TAROT_SAMPLES.combos[0].followups[Object.keys(global.TAROT_SAMPLES.combos[0].followups)[0]];
  const anthropicText = JSON.stringify(followJson).slice(1); // '{' 프리필 이후 본문
  global.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, status: 200, text: async () => JSON.stringify({ content: [{ type: 'text', text: anthropicText }] }) };
  };
  AI.saveSettings({ provider: 'anthropic', key: 'sk-ant-test', model: '', endpoint: '' });
  const fr = await AI.requestFollowup(input, sampleOut, '회사에 6시 퇴근 얘기를 꺼내도 될까요?');
  assert(fr.source === 'ai' && fr.provider === 'anthropic', 'anthropic followup source ' + fr.source);
  assert(calls[0].url.includes('api.anthropic.com/v1/messages'), 'anthropic url');
  const abody = JSON.parse(calls[0].opts.body);
  assert(abody.messages[1].role === 'assistant' && abody.messages[1].content === '{', 'anthropic prefill');
  assert(calls[0].opts.headers['anthropic-dangerous-direct-browser-access'] === 'true', 'anthropic browser header');
  assert(fr.followup.closing_question.includes('대답'), 'anthropic parsed followup');

  // 9. 프록시(config API_ENDPOINT) 우선 + 응답 {reading}
  global.TAROTNOTE_CONFIG.API_ENDPOINT = 'https://example.com/api/tarotnote';
  calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, status: 200, text: async () => JSON.stringify({ reading: sampleOut }) };
  };
  assert(AI.resolve().provider === 'proxy' && AI.resolve().fromConfig === true, 'config endpoint priority');
  const pr = await AI.requestDeep(input);
  assert(pr.source === 'ai' && calls[0].url === 'https://example.com/api/tarotnote', 'proxy call');
  assert(JSON.parse(calls[0].opts.body).question === sampleQ, 'proxy body is input json');

  console.log(failures ? `FAILURES: ${failures}` : 'OK: all JS engine tests passed');
  process.exit(failures ? 1 : 0);
})();
