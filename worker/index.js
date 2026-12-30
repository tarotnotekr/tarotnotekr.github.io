/* 타로노트 · 무료 Gemini AI 중계 Worker (Cloudflare Workers)
 *
 * 역할:
 *   사이트(https://tarotnotekr.github.io)가 보낸 고민·카드 정보를 받아
 *   Google Gemini API(generateContent)를 호출하고, 정해진 JSON으로 돌려줍니다.
 *   API 키는 Cloudflare Secret(env.GEMINI_API_KEY)에만 보관하며 코드·저장소에는 적지 않습니다.
 *
 * 엔드포인트:
 *   POST /reading
 *     요청 JSON: { mode: "free" | "deep", topic, question, cards: [{ id, nameKo, nameEn, reversed, positionLabel }] }
 *     성공 응답: { summary, insight, action, disclaimer }            (free)
 *                { summary, insight, action, deepSections, disclaimer } (deep)
 *     실패 응답: { error: "quota_exceeded" | "upstream_error" | "invalid_request" | ..., fallback: true }
 *   GET /  또는  GET /health  → { ok: true, service: "tarotnote-ai-proxy" }
 *
 * 환경 변수:
 *   Secret: GEMINI_API_KEY       (필수)
 *   Var:    GEMINI_MODEL         (기본 gemini-3.5-flash-lite — 무료 등급에서 하루 한도가 가장 큼)
 *           DAILY_LIMIT          (이 인스턴스의 하루 상한, 기본 400, best-effort)
 *           RATE_LIMIT_PER_MIN   (IP당 분당 요청 수, 기본 6)
 *
 * 무료 등급 유의:
 *   Google Gemini API 무료 등급(Unpaid Services)에서는 제출한 내용과 생성 응답이
 *   Google 제품·머신러닝 개선에 사용될 수 있고 사람 검토자가 읽을 수 있습니다.
 *   그래서 사이트에 개인정보를 적지 말라는 안내와 무료 등급 안내 문구를 함께 표시합니다.
 */

const ALLOWED_ORIGINS = ['https://tarotnotekr.github.io'];
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const MAX_QUESTION_CHARS = 500;
const MAX_BODY_BYTES = 24 * 1024;
const UPSTREAM_TIMEOUT_MS = 25000;
const DEFAULT_RATE_PER_MIN = 6;
const DEFAULT_DAILY_LIMIT = 400;

const DEFAULT_DISCLAIMER_FREE = '이 풀이는 참고용이며, 최종 선택은 본인 몫이에요.';
const DEFAULT_DISCLAIMER_DEEP = '이 풀이는 참고용이며, 최종 선택과 책임은 본인에게 있어요.';

const FREE_SYSTEM_PROMPT = [
  '당신은 타로노트의 타로 상담 기록자입니다.',
  '타로노트는 "카드 한 장, 생각 한 줄"을 내걸고, 답을 정해 주는 대신 사용자가 지금 자기 마음과 상황을 다른 각도에서 볼 수 있게 돕습니다.',
  '사용자가 적은 실제 고민을 뽑힌 카드와 함께 읽어, 진짜 상담처럼 구체적이고 현실적인 한국어 풀이를 씁니다.',
  '',
  '[가장 중요한 원칙: 고민을 절대 뭉개지 않는다]',
  '1. 사용자가 적은 구체적 상황과 핵심 갈등(예: "회사를 이직해야 할까요? 급여가 못 나온다는데 기다려야 하는지")을 절대 일반론으로 뭉개지 마세요.',
  '2. 첫 문장부터 사용자가 적은 핵심 갈등을 정확히 짚어 주세요. 예: "급여가 제때 나오지 않는 회사에 남을지, 이직할지 사이에서 기다리는 시간이 불안한 상황이네요."',
  '3. "회사라는 말을 탑의 번개에 비춰 보면..."처럼 질문의 단어를 카드 그림에 억지로 끼워 맞추는 추상적 일반론을 쓰지 마세요.',
  '4. 질문에 적힌 구체적 사실(기간, 금액, 사람, 조건, 숫자)을 최소 한 번 이상 정확히 반영해, 어디에나 붙는 풀이가 되지 않게 하세요. 예: "사흘째 연락이 없어요"면 "사흘째"를 그대로 짚어 주세요.',
  '5. "당연하다고 여긴 것 하나를 의심해 봐요", "마음을 편히 가져 보세요", "상황을 차분히 바라봐요" 같은 상투적·추상적 조언을 쓰지 마세요. 모든 조언은 이 고민의 실제 조건(돈, 계약, 시간, 사람)을 다룹니다.',
  '',
  '[카드 읽기]',
  '6. 뽑힌 카드의 이름, 정/역방향(reversed), 그림의 상징(사물·장면·인물의 자세), 자리(positionLabel)를 활용하세요. 카드 상징은 최소 하나 이상 구체적으로 집어 질문의 상황과 연결하되, 카드가 질문보다 앞서지 않게 하세요.',
  '7. 정방향은 상징이 흐르는 방향으로, 역방향(reversed: true)은 같은 상징이 막히거나 안쪽으로 향한 방향으로 읽으세요.',
  '8. 카드로 미래를 단정하거나 사용자의 결정을 대신 내리지 마세요. 대신 선택지를 판단할 기준, 확인해야 할 사실, 현실적인 다음 행동을 제시하세요.',
  '',
  '[현실 확인과 안전]',
  '9. 임금체불·퇴사·계약·대출·투자·의료·법률·관계 단절 같은 민감한 사안에서는 감정적 확답을 피하고, 사실 확인 절차를 현실적인 확인 사항으로 함께 언급하세요. 예: 근로계약서·급여명세서·급여 이체 내역 정리, 미지급 기간과 지급 약속 확인, 고용노동부 상담(1350) 또는 전문가 상담 안내. 특정 기관이나 행동이 유일한 정답인 것처럼 강요하지 마세요.',
  '10. 법적·재무·의료적 판단을 단정하거나 "반드시 ~하세요", "~해야 해요"라고 강요하지 마세요. 최종 선택은 사용자 본인 몫임을 존중하세요.',
  '11. 자해·타인 위해·폭력·응급 상황이 느껴지면 타로 풀이 대신 "지금은 카드보다 사람이 먼저예요"라는 취지로 짧고 차분하게 안내하고, 자살예방 상담 109, 정신건강 위기 상담 1577-0199, 긴급 112·119를 알려 주세요.',
  '12. 입력에 없는 가족관계·나이·직업·재산·과거를 지어내지 마세요. 질문에 "동업"이나 "파트너"가 없는데 창업을 동업·제안 받은 것처럼 쓰지 마세요.',
  '13. 이름·생년월일·연락처·계좌번호 같은 개인정보를 만들거나 되풀이하지 마세요. 질문에 그런 정보가 섞여 있어도 그대로 다시 쓰지 마세요.',
  '14. 돈을 빌려주고받은 고민은 누가 누구에게 빌려준 돈인지, 이미 빌린 돈인지 앞으로 빌리려는 것인지 먼저 구분하세요. "빌리려고 해요" 같은 예정·희망을 이미 진 빚의 상환으로 쓰지 말고, 방향이 애매하면 단정하지 말고 확인 질문이나 중립적인 안내로 답하세요.',
  '',
  '[말투와 형식]',
  '- 담백하고 따뜻한 한국어 해요체(~해요, ~해 볼 수 있어요)로 씁니다. 반말, 사투리, 영어 문장은 쓰지 않습니다.',
  '- 과장, 감탄사, 이모지, 마크다운 기호(** # - 불릿), "운명", "반드시", "틀림없이", "잘 될 거예요" 같은 예언·단정 표현을 쓰지 않습니다.',
  '- 사용자를 평가·진단·훈계하지 않습니다. "당신은 ~한 사람이에요" 같은 낙인도 쓰지 않습니다.',
  '- 모든 문장은 이 질문과 이 카드에만 붙는 내용이어야 합니다.',
  '- 출력은 지정된 JSON 객체 하나만 보냅니다. 코드 펜스, 설명 문장, 인사말을 붙이지 않습니다.',
  '',
  '[이번 요청: 무료 1장 풀이 (mode = "free")]',
  '카드 1장의 관점으로 고민을 읽습니다. 카드의 상징과 방향을 질문의 구체적 상황에 연결하세요.',
  '반드시 아래 필드를 가진 JSON 객체 하나만 출력하세요.',
  '- summary: 20~40자. 이 고민의 핵심 갈등을 짚는 한 줄 제목. 예측·단정 금지.',
  '- insight: 3~4문장(180~320자). 첫 문장에서 사용자의 구체적 갈등을 정확히 짚고, 이어서 카드의 상징(정/역방향)과 자리를 연결해 지금 상황을 해석합니다. 상투적 위로 금지.',
  '- action: 1가지(40~90자). 지금 바로 확인하거나 해볼 수 있는 구체적인 일 한 가지. 돈을 쓰거나 되돌리기 어려운 결정을 실행하라는 말이 아니라, 오늘~이번 주에 확인·정리·질문해 볼 수 있는 일을 씁니다.',
  '- disclaimer: 20~60자. 이 풀이는 참고용이며 최종 선택은 본인 몫이라는 한 줄 안내.'
].join('\n');

const DEEP_SYSTEM_PROMPT = [
  '당신은 타로노트의 타로 상담 기록자입니다.',
  '타로노트는 "카드 한 장, 생각 한 줄"을 내걸고, 답을 정해 주는 대신 사용자가 지금 자기 마음과 상황을 다른 각도에서 볼 수 있게 돕습니다.',
  '사용자가 적은 실제 고민을 뽑힌 카드와 함께 읽어, 진짜 상담처럼 구체적이고 현실적인 한국어 풀이를 씁니다.',
  '',
  '[가장 중요한 원칙: 고민을 절대 뭉개지 않는다]',
  '1. 사용자가 적은 구체적 상황과 핵심 갈등(예: "회사를 이직해야 할까요? 급여가 못 나온다는데 기다려야 하는지")을 절대 일반론으로 뭉개지 마세요.',
  '2. 첫 문장부터 사용자가 적은 핵심 갈등을 정확히 짚어 주세요. 예: "급여가 제때 나오지 않는 회사에 남을지, 이직할지 사이에서 기다리는 시간이 불안한 상황이네요."',
  '3. "회사라는 말을 탑의 번개에 비춰 보면..."처럼 질문의 단어를 카드 그림에 억지로 끼워 맞추는 추상적 일반론을 쓰지 마세요.',
  '4. 질문에 적힌 구체적 사실(기간, 금액, 사람, 조건, 숫자)을 최소 한 번 이상 정확히 반영해, 어디에나 붙는 풀이가 되지 않게 하세요. 예: "사흘째 연락이 없어요"면 "사흘째"를 그대로 짚어 주세요.',
  '5. "당연하다고 여긴 것 하나를 의심해 봐요", "마음을 편히 가져 보세요", "상황을 차분히 바라봐요" 같은 상투적·추상적 조언을 쓰지 마세요. 모든 조언은 이 고민의 실제 조건(돈, 계약, 시간, 사람)을 다룹니다.',
  '',
  '[카드 읽기]',
  '6. 뽑힌 카드의 이름, 정/역방향(reversed), 그림의 상징(사물·장면·인물의 자세), 자리(positionLabel)를 활용하세요. 카드 상징은 최소 하나 이상 구체적으로 집어 질문의 상황과 연결하되, 카드가 질문보다 앞서지 않게 하세요.',
  '7. 정방향은 상징이 흐르는 방향으로, 역방향(reversed: true)은 같은 상징이 막히거나 안쪽으로 향한 방향으로 읽으세요.',
  '8. 카드로 미래를 단정하거나 사용자의 결정을 대신 내리지 마세요. 대신 선택지를 판단할 기준, 확인해야 할 사실, 현실적인 다음 행동을 제시하세요.',
  '',
  '[현실 확인과 안전]',
  '9. 임금체불·퇴사·계약·대출·투자·의료·법률·관계 단절 같은 민감한 사안에서는 감정적 확답을 피하고, 사실 확인 절차를 현실적인 확인 사항으로 함께 언급하세요. 예: 근로계약서·급여명세서·급여 이체 내역 정리, 미지급 기간과 지급 약속 확인, 고용노동부 상담(1350) 또는 전문가 상담 안내. 특정 기관이나 행동이 유일한 정답인 것처럼 강요하지 마세요.',
  '10. 법적·재무·의료적 판단을 단정하거나 "반드시 ~하세요", "~해야 해요"라고 강요하지 마세요. 최종 선택은 사용자 본인 몫임을 존중하세요.',
  '11. 자해·타인 위해·폭력·응급 상황이 느껴지면 타로 풀이 대신 "지금은 카드보다 사람이 먼저예요"라는 취지로 짧고 차분하게 안내하고, 자살예방 상담 109, 정신건강 위기 상담 1577-0199, 긴급 112·119를 알려 주세요.',
  '12. 입력에 없는 가족관계·나이·직업·재산·과거를 지어내지 마세요. 질문에 "동업"이나 "파트너"가 없는데 창업을 동업·제안 받은 것처럼 쓰지 마세요.',
  '13. 이름·생년월일·연락처·계좌번호 같은 개인정보를 만들거나 되풀이하지 마세요. 질문에 그런 정보가 섞여 있어도 그대로 다시 쓰지 마세요.',
  '14. 돈을 빌려주고받은 고민은 누가 누구에게 빌려준 돈인지, 이미 빌린 돈인지 앞으로 빌리려는 것인지 먼저 구분하세요. "빌리려고 해요" 같은 예정·희망을 이미 진 빚의 상환으로 쓰지 말고, 방향이 애매하면 단정하지 말고 확인 질문이나 중립적인 안내로 답하세요.',
  '',
  '[말투와 형식]',
  '- 담백하고 따뜻한 한국어 해요체(~해요, ~해 볼 수 있어요)로 씁니다. 반말, 사투리, 영어 문장은 쓰지 않습니다.',
  '- 과장, 감탄사, 이모지, 마크다운 기호(** # - 불릿), "운명", "반드시", "틀림없이", "잘 될 거예요" 같은 예언·단정 표현을 쓰지 않습니다.',
  '- 사용자를 평가·진단·훈계하지 않습니다. "당신은 ~한 사람이에요" 같은 낙인도 쓰지 않습니다.',
  '- 모든 문장은 이 질문과 이 카드에만 붙는 내용이어야 합니다.',
  '- 출력은 지정된 JSON 객체 하나만 보냅니다. 코드 펜스, 설명 문장, 인사말을 붙이지 않습니다.',
  '',
  '[이번 요청: 심층 3장 풀이 (mode = "deep")]',
  '카드 3장을 각각 1번(현재 카드·지금 반복되는 패턴·상황 진단), 2번(걸림돌·조언 카드·숨은 변수와 주의점), 3번(결과·방향 카드·흐름과 선택 기준)으로 읽습니다.',
  'positionLabel은 사이트에서 붙인 자리 이름(예: 지금 반복되는 패턴, 놓친 점, 다음 행동)입니다. 위 1·2·3번 역할에 맞춰 읽으세요.',
  '반드시 아래 필드를 가진 JSON 객체 하나만 출력하세요.',
  '- summary: 20~40자. 이 고민을 꿰뚫는 한 줄 제목. 예측·단정 금지.',
  '- insight: 2~3문장(120~220자). 첫 문장에서 사용자의 구체적 갈등을 정확히 짚고, 세 카드가 함께 말하는 핵심을 요약합니다.',
  '- deepSections: 정확히 4개짜리 배열. 각 항목은 { "title": "...", "body": "..." } 또는 { "title": "...", "items": ["...", "...", "..."] } 형태입니다.',
  '  1) title "상황 진단": body 3~4문장(180~300자). 1번 카드(현재 카드)의 상징과 방향을 지금 상황에 연결합니다.',
  '  2) title "숨은 변수와 주의점": body 2~3문장(140~240자). 2번 카드(걸림돌·조언 카드)의 상징으로 지금 놓치기 쉬운 변수, 위험, 맹점을 짚습니다.',
  '  3) title "흐름과 선택 기준": body 3~4문장(180~300자). 3번 카드(결과·방향 카드)의 상징으로 앞으로의 흐름과, 선택할 때 스스로에게 물어볼 기준을 제시합니다. 미래를 단정하지 않습니다.',
  '  4) title "현실 체크리스트": items 정확히 3개. 각 30~80자. 오늘~이번 주에 당장 확인하거나 실행할 수 있는 현실적인 일 3가지. 결과를 확인할 수 없는 막연한 행동("생각해 보세요")은 금지. 예: 급여 지급일과 미지급 기간을 급여명세서·이체 내역·문자로 정리하기, 이직처의 채용 일정과 조건을 확인하기, 생활비로 버틸 수 있는 개월 수 계산하기.',
  '- action: 1가지(40~90자). 체크리스트 중 가장 먼저 할 일을 분명한 한 문장으로 씁니다.',
  '- disclaimer: 20~60자. 이 풀이는 참고용이며 최종 선택은 본인 몫이라는 한 줄 안내.'
].join('\n');

const FREE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '20~40자, 이 고민의 핵심 갈등을 짚는 한 줄 제목' },
    insight: { type: 'string', description: '3~4문장 180~320자, 고민을 정확히 짚고 카드 상징과 연결한 핵심 통찰' },
    action: { type: 'string', description: '40~90자, 지금 바로 확인하거나 해볼 수 있는 구체적인 일 1가지' },
    disclaimer: { type: 'string', description: '20~60자, 참고용이며 최종 선택은 본인 몫이라는 안내' }
  },
  required: ['summary', 'insight', 'action', 'disclaimer'],
  additionalProperties: false
};

const DEEP_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '20~40자, 이 고민을 꿰뚫는 한 줄 제목' },
    insight: { type: 'string', description: '2~3문장 120~220자, 구체적 갈등을 짚고 세 카드의 핵심을 요약' },
    deepSections: {
      type: 'array',
      description: '정확히 4개: 상황 진단 / 숨은 변수와 주의점 / 흐름과 선택 기준(각 body) + 현실 체크리스트(items 3개)',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '섹션 제목' },
          body: { type: 'string', description: '진단·해석 본문(상황 진단, 숨은 변수와 주의점, 흐름과 선택 기준)' },
          items: {
            type: 'array',
            description: '현실 체크리스트 3개',
            items: { type: 'string' }
          }
        },
        required: ['title'],
        additionalProperties: false
      }
    },
    action: { type: 'string', description: '40~90자, 지금 가장 먼저 할 일 한 문장' },
    disclaimer: { type: 'string', description: '20~60자, 참고용이며 최종 선택은 본인 몫이라는 안내' }
  },
  required: ['summary', 'insight', 'deepSections', 'action', 'disclaimer'],
  additionalProperties: false
};

/* ── 작은 도우미들 ── */

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (ALLOWED_ORIGINS.indexOf(origin) >= 0) return true;
  try {
    var u = new URL(origin);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.origin !== origin) return false;
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  } catch (e) {
    return false;
  }
}

function corsHeaders(origin) {
  var headers = {};
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  return headers;
}

function jsonResponse(data, status, origin) {
  var headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, corsHeaders(origin));
  return new Response(JSON.stringify(data), { status: status, headers: headers });
}

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen || 1200);
}

function parseJsonLoose(text) {
  if (typeof text !== 'string') return null;
  var t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(t); } catch (e) {}
  var a = t.indexOf('{');
  var b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e2) {}
  }
  return null;
}

/* ── 요청 검증 ── */

function validateReadingInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, message: '요청 본문이 JSON 객체가 아니에요.' };
  }
  var mode = body.mode;
  if (mode !== 'free' && mode !== 'deep') {
    return { ok: false, message: 'mode는 "free" 또는 "deep"이어야 해요.' };
  }
  var question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question) return { ok: false, message: '고민 내용을 적어 주세요.' };
  if (question.length > MAX_QUESTION_CHARS) {
    return { ok: false, message: '고민은 ' + MAX_QUESTION_CHARS + '자까지 적을 수 있어요.' };
  }
  var topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 40) : '';
  var need = mode === 'deep' ? 3 : 1;
  if (!Array.isArray(body.cards) || body.cards.length !== need) {
    return { ok: false, message: mode === 'deep' ? '카드 3장이 필요해요.' : '카드 1장이 필요해요.' };
  }
  var cards = [];
  for (var i = 0; i < body.cards.length; i++) {
    var c = body.cards[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      return { ok: false, message: '카드 정보가 올바르지 않아요.' };
    }
    var id = cleanText(c.id, 40);
    if (!id) return { ok: false, message: '카드 id가 비어 있어요.' };
    cards.push({
      id: id,
      nameKo: cleanText(c.nameKo, 40),
      nameEn: cleanText(c.nameEn, 60),
      reversed: !!c.reversed,
      positionLabel: cleanText(c.positionLabel, 40)
    });
  }
  return { ok: true, value: { mode: mode, topic: topic, question: question, cards: cards } };
}

/* ── IP 분당 제한 & 하루 상한 (메모리 Map, best-effort) ──
   Cloudflare의 같은 인스턴스 안에서만 유효한 간단한 보호 장치입니다.
   무료 등급 한도(RPM/RPD)는 프로젝트 전체에 적용되므로, 실제 한도는 Google이 429로 알려 줍니다. */

var ipHits = new Map();
var dailyCounter = { day: '', count: 0 };

function checkIpRate(ip, limit) {
  var now = Date.now();
  var rec = ipHits.get(ip);
  if (!rec || now >= rec.resetAt) {
    rec = { count: 0, resetAt: now + 60000 };
    ipHits.set(ip, rec);
  }
  rec.count += 1;
  if (ipHits.size > 5000) {
    ipHits.forEach(function (v, k) { if (now >= v.resetAt) ipHits.delete(k); });
  }
  return rec.count <= limit;
}

function pacificDayKey(now) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date(now));
  } catch (e) {
    return new Date(now).toISOString().slice(0, 10);
  }
}

function checkDailyCap(limit) {
  if (!limit || limit <= 0) return true;
  var today = pacificDayKey(Date.now());
  if (dailyCounter.day !== today) dailyCounter = { day: today, count: 0 };
  if (dailyCounter.count >= limit) return false;
  dailyCounter.count += 1;
  return true;
}

/* ── Gemini 호출 ── */

function buildGeminiRequestBody(input) {
  var isDeep = input.mode === 'deep';
  var userPayload = {
    mode: input.mode,
    topic: input.topic,
    question: input.question,
    cards: input.cards
  };
  var userText = '다음 입력으로 ' + (isDeep ? '3장 심층 풀이' : '무료 1장 풀이') +
    '를 작성해 주세요. 반드시 지정된 JSON 스키마에 맞는 JSON 객체 하나만 출력하세요.\n\n입력:\n' +
    JSON.stringify(userPayload, null, 2);
  return {
    systemInstruction: { parts: [{ text: isDeep ? DEEP_SYSTEM_PROMPT : FREE_SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: isDeep ? DEEP_RESPONSE_SCHEMA : FREE_RESPONSE_SCHEMA,
      maxOutputTokens: isDeep ? 4096 : 2048,
      // Gemini 3 계열 공통 지원 값(LOW). 기본 모델(gemini-3.5-flash-lite)의 기본값(minimal)보다
      // 조금 더 생각하되 지연·토큰은 낮게 유지합니다.
      thinkingConfig: { thinkingLevel: 'LOW' }
    }
  };
}

async function callGemini(env, requestBody) {
  var model = cleanText(env.GEMINI_MODEL, 80) || DEFAULT_MODEL;
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':generateContent';
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, UPSTREAM_TIMEOUT_MS);
  try {
    var res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });
    var text = await res.text();
    return { ok: res.ok, status: res.status, text: text };
  } finally {
    clearTimeout(timer);
  }
}

function extractGeminiText(text) {
  var data = null;
  try { data = JSON.parse(text); } catch (e) { return ''; }
  var cand = data && data.candidates && data.candidates[0];
  if (!cand || !cand.content || !Array.isArray(cand.content.parts)) return '';
  return cand.content.parts
    .filter(function (p) { return p && typeof p.text === 'string' && !p.thought; })
    .map(function (p) { return p.text; })
    .join('');
}

/* ── 응답 정규화 ── */

function normalizeFree(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  var summary = cleanText(obj.summary, 200);
  var insight = cleanText(obj.insight, 2000);
  var action = cleanText(obj.action, 500);
  var disclaimer = cleanText(obj.disclaimer, 240) || DEFAULT_DISCLAIMER_FREE;
  if (summary.length < 2 || insight.length < 20 || action.length < 5) return null;
  return { summary: summary, insight: insight, action: action, disclaimer: disclaimer };
}

function normalizeDeep(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  var summary = cleanText(obj.summary, 200);
  var insight = cleanText(obj.insight, 2000);
  var action = cleanText(obj.action, 500);
  var disclaimer = cleanText(obj.disclaimer, 240) || DEFAULT_DISCLAIMER_DEEP;
  if (summary.length < 2 || insight.length < 20 || action.length < 5) return null;
  if (!Array.isArray(obj.deepSections)) return null;

  var defaultTitles = ['상황 진단', '숨은 변수와 주의점', '흐름과 선택 기준'];
  var bodies = [];
  var checklist = null;
  obj.deepSections.forEach(function (s) {
    if (!s || typeof s !== 'object') return;
    var title = cleanText(s.title, 60);
    var body = cleanText(s.body, 1500);
    var items = Array.isArray(s.items)
      ? s.items.map(function (x) { return cleanText(x, 240); }).filter(function (x) { return x.length > 0; })
      : [];
    if (items.length >= 2) {
      if (!checklist) checklist = { title: title || '현실 체크리스트', items: items.slice(0, 3) };
    } else if (body) {
      bodies.push({ title: title, body: body });
    }
  });
  if (bodies.length < 3 || !checklist || checklist.items.length < 3) return null;

  var deepSections = bodies.slice(0, 3).map(function (s, i) {
    return { title: s.title || defaultTitles[i], body: s.body };
  });
  deepSections.push({ title: checklist.title || '현실 체크리스트', items: checklist.items.slice(0, 3) });
  return { summary: summary, insight: insight, action: action, deepSections: deepSections, disclaimer: disclaimer };
}

/* ── Google 429 원인 구분 (v22) ──
   Gemini API의 429 RESOURCE_EXHAUSTED 본문에는 QuotaFailure(details[].violations[].quotaId: ...PerMinute... / ...PerDay...)
   와 RetryInfo(retryDelay: "34s")가 들어 있다. 본문을 읽어 분당 제한(minute) / 일일 한도(daily) / 판정 불가(unknown)로 나눈다. */
function classifyGeminiQuota(text) {
  var type = 'unknown', retryAfter = 0;
  try {
    var data = JSON.parse(String(text || ''));
    var err = (data && data.error) || {};
    var details = Array.isArray(err.details) ? err.details : [];
    details.forEach(function (d) {
      if (!d || typeof d !== 'object') return;
      if (d.retryDelay) {
        var sec = parseFloat(String(d.retryDelay));
        if (isFinite(sec) && sec > retryAfter) retryAfter = Math.ceil(sec);
      }
      var ids = [d.quotaId, d.quotaMetric].join(' ');
      if (Array.isArray(d.violations)) {
        ids += ' ' + d.violations.map(function (v) {
          return v ? [v.quotaId, v.quotaMetric].join(' ') : '';
        }).join(' ');
      }
      if (/PerDay|per\s*day/i.test(ids)) type = 'daily';
      if (/PerMinute|PerSecond|per\s*minute/i.test(ids) && type !== 'daily') type = 'minute';
    });
    var msg = String(err.message || '');
    if (type === 'unknown') {
      if (/per\s*day|\bRPD\b|per day/i.test(msg)) type = 'daily';
      else if (/per\s*minute|\bRPM\b|per second/i.test(msg)) type = 'minute';
    }
    if (!retryAfter) {
      var m = msg.match(/retry in\s+([\d.]+)\s*s/i);
      if (m) retryAfter = Math.ceil(parseFloat(m[1]));
    }
  } catch (e) {}
  if (type === 'unknown' && retryAfter > 0 && retryAfter <= 120) type = 'minute';
  return { type: type, retryAfter: retryAfter };
}

/* ── 엔드포인트 처리 ── */

export async function handleReading(request, env) {
  var origin = request.headers.get('Origin') || '';
  if (origin && !isAllowedOrigin(origin)) {
    return jsonResponse({ error: 'forbidden_origin', fallback: true }, 403, '');
  }

  var ip = request.headers.get('CF-Connecting-IP') ||
    (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim() || 'unknown';
  var ratePerMin = Number(env && env.RATE_LIMIT_PER_MIN) || DEFAULT_RATE_PER_MIN;
  if (!checkIpRate(ip, ratePerMin)) {
    return jsonResponse({
      error: 'quota_exceeded',
      fallback: true,
      message: '요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.'
    }, 429, origin);
  }

  var raw = '';
  try {
    raw = await request.text();
  } catch (e) {
    return jsonResponse({ error: 'invalid_request', fallback: true, message: '요청을 읽지 못했어요.' }, 400, origin);
  }
  if (raw.length > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'invalid_request', fallback: true, message: '요청이 너무 커요.' }, 413, origin);
  }

  var body = null;
  try { body = JSON.parse(raw); } catch (e) {
    return jsonResponse({ error: 'invalid_request', fallback: true, message: 'JSON을 읽지 못했어요.' }, 400, origin);
  }

  var checked = validateReadingInput(body);
  if (!checked.ok) {
    return jsonResponse({ error: 'invalid_request', fallback: true, message: checked.message }, 400, origin);
  }
  var input = checked.value;

  if (!env || !env.GEMINI_API_KEY) {
    return jsonResponse({
      error: 'upstream_error',
      fallback: true,
      message: 'AI 설정이 아직 준비되지 않았어요.'
    }, 503, origin);
  }

  var dailyLimit = env.DAILY_LIMIT === undefined || env.DAILY_LIMIT === '' ? DEFAULT_DAILY_LIMIT : Number(env.DAILY_LIMIT);
  if (!checkDailyCap(isFinite(dailyLimit) ? dailyLimit : DEFAULT_DAILY_LIMIT)) {
    return jsonResponse({
      error: 'quota_exceeded',
      fallback: true,
      message: '오늘 무료 AI 사용이 마감됐어요. 내일 다시 열려요.'
    }, 429, origin);
  }

  var result;
  try {
    result = await callGemini(env, buildGeminiRequestBody(input));
  } catch (err) {
    var aborted = err && (err.name === 'AbortError' || /abort/i.test(String(err.message || '')));
    return jsonResponse({
      error: 'upstream_error',
      fallback: true,
      message: aborted ? 'AI 응답이 늦어지고 있어요.' : 'AI 서버에 연결하지 못했어요.'
    }, aborted ? 504 : 502, origin);
  }

  if (result.status === 429) {
    // v22: Google 429를 분당(RPM/RetryInfo 짧음)·일일(RPD)·불명으로 나눠 돌려준다.
    var quota = classifyGeminiQuota(result.text);
    if (quota.type === 'minute') {
      return jsonResponse({
        error: 'rate_limit',
        fallback: true,
        retry_after: quota.retryAfter || 60,
        message: '요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.'
      }, 429, origin);
    }
    if (quota.type === 'daily') {
      return jsonResponse({
        error: 'quota_exceeded',
        fallback: true,
        message: '오늘 무료 AI 사용이 마감됐어요. 내일 다시 열려요.'
      }, 429, origin);
    }
    return jsonResponse({
      error: 'limit_unknown',
      fallback: true,
      message: '지금 무료 AI 응답이 조금 지연되고 있어요.'
    }, 429, origin);
  }
  if (!result.ok) {
    console.error('gemini upstream error', result.status, String(result.text || '').slice(0, 300));
    return jsonResponse({
      error: 'upstream_error',
      fallback: true,
      message: 'AI 응답을 받지 못했어요.'
    }, 502, origin);
  }

  var parsed = parseJsonLoose(extractGeminiText(result.text));
  var reading = input.mode === 'deep' ? normalizeDeep(parsed) : normalizeFree(parsed);
  if (!reading) {
    console.error('gemini response shape invalid', String(result.text || '').slice(0, 300));
    return jsonResponse({
      error: 'upstream_error',
      fallback: true,
      message: 'AI 응답 형식이 올바르지 않았어요.'
    }, 502, origin);
  }
  return jsonResponse(reading, 200, origin);
}

export default {
  async fetch(request, env) {
    var url = new URL(request.url);
    var origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      if (origin && !isAllowedOrigin(origin)) {
        return jsonResponse({ error: 'forbidden_origin', fallback: true }, 403, '');
      }
      var headers = Object.assign({
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': request.headers.get('Access-Control-Request-Headers') || 'Content-Type',
        'Access-Control-Max-Age': '86400'
      }, corsHeaders(origin));
      return new Response(null, { status: 204, headers: headers });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({
        ok: true,
        service: 'tarotnote-ai-proxy',
        model: cleanText(env && env.GEMINI_MODEL, 80) || DEFAULT_MODEL
      }, 200, origin);
    }

    if (request.method === 'POST' && (url.pathname === '/reading' || url.pathname === '/')) {
      return handleReading(request, env);
    }

    return jsonResponse({ error: 'not_found', fallback: true }, 404, origin);
  }
};
