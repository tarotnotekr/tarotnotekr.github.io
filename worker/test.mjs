/* 타로노트 AI 중계 Worker 자체 점검 (Node 20+, Gemini·네트워크 호출은 가짜 fetch로 대체)
   실행: node worker/test.mjs
   CORS, 입력 검증, Gemini 요청 형식(systemInstruction·responseMimeType·responseJsonSchema),
   무료/심층 응답 정규화, 429·500·타임아웃 매핑, IP 분당 제한, 하루 상한을 확인합니다. */
import worker, { handleReading } from './index.js';

let failures = 0;
const assert = (c, m) => { if (!c) { failures++; console.log('FAIL:', m); } };
const ORIGIN = 'https://tarotnotekr.github.io';

const freeResp = {
  summary: '급여와 이직 사이, 기다림의 값을 먼저 따져볼 때예요',
  insight: '급여가 제때 나오지 않는 상황에서 기다리는 시간이 불안한 게 당연해요. 정의의 저울은 받아야 할 것과 기다릴 수 있는 것을 나눠 보라고 말해요.',
  action: '최근 3개월 급여 입금 내역과 근로계약서상 지급일을 한 장에 정리해 보세요.',
  disclaimer: '이 풀이는 참고용이며, 최종 선택은 본인 몫이에요.'
};
const deepResp = {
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

function geminiOk(obj) {
  return {
    ok: true, status: 200,
    text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] })
  };
}

const env = { GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-3.5-flash-lite' };
const validFree = {
  mode: 'free', topic: '일·진로',
  question: '회사를 이직해야 할까요? 급여가 못나온다는데 기다려야하는지..',
  cards: [{ id: 'major-11', nameKo: '정의', nameEn: 'Justice', reversed: false, positionLabel: '오늘의 한 장' }]
};
const validDeep = {
  mode: 'deep', topic: '일·커리어', question: '급여가 밀린 회사에 계속 있어야 할까요?',
  cards: [
    { id: 'major-11', nameKo: '정의', nameEn: 'Justice', reversed: false, positionLabel: '지금 반복되는 패턴' },
    { id: 'major-09', nameKo: '은둔자', nameEn: 'The Hermit', reversed: true, positionLabel: '놓친 점' },
    { id: 'major-17', nameKo: '별', nameEn: 'The Star', reversed: false, positionLabel: '다음 행동' }
  ]
};
const req = (body, origin = ORIGIN, ip = '1.1.1.1', method = 'POST') => new Request('https://worker.example/reading', {
  method, headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': ip },
  body: method === 'OPTIONS' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
});

let calls = [];
let nextFetch = async () => geminiOk(freeResp);
globalThis.fetch = async (url, opts) => { calls.push({ url, opts }); return nextFetch(url, opts); };

// 1. health
{
  const res = await worker.fetch(new Request('https://worker.example/', { headers: { Origin: ORIGIN } }), env);
  assert(res.status === 200, 'health 200');
  const data = await res.json();
  assert(data.ok === true && data.service === 'tarotnote-ai-proxy' && data.model === 'gemini-3.5-flash-lite', 'health body');
  assert(res.headers.get('Access-Control-Allow-Origin') === ORIGIN, 'health ACAO');
}

// 2. OPTIONS preflight
{
  const res = await worker.fetch(req(null, ORIGIN, '1.1.1.2', 'OPTIONS'), env);
  assert(res.status === 204, 'options 204 ' + res.status);
  assert(res.headers.get('Access-Control-Allow-Origin') === ORIGIN, 'options ACAO');
  assert(res.headers.get('Access-Control-Allow-Methods').includes('POST'), 'options methods');
  const bad = await worker.fetch(req(null, 'https://evil.example', '1.1.1.3', 'OPTIONS'), env);
  assert(bad.status === 403, 'options evil origin 403 ' + bad.status);
}

// 3. invalid inputs
{
  let r = await handleReading(req({ ...validFree, mode: 'other' }, ORIGIN, '1.1.1.4'), env);
  assert(r.status === 400 && (await r.json()).error === 'invalid_request', 'invalid mode 400');
  r = await handleReading(req({ ...validFree, question: '가'.repeat(501) }, ORIGIN, '1.1.1.5'), env);
  assert(r.status === 400, 'question > 500 400');
  r = await handleReading(req({ ...validFree, question: '' }, ORIGIN, '1.1.1.6'), env);
  assert(r.status === 400, 'empty question 400');
  r = await handleReading(req({ ...validFree, cards: [] }, ORIGIN, '1.1.1.7'), env);
  assert(r.status === 400, 'empty cards 400');
  r = await handleReading(req({ ...validDeep, cards: validDeep.cards.slice(0, 2) }, ORIGIN, '1.1.1.8'), env);
  assert(r.status === 400, 'deep needs 3 cards 400');
  r = await handleReading(req('{not json', ORIGIN, '1.1.1.9'), env);
  assert(r.status === 400, 'bad json 400');
  r = await handleReading(req(validFree, 'https://evil.example', '1.1.1.10'), env);
  assert(r.status === 403, 'forbidden origin 403');
  r = await handleReading(req(validFree, ORIGIN, '1.1.1.11'), { GEMINI_MODEL: 'gemini-3.5-flash-lite' });
  assert(r.status === 503 && (await r.json()).error === 'upstream_error', 'missing key 503');
  r = await handleReading(req(validFree, null, '1.1.1.12'), env);
  assert(r.status === 200, 'no origin allowed (curl) 200');
}

// 4. free success: upstream request shape
{
  calls = [];
  nextFetch = async () => geminiOk(freeResp);
  const r = await handleReading(req(validFree, ORIGIN, '2.2.2.1'), env);
  const data = await r.json();
  assert(r.status === 200 && data.summary === freeResp.summary && data.insight === freeResp.insight && data.action === freeResp.action && data.disclaimer === freeResp.disclaimer, 'free success body');
  assert(!('deepSections' in data), 'free response has no deepSections');
  assert(r.headers.get('Access-Control-Allow-Origin') === ORIGIN, 'free ACAO');
  assert(calls.length === 1, 'one upstream call');
  const u = new URL(calls[0].url);
  assert(u.origin === 'https://generativelanguage.googleapis.com' && u.pathname === '/v1beta/models/gemini-3.5-flash-lite:generateContent', 'upstream url ' + calls[0].url);
  assert(calls[0].opts.headers['x-goog-api-key'] === 'test-key', 'upstream api key header');
  const body = JSON.parse(calls[0].opts.body);
  assert(body.systemInstruction.parts[0].text.includes('고민을 절대 뭉개지 않는다'), 'system prompt has core rule');
  assert(body.systemInstruction.parts[0].text.includes('상투적'), 'system prompt forbids cliches');
  assert(body.systemInstruction.parts[0].text.includes('임금체불'), 'system prompt has legal/finance caution');
  assert(body.contents[0].parts[0].text.includes('급여가 못나온다는데'), 'user content has question');
  assert(body.generationConfig.responseMimeType === 'application/json', 'responseMimeType');
  assert(body.generationConfig.responseJsonSchema.required.includes('summary'), 'responseJsonSchema');
  assert(body.generationConfig.thinkingConfig.thinkingLevel === 'LOW', 'thinkingLevel LOW');
  assert(String(body.generationConfig.responseJsonSchema.properties.deepSections || '') === '', 'free schema has no deepSections');
}

// 5. deep success + normalization
{
  calls = [];
  nextFetch = async () => geminiOk(deepResp);
  const r = await handleReading(req(validDeep, ORIGIN, '2.2.2.2'), env);
  const data = await r.json();
  assert(r.status === 200 && data.summary === deepResp.summary, 'deep success');
  assert(Array.isArray(data.deepSections) && data.deepSections.length === 4, 'deep 4 sections');
  assert(data.deepSections[0].title === '상황 진단' && data.deepSections[1].title === '숨은 변수와 주의점' && data.deepSections[2].title === '흐름과 선택 기준', 'deep section titles');
  assert(data.deepSections[3].items.length === 3, 'deep checklist 3');
  const body = JSON.parse(calls[0].opts.body);
  assert(body.generationConfig.responseJsonSchema.required.includes('deepSections'), 'deep schema');
  assert(body.systemInstruction.parts[0].text.includes('심층 3장 풀이'), 'deep prompt');
  assert(body.contents[0].parts[0].text.includes('"reversed": true'), 'reversed passed to model');
}

// 6. upstream 429 / 500 / bad shape
{
  // v22: 원인이 비어 있는 Google 429는 일일 한도로 단정하지 않고 limit_unknown으로 돌려준다.
  nextFetch = async () => ({ ok: false, status: 429, text: async () => '{"error":{"code":429}}' });
  let r = await handleReading(req(validFree, ORIGIN, '2.2.2.3'), env);
  let data = await r.json();
  assert(r.status === 429 && data.error === 'limit_unknown' && data.fallback === true, 'upstream unknown 429 mapped to limit_unknown');
  assert(/지연|잠시/.test(data.message) && !/오늘|내일|1\s*분/.test(data.message), 'unknown 429 message is neutral');

  // v22: Google 429 QuotaFailure가 PerMinute + RetryInfo 34s → 분당 제한(rate_limit)
  nextFetch = async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota. Please retry in 34.2s.', details: [ { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests' }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '34s' } ] } }) });
  r = await handleReading(req(validFree, ORIGIN, '2.2.2.8'), env);
  data = await r.json();
  assert(r.status === 429 && data.error === 'rate_limit' && data.fallback === true && data.retry_after === 34, 'minute 429 mapped to rate_limit');
  assert(/1\s*분/.test(data.message), 'minute 429 message says 1 minute');

  // v22: Google 429 QuotaFailure가 PerDay → 일일 한도(quota_exceeded)
  nextFetch = async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota.', details: [ { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests' }] } ] } }) });
  r = await handleReading(req(validFree, ORIGIN, '2.2.2.9'), env);
  data = await r.json();
  assert(r.status === 429 && data.error === 'quota_exceeded' && data.fallback === true, 'daily 429 mapped to quota_exceeded');
  assert(/오늘/.test(data.message) && /내일/.test(data.message), 'daily 429 message says today/tomorrow');

  nextFetch = async () => ({ ok: false, status: 500, text: async () => 'err' });
  r = await handleReading(req(validFree, ORIGIN, '2.2.2.4'), env);
  data = await r.json();
  assert(r.status === 502 && data.error === 'upstream_error' && data.fallback === true, 'upstream 500 mapped');

  nextFetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json at all' }] } }] }) });
  r = await handleReading(req(validFree, ORIGIN, '2.2.2.5'), env);
  data = await r.json();
  assert(r.status === 502 && data.error === 'upstream_error' && data.fallback === true, 'bad shape mapped');

  nextFetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'short', insight: 'x', action: 'y' }) }] } }] }) });
  r = await handleReading(req(validDeep, ORIGIN, '2.2.2.6'), env);
  data = await r.json();
  assert(r.status === 502 && data.error === 'upstream_error', 'deep bad shape mapped');

  // fetch throws (timeout/network)
  nextFetch = async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; };
  r = await handleReading(req(validFree, ORIGIN, '2.2.2.7'), env);
  data = await r.json();
  assert(r.status === 504 && data.error === 'upstream_error' && data.fallback === true, 'timeout mapped 504');
}

// 7. per-IP rate limit (default 6)
{
  nextFetch = async () => geminiOk(freeResp);
  let last;
  for (let i = 0; i < 7; i++) last = await handleReading(req(validFree, ORIGIN, '3.3.3.3'), env);
  const data = await last.json();
  assert(last.status === 429 && data.error === 'quota_exceeded' && data.fallback === true, 'ip rate limit 7th blocked');
}

// 8. daily cap (fresh module instance so the module-level daily counter starts at 0)
{
  const fresh = await import('./index.js?daily=1');
  nextFetch = async () => geminiOk(freeResp);
  const r1 = await fresh.handleReading(req(validFree, ORIGIN, '4.4.4.1'), { ...env, DAILY_LIMIT: '1' });
  assert(r1.status === 200, 'daily cap first ok');
  const r2 = await fresh.handleReading(req(validFree, ORIGIN, '4.4.4.2'), { ...env, DAILY_LIMIT: '1' });
  const d2 = await r2.json();
  assert(r2.status === 429 && d2.error === 'quota_exceeded' && d2.fallback === true, 'daily cap second blocked');
  const r3 = await fresh.handleReading(req(validFree, ORIGIN, '4.4.4.3'), { ...env, DAILY_LIMIT: '0' });
  assert(r3.status === 200, 'daily cap 0 disables');
}

// 9. localhost origin allowed
{
  nextFetch = async () => geminiOk(freeResp);
  const r = await handleReading(req(validFree, 'http://localhost:5500', '5.5.5.1'), env);
  assert(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === 'http://localhost:5500', 'localhost origin allowed');
  const r2 = await handleReading(req(validFree, 'http://localhost.evil.com', '5.5.5.2'), env);
  assert(r2.status === 403, 'localhost lookalike rejected');
}

console.log(failures ? 'FAILURES: ' + failures : 'OK: worker tests passed');
process.exit(failures ? 1 : 0);
