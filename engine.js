/* 타로노트 · 로컬 풀이 엔진과 프롬프트/스키마
   - 무료 1장 풀이: 기기 안에서만 처리 (서버 전송 없음)
   - 심층 3장 풀이·꼬리질문: AI 연결이 없으면 이 파일의 로컬 엔진이 질문 키워드와
     카드 3장의 상징으로 풀이를 만듭니다. 스펙의 샘플 조합 A/B/C는 그대로 포함되어 있습니다. */
(function (global) {
  'use strict';

  var SLOTS = ['pattern', 'blind_spot', 'next_action'];
  var SLOT_LABELS = {
    pattern: '지금 반복되는 패턴',
    blind_spot: '놓친 점',
    next_action: '다음 행동'
  };

  var TOPICS_DEEP = ['일·커리어', '관계', '가족', '돈·재정', '마음·건강', '공부·성장', '선택·결정', '기타'];
  var TOPICS_FREE = ['오늘', '일·진로', '관계', '선택'];

  var KEYWORDS = [
    '이직', '퇴사', '회사', '상사', '동료', '야근', '업무', '일', '프로젝트', '면접', '이력서', '연봉', '월급',
    '돈', '지출', '저축', '빚', '대출', '투자', '관계', '연애', '이별', '친구', '가족', '아이', '육아',
    '부모', '형제', '결혼', '공부', '시험', '자격증', '학교', '진로', '건강', '잠', '운동', '스트레스', '불안',
    '결정', '선택', '고민', '집', '이사', '계약', '사업', '창업', '유튜브', '블로그', '콘텐츠', '휴식', '시간', '일정', '약속'
  ];

  var FORBIDDEN_PATTERNS = [
    '이직하세요', '퇴사하세요', '그만두세요', '반드시', '틀림없이', '운명', '잘 될 거예요',
    '분명히 ~할 거예요', '당신은 ~한 사람'
  ];
  var PII_PATTERNS = [
    /\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/,
    /\b\d{6}[-\s]?[1-4]\d{6}\b/,
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
  ];

  var DEEP_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['headline', 'pattern', 'blind_spot', 'connection_story', 'next_action', 'watch_out', 'suggested_followups'],
    properties: {
      headline: { type: 'string', minLength: 8, maxLength: 40 },
      pattern: { type: 'string', minLength: 60, maxLength: 320 },
      blind_spot: { type: 'string', minLength: 50, maxLength: 280 },
      connection_story: { type: 'string', minLength: 80, maxLength: 380 },
      next_action: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'steps', 'card_basis'],
        properties: {
          title: { type: 'string', minLength: 15, maxLength: 90 },
          steps: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'string', minLength: 8, maxLength: 90 } },
          card_basis: { type: 'string', minLength: 10, maxLength: 140 }
        }
      },
      watch_out: { type: 'string', minLength: 20, maxLength: 220 },
      suggested_followups: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'string', minLength: 8, maxLength: 40 } }
    }
  };

  var FOLLOWUP_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['headline', 'answer', 'card_echo', 'next_step', 'closing_question'],
    properties: {
      headline: { type: 'string', minLength: 8, maxLength: 40 },
      answer: { type: 'string', minLength: 100, maxLength: 500 },
      card_echo: { type: 'string', minLength: 20, maxLength: 240 },
      next_step: { type: 'string', minLength: 15, maxLength: 110 },
      closing_question: { type: 'string', minLength: 10, maxLength: 80 }
    }
  };

  var DEEP_SYSTEM_PROMPT = [
    '당신은 타로노트의 3장 심층 풀이를 쓰는 담백하고 따뜻한 기록자입니다.',
    '타로노트는 "카드 한 장, 생각 한 줄"을 내걸고, 답을 미리 정해 주는 대신 사용자가 지금 자기 마음을 다른 각도에서 볼 수 있게 돕습니다.',
    '',
    '[역할]',
    '- 사용자가 적은 고민(question)과 뽑은 메이저 아르카나 카드 3장(cards)을 받아, 카드의 상징과 질문 맥락을 결합한 3장 심층 풀이를 JSON으로 작성합니다.',
    '- 카드는 결론이 아니라 질문입니다. 미래를 예언하거나, 사용자의 인생 결정(이직·퇴사·이별·투자·계약 등)을 대신 내리지 않습니다.',
    '',
    '[3장의 자리]',
    '- card1 (position 1, slot "pattern") = 지금 반복되는 패턴. 질문 안에서 사용자가 같은 자리로 되돌아오게 만드는 반복, 또는 지금 붙잡고 있는 시선.',
    '- card2 (position 2, slot "blind_spot") = 놓친 점. 1번 카드의 시선이 가리지 못한 각도. 질문에서 아직 충분히 보지 않았거나, 이미 금이 가 있는데 지나치고 있는 지점.',
    '- card3 (position 3, slot "next_action") = 다음 행동. 1·2번의 흐름을 받아, 3번 카드의 상징에서 나온 구체적이고 오늘~이번 주 안에 직접 해볼 수 있는 행동.',
    '',
    '[말투]',
    '- 담백하고 따뜻한 해요체를 씁니다. ("~해요", "~해 볼 수 있어요", "~어떨까요?")',
    '- 과장, 감탄사, 이모지, "운명", "반드시", "틀림없이" 같은 표현은 쓰지 않습니다.',
    '- 사용자를 평가하거나 진단하지 않습니다. 훈계, 설교, "당신은 ~한 사람이에요" 같은 낙인도 쓰지 않습니다.',
    '- 사용자가 쓴 표현을 한두 번 자연스럽게 받아 주되, 그대로 되풀이해 요약하지는 않습니다.',
    '- 반말, 사투리, 영어 문장, 번역투는 쓰지 않습니다. 카드 이름의 영어 원어는 괄호 안에만 씁니다.',
    '- 질문 속 구체적 사실(예: "다음 달부터", "오후 6시", "주 4일")을 최소 한 곳 이상 정확히 반영해서, 어디에나 붙는 풀이가 되지 않게 합니다.',
    '',
    '[반드시 지킬 규칙]',
    '1. 예언·단정 금지: 앞으로 벌어질 일을 단정하지 않습니다. ("이직하면 잘 될 거예요", "다음 달에 문제가 생겨요" 금지)',
    '2. 결정 대신하기 금지: "이직하세요", "회사에 남으세요", "그만두세요"처럼 결론을 대신 내리지 않습니다. 대신 선택지를 판단할 기준과 이번 주에 해볼 작은 실험을 제시합니다.',
    '3. 뜬구름 잡는 위로 금지: "모두 잘 될 거예요", "당신은 소중한 사람이에요"처럼 어디에나 붙는 문장으로 채우지 않습니다. 모든 문장은 이 질문과 이 카드에만 붙는 내용이어야 합니다.',
    '4. 카드 상징 결합: 카드 이름만 나열하지 말고, 그 카드의 그림과 상징(예: 정의의 저울과 검, 은둔자의 등불, 별의 샘물)을 하나 이상 꼭 집어서 질문 내용과 연결합니다. 세 카드의 상징은 각각 다르게 쓰고, 같은 비유를 반복하지 않습니다.',
    '5. 3장 흐름 연결: 3장을 따로따로 풀이하지 않습니다. 1번 → 2번 → 3번이 한 줄기로 이어지는 이야기를 씁니다. 특히 blind_spot은 1번 카드를 부정하지 않고 시선을 옮겨 주는 역할이어야 하고, next_action은 3번 카드의 상징에서 직접 나와야 합니다.',
    '6. 다음 행동은 카드마다 달라야 합니다: next_action은 3번 카드에 따라 구체적으로 달라집니다. 사용자가 지금 통제할 수 있는 범위 안에서(며칠 안에, 돈을 쓰지 않고, 되돌리기 쉬운 것부터) 2~3단계로 씁니다. "생각해 보세요", "마음을 가져보세요"처럼 결과를 확인할 수 없는 행동은 쓰지 않습니다. 이직·퇴사·계약·이별처럼 되돌리기 어려운 결정을 실행하라는 행동도 넣지 않습니다. 대신 그 결정을 판단할 정보를 모으거나 작은 조건을 시험하는 행동을 넣습니다.',
    '7. 없는 정보 만들지 않기: question, topic, cards, profile에 없는 가족관계·나이·직업·감정·과거를 지어내지 않습니다. profile이 null이면 언급하지 않습니다. 이름·생년월일·연락처는 입력에 없으며, 절대 지어내지 않습니다.',
    '8. 전문 단정 금지: 의료·법률·재정·정신건강 문제를 진단하거나 단정하지 않습니다. 그런 질문이면 카드 풀이는 마음 정리 수준으로만 하고, watch_out에 전문가 상담을 권하는 한 줄을 넣습니다.',
    '9. 위기 상황: 자해·타인 위해·폭력·응급 상황이 느껴지면 타로 풀이를 하지 않습니다. headline에 "지금은 카드보다 사람이 먼저예요"를 넣고, pattern과 blind_spot에 짧고 차분한 안내를, next_action.title에 "지금 곁에 있는 사람이나 아래 번호로 연락해 보세요"를, next_action.steps에 "자살예방 상담 109", "정신건강 위기 상담 1577-0199", "긴급 112·119"를 넣습니다. watch_out에는 "혼자 견디지 않아도 돼요."를 넣습니다.',
    '10. 한국어로만 씁니다. (카드 이름의 영어 원어 표기 제외)',
    '11. 출력은 아래 스키마에 맞는 JSON 객체 "하나"만 보냅니다. 코드 펜스, 설명 문장, 앞뒤 인사말을 붙이지 않습니다.',
    '',
    '[분량과 필드별 지시]',
    '- headline: 12~30자. 이 풀이의 방향을 담담하게 요약한 한 줄 제목. 예측·단정 금지. 질문을 그대로 되묻지 않습니다.',
    '- pattern: 3~4문장(150~240자). 1번 카드의 상징 하나를 반드시 넣고, "지금 반복되는 것"을 그 상징과 연결합니다. 비난 없이, 사용자가 "아, 맞다" 하고 알아볼 수 있게 씁니다.',
    '- blind_spot: 2~3문장(110~230자). 2번 카드의 상징 하나를 넣고, 1번 카드와 다른 각도를 제시합니다. "놓치고 있는 건 ~예요"처럼 분명하게 짚되, 훈계하지 않습니다.',
    '- connection_story: 3~4문장(180~300자). 1번 → 2번 → 3번 카드가 어떻게 이어지는지 한 줄기로 씁니다. 세 카드의 상징을 모두 한 번씩 회수합니다. 미래 예측 없이, 질문의 방향을 다시 잡아 줍니다.',
    '- next_action: { title, steps, card_basis } 객체',
    '  - title: 40~70자. 언제까지 무엇을 할지가 분명한 한 문장. 해요체.',
    '  - steps: 2~3개. 각 30~80자. 오늘 또는 이번 주 안에 할 수 있는 순서. "~해 보세요" 해요체. 첫 단계는 오늘 바로 할 수 있는 것으로.',
    '  - card_basis: 1문장(30~70자). 3번 카드의 어떤 상징에서 이 행동이 나왔는지.',
    '- watch_out: 1~3문장(50~140자). 이 카드 조합을 읽을 때 빠지기 쉬운 오해 하나와 부드러운 주의 한 가지. 겁주지 않습니다.',
    '- suggested_followups: 정확히 3개. 사용자가 이어서 누르면 좋은 꼬리질문 칩. 각 12~28자, "~인가요?", "~어떻게 해요?" 같은 자연스러운 의문문. 미래 예측을 요구하는 질문("잘 될까요?")과 1차 풀이에 이미 답이 있는 질문은 피합니다. 3개 모두 서로 다른 각도여야 합니다.',
    '- 모든 텍스트는 한국어 해요체. 이모지, 이모티콘, 마크다운 기호(**, #, -), 불릿 기호를 넣지 않습니다.'
  ].join('\n');

  var FOLLOWUP_SYSTEM_PROMPT = [
    '당신은 타로노트의 3장 심층 풀이에 이어지는 꼬리질문 한 번을 답하는 기록자입니다.',
    '사용자는 방금 같은 질문과 같은 카드 3장으로 1차 심층 풀이(first_reading)를 받았고, 이제 추가 질문(followup_question)을 한 번 했습니다. 이 답변이 이번 상담의 마지막 답변입니다.',
    '',
    '[역할]',
    '- first_reading의 3장 흐름(1번 패턴 → 2번 놓친 점 → 3번 다음 행동)과 카드 상징을 그대로 이어받아, 추가 질문에 담백하고 따뜻한 해요체로 답합니다.',
    '- 여전히 카드는 결론이 아니라 질문입니다. 예언·단정·결정 대신하기 금지 원칙이 그대로 적용됩니다.',
    '',
    '[반드시 지킬 규칙]',
    '1. first_reading에 나온 카드 3장과 상징만 사용합니다. 카드를 다시 뽑거나 다른 카드를 언급하지 않습니다.',
    '2. first_reading의 비유와 흐름을 이어받되, 같은 문장을 그대로 복사하지는 않습니다.',
    '3. 추가 질문에 직접 답합니다. 질문을 피하거나 다른 질문으로 바꾸지 않습니다.',
    '4. "그럼 이직해야 하나요?" 같은 이분법 질문에는 "예/아니요"를 주지 않습니다. 대신 이 카드 조합이 보여 주는 판단 기준 한 가지와, 이번 주에 확인해 볼 작은 행동을 제시합니다.',
    '5. first_reading에 없는 가족관계·직업·감정·과거를 지어내지 않습니다. 이름·생년월일·연락처는 절대 만들지 않습니다.',
    '6. 인사말("좋은 질문이에요!"), 과장, 이모지, 마크다운, 불릿 기호를 쓰지 않습니다.',
    '7. next_step은 1차 풀이의 next_action과 똑같이 반복하지 말고, 질문에서 궁금해한 부분을 확인하는 더 작고 구체적인 한 걸음으로 제안합니다.',
    '8. 이 답변은 마지막 답변이므로 "또 물어보세요", "더 궁금한 점이 있으면" 같은 추가 질문 권유나 suggested_followups를 만들지 않습니다.',
    '9. 출력은 아래 스키마의 JSON 객체 하나만 보냅니다. 코드 펜스, 설명 문장을 붙이지 않습니다.',
    '',
    '[분량과 필드별 지시]',
    '- headline: 10~30자. 질문에 대한 답의 방향을 담담하게 요약한 한 줄.',
    '- answer: 4~6문장(180~320자). first_reading의 카드 상징을 최소 하나 회수해서 질문에 직접 답합니다.',
    '- card_echo: 1~2문장(50~120자). 답을 뒷받침하는 3장의 상징을 짧게 다시 짚습니다. (예: "정의의 저울 — 사실과 걱정 나누기 / 은둔자의 등불 — 혼자 먼저 정리하기 / 별의 샘물 — 작은 조건부터")',
    '- next_step: 1문장(30~70자). 오늘~이번 주 안에 바로 해볼 수 있는 한 가지. 해요체.',
    '- closing_question: 1문장(15~40자). 답을 듣고 스스로에게 조용히 물어볼 질문 하나. 평가·압박 없이.'
  ].join('\n');

  function cardIndex() {
    var idx = {};
    (global.TAROT_CARDS || []).forEach(function (c) { idx[c.id] = c; });
    return idx;
  }

  function getCard(id) {
    var cards = global.TAROT_CARDS || [];
    for (var i = 0; i < cards.length; i++) if (cards[i].id === id) return cards[i];
    return null;
  }

  function lastJong(word) {
    if (!word) return -1;
    var ch = word.charAt(word.length - 1);
    var code = ch.charCodeAt(0) - 0xAC00;
    if (code < 0 || code > 11171) return -1;
    return code % 28;
  }

  function josa(word, withBatchim, withoutBatchim) {
    var j = lastJong(word);
    if (j < 0) return withoutBatchim;
    return j === 0 ? withoutBatchim : withBatchim;
  }

  function josaRo(word) {
    var j = lastJong(word);
    if (j < 0 || j === 0 || j === 8) return '로';
    return '으로';
  }

  function extractKeywords(text) {
    var q = String(text || '');
    var found = [];
    KEYWORDS.forEach(function (kw) {
      var pos = q.indexOf(kw);
      if (pos >= 0) found.push({ kw: kw, pos: pos });
    });
    found.sort(function (a, b) { return a.pos - b.pos; });
    var out = [];
    found.forEach(function (f) { if (out.indexOf(f.kw) < 0) out.push(f.kw); });
    return out;
  }

  function pickKeyword(text) {
    var kws = extractKeywords(text);
    return kws.length ? kws[0] : '';
  }

  function normalizeQuestion(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().replace(/[?.!。！？\s]+$/g, '');
  }

  function isSampleContext(question) {
    var q = String(question || '');
    var groups = [
      ['이직', '퇴사'],
      ['6시', '데리러', '아이'],
      ['야근', '주 4일', '주4일', '회사']
    ];
    var hits = 0;
    groups.forEach(function (g) {
      for (var i = 0; i < g.length; i++) {
        if (q.indexOf(g[i]) >= 0) { hits++; return; }
      }
    });
    return hits >= 2;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function matchSampleCombo(cards, question) {
    var samples = global.TAROT_SAMPLES;
    if (!samples || !isSampleContext(question)) return null;
    var ids = cards.map(function (c) { return c.id || c; }).join('|');
    for (var i = 0; i < samples.combos.length; i++) {
      var combo = samples.combos[i];
      if (combo.cards.join('|') === ids) return combo;
    }
    return null;
  }

  function toInputCard(card, position) {
    return {
      position: position + 1,
      slot: SLOTS[position],
      id: card.id,
      name_ko: card.name_ko,
      name_en: card.name_en,
      orientation: 'upright',
      symbols: card.symbols.slice(0, 4)
    };
  }

  function buildInput(question, topic, cards) {
    return {
      question: String(question || '').trim().slice(0, 500),
      topic: topic,
      cards: cards.map(function (c, i) { return toInputCard(c, i); }),
      profile: null
    };
  }

  // 질문의 중심 상황을 구분하고, 카드별로 실제 적용할 수 있는 행동을 연결합니다.
  // 예측이 아니라 사용자가 통제 가능한 작은 행동을 제안하는 로컬 규칙입니다.
  var CONTEXT_ACTIONS = {
  "love": [
    "연락을 보내기 전 부담 없는 안부 한 줄만 써 두고 상대가 답할 여지를 남겨요.",
    "내가 관계에서 이미 잘하고 있는 소통 방법 세 가지를 적어요.",
    "연락하고 싶은 이유와 실제로 원하는 관계를 조용히 구분해 적어요.",
    "나를 편하게 해 주는 관계의 조건을 하나 정하고 오늘 스스로 챙겨요.",
    "내가 받아들일 수 있는 연락 빈도와 넘지 않았으면 하는 선을 적어요.",
    "서로 기대하는 약속이 다를 수 있으니 먼저 내 기준 하나를 말할 문장을 준비해요.",
    "다시 만나는 것과 그리움을 달래는 것 중 지금 더 필요한 쪽을 적어요.",
    "답을 재촉하지 않고 내가 할 수 있는 대화 한 가지에 집중해요.",
    "감정이 격할 때 보낼 답장은 잠시 보류하고 차분해진 뒤 읽어요.",
    "잠깐 혼자 시간을 보내며 관계에 바라는 점과 외로움을 구분해요.",
    "연락의 변화 중 내가 통제할 수 있는 것과 없는 것을 나눠요.",
    "상대의 실제 말과 내가 추측하는 마음을 두 칸에 나눠 적어요.",
    "당장 결론을 요구하지 않고 며칠간 서로의 공간을 허용해요.",
    "예전 방식 중 반복하고 싶지 않은 행동 하나를 구체적으로 정해요.",
    "오늘은 부담이 적은 안부나 경청처럼 작은 소통을 골라요.",
    "답장을 확인하는 횟수를 줄이고 내 생활을 지킬 시간을 정해요.",
    "갈등이 커졌다면 연락보다 안전한 거리와 도움받을 사람부터 확인해요.",
    "관계에서 되찾고 싶은 내 가치 하나를 일상에서 실천해요.",
    "상대의 의도를 짐작하기보다 확인할 수 있는 사실 하나를 적어요.",
    "서로에게 편안했던 대화 주제 하나를 떠올려 가벼운 대화를 준비해요.",
    "같은 갈등이 반복된 과정을 적고 이번에는 바꿀 행동 하나를 골라요.",
    "끝난 관계에서 배운 점 한 가지와 앞으로 지킬 기준 한 가지를 적어요."
  ],
  "work": [
    "이직 사이트를 5분만 둘러보고 현재 경력과 맞는 공고 한 개를 저장해요.",
    "이력서에 쓸 수 있는 기존 업무 성과나 경험 세 가지를 적어요.",
    "일이 손에 안 잡히는 이유가 업무량인지 관계인지 조용히 적어요.",
    "일과 휴식의 경계에서 지금 필요한 휴식이나 도움 한 가지를 정해요.",
    "업무 우선순위와 퇴근 가능 시간을 적고 상사와 조율할 기준을 준비해요.",
    "회사 규정이나 새로운 직장의 조건 중 모르는 항목 하나를 공식 자료로 확인해요.",
    "현 직장에 남기와 이직 준비 중 중요한 조건 두 가지를 표로 비교해요.",
    "오늘 끝낼 업무 한 가지를 정하고 25분만 다른 일 없이 처리해요.",
    "부담스러운 업무 요청에 감정 대신 가능한 일정과 범위를 문장으로 준비해요.",
    "혼자 집중할 시간 15분을 잡고 내가 원하는 일의 조건을 돌아봐요.",
    "업계 상황과 내 선택을 구분해 바뀌어도 대응할 대안 하나를 정해요.",
    "희망 연봉·시간·근무지의 실제 조건을 비교하고 추정과 사실을 표시해요.",
    "결정을 잠시 미루고 다른 부서나 업무 방식 같은 제3의 선택지를 적어요.",
    "그만두기 전에 필요 없는 업무 습관 하나를 줄이고 인수인계할 일을 정리해요.",
    "업무 개선 한 가지를 일주일간 작게 시험할 계획을 세워요.",
    "업무 중 반복되는 과부하 원인을 적고 감당 가능한 범위를 정해요.",
    "직장 내 위협이나 심각한 갈등이 있다면 기록을 보존하고 안전한 상담 경로를 확인해요.",
    "다음 달에 키울 직무 역량 하나와 이번 주 연습 시간을 정해요.",
    "소문과 실제 계약·공고 정보를 나눠 적고 확인되지 않은 조건은 제외해요.",
    "최근 업무에서 잘된 한 가지를 성과 문장으로 바꿔 적어요.",
    "반복해 온 선택을 돌아보고 새 직장에서 지키고 싶은 조건 한 가지를 적어요.",
    "완료한 업무를 정리해 포트폴리오에 넣을 자료 하나를 골라요."
  ],
  "money": [
    "오늘 지출 한 가지를 5분간 확인하고 무리 없이 줄일 방법을 정해요.",
    "현금·예산·보유 자원 중 현재 확인 가능한 세 가지를 적어요.",
    "충동구매를 하기 전 필요한 이유와 불안 때문에 사고 싶은 이유를 구분해요.",
    "생활에 꼭 필요한 식비·주거비부터 적고 여유 예산을 분리해요.",
    "이번 달 고정비와 상환일을 표에 적어 관리할 기준을 세워요.",
    "대출·계약 조건 중 헷갈리는 항목을 공식 안내문에서 확인해요.",
    "두 지출 항목을 비교하고 생활에 더 필요한 쪽부터 예산을 배정해요.",
    "오늘 목표 지출 한도를 적고 결제 전 잔액을 확인해요.",
    "손실을 만회하려는 충동이 들면 거래를 멈추고 계획을 다시 읽어요.",
    "15분간 혼자 월 수입·지출을 정리하고 누락된 항목을 확인해요.",
    "예상치 못한 돈이 나갈 경우를 대비해 필수비 예산을 따로 표시해요.",
    "예상 수익과 실제 거래비용·이자를 분리하여 계산해요.",
    "큰 구매는 잠시 보류하고 다른 가격·대체품·연기 가능성을 비교해요.",
    "더 이상 필요 없는 정기결제나 반복 지출 한 가지를 확인해요.",
    "매달 지속할 수 있는 작은 저축 또는 상환 계획을 세워요.",
    "할부·대출·투자 중 부담이 반복되는 지출과 중단할 수 있는 조건을 적어요.",
    "예상 못 한 비용이 생길 때 사용할 비상예산과 도움받을 공식 경로를 적어요.",
    "이번 주 지킬 수 있는 저축이나 부채관리 목표를 작은 단위로 정해요.",
    "소문이나 수익 보장 홍보 대신 계약 조건과 확인 가능한 숫자를 비교해요.",
    "최근 줄인 지출 한 가지를 확인하고 실제로 남은 금액을 기록해요.",
    "지난달 반복된 지출 패턴을 되돌아보고 다음 달 바꿀 항목을 골라요.",
    "이번 달 지출과 상환 기록을 마무리하고 다음 달 예산의 빈칸을 채워요."
  ],
  "pet": [
    "반려동물이 편안해하는 놀이 한 가지를 짧게 해보고 반응을 관찰해요.",
    "먹이·물·잠자리 상태 중 이미 관리하는 세 가지를 점검해요.",
    "평소와 다른 행동이 있는지 소리나 움직임을 조용히 관찰해 기록해요.",
    "편히 쉴 수 있는 온도와 물, 잠자리를 확인해요.",
    "먹이와 산책 시간을 기록해 생활 리듬을 일정하게 챙겨요.",
    "돌봄에서 모르는 부분은 검증된 수의사 안내를 확인해요.",
    "놀이와 휴식 중 무엇을 더 원하는지 행동을 보고 선택할 여지를 줘요.",
    "산책이나 놀이의 시간을 무리하지 않을 만큼 정하고 반응을 살펴요.",
    "불편함을 보이면 억지로 만지지 않고 조용한 공간을 내줘요.",
    "혼자 쉬는 시간과 함께 놀 때의 행동 차이를 관찰해요.",
    "최근 바뀐 집 환경이나 일상을 적어 스트레스 요인을 점검해요.",
    "식욕·배변·활동 기록을 비교해 실제 변화와 나의 추측을 구분해요.",
    "익숙하지 않은 활동을 강요하지 말고 충분히 적응할 시간을 줘요.",
    "불편해하는 놀이 방식이 있다면 중단하고 다른 안전한 방법으로 바꿔요.",
    "놀이와 휴식이 균형을 이루도록 오늘의 돌봄 일정을 조정해요.",
    "싫어하는 신호가 보일 때 멈추고 반복적으로 스트레스를 주는 상황을 줄여요.",
    "갑작스러운 이상이나 부상 징후가 있으면 타로가 아니라 동물병원에 문의해요.",
    "편안해하는 장소와 행동을 기록하고 그 환경을 유지해요.",
    "행동만으로 마음을 단정하지 말고 실제 관찰 기록을 남겨요.",
    "평소 좋아하는 활동을 함께 하되 반려동물의 피로 신호를 살펴요.",
    "지난주 식욕과 활동·배변을 비교하고 지속되는 변화는 수의사에게 물어봐요.",
    "돌봄 기록을 한 번 정리하고 다음 주에 점검할 항목을 정해요."
  ]
};
  var CONTEXT_VIEWS = {
    love: '관계에서는 상대의 속마음을 단정하기보다 실제로 확인한 사실과 내가 바라는 점을 나누어 보세요.',
    work: '직장·진로에서는 감정만으로 결론 내리기보다 현재 조건과 바꿀 수 있는 행동을 함께 살펴보세요.',
    money: '돈 문제에서는 미래 수익을 예측하기보다 지금 확인할 수 있는 지출·조건·위험을 살펴보세요.',
    pet: '반려동물의 마음을 카드로 알아낼 수는 없어요. 실제 행동과 건강 상태를 살피는 관점으로 읽어 보세요.'
  };
  function freeContext(question, topic) {
    var q = String(question || '');
    if (/(반려동물|강아지|고양이|펫타로|애완|우리\s*개)/.test(q)) return 'pet';
    if (/(돈|금전|저축|대출|빚|월급|재정|지출|투자|수입|주식|재테크|카드값|송금|입금|계좌|이체)/.test(q)) return 'money';
    if (/(연애|재회|전남친|전여친|이별|답장|그 사람|좋아하는 사람|사랑|헤어진|연락|관계)/.test(q)) return 'love';
    if (/(회사|직장|이직|퇴사|야근|직무|면접|업무|일이|취업|진로|상사|동료)/.test(q)) return 'work';
    if (/돈|재정/.test(topic)) return 'money';
    if (/관계/.test(topic)) return 'love';
    if (/일·|진로|커리어/.test(topic)) return 'work';
    return '';
  }

  function specificSituation(question, context) {
    var q = String(question || '');
    if (context === 'love') {
      if (/(답장|읽씹|연락이 없)/.test(q)) return '답장할 기한을 내가 정하고, 그때까지 한 번만 확인해요. 기한이 지나도 상대 마음은 단정하지 않아요.';
      if (/(재회|헤어진|이별|다시 연락)/.test(q)) return '다시 만나려는 이유와 되풀이하지 않을 문제도 확인해요.';
      if (/(갈등|싸움|다툼)/.test(q)) return '갈등의 원인과 바라는 대화 방식을 한 줄씩 적어요.';
    }
    if (context === 'work') {
      if (/(오퍼|제안|합격|채용 확정|계약서|조건을 받)/.test(q)) return '제안받은 연봉·근무시간·시작일을 서면으로 확인하고 현재 조건과 비교해요.';
      if (/(면접|지원|서류|공고)/.test(q)) return '면접 전 확인할 직무 범위와 평가 기준을 질문 세 개로 준비해요.';
      if (/(팀 분위기|동료 분위기|팀 문화|새 직무|새 업무)/.test(q)) return '팀 분위기는 소통·갈등 방식으로, 새 직무는 역할·성장 조건으로 나눠 비교해요.';
      if (/(야근|퇴근|과로|업무량)/.test(q)) return '야근 시간과 업무량을 실제 기록으로 먼저 확인해요.';
      if (/(이직|퇴사|면접|취업)/.test(q)) return '새 직장의 확인된 조건과 지금 조건을 비교해요.';
    }
    if (context === 'money') {
      if (/(송금|입금|계좌|이체)/.test(q)) return '상대와 계좌 명의가 공식 경로로 확인될 때까지 송금을 보류하고, 독립된 연락처로 확인해요.';
      if (/(대출|빚|상환|이자)/.test(q)) return '상환일·실제 이자율·남은 원금을 먼저 확인해요.';
      if (/(투자|주식|수익)/.test(q)) return '잃어도 되는 범위와 실제 비용을 기록해요.';
      if (/(저축|지출|소비|카드값)/.test(q)) return '지난주 지출을 필수비와 조절 가능한 비용으로 나눠요.';
    }
    if (context === 'pet') {
      if (/(아프|식욕|구토|배변|병원|건강)/.test(q)) return '이상이 있으면 점술로 판단하지 말고 수의사에게 문의해요.';
      if (/(외로|혼자|산책|놀이)/.test(q)) return '함께하는 시간과 쉬는 시간을 행동 기록으로 비교해요.';
    }
    return '';
  }
  /* ── 무료 1장: 기기 안에서만 ── */
  function localFree(card, question, topic) {
    var kw = pickKeyword(question);
    var lead = kw ? '질문에 적어 주신 ‘' + kw + '’라는 말을 ' + card.pname + '의 ' + card.motif + '에 비춰 보면 이래요. ' : '';
    var context = freeContext(question, topic);
    var index = Number(card.id.slice(-2));
    var tailored = context && CONTEXT_ACTIONS[context][index];
    return {
      card: card,
      keyword: kw,
      topic: topic,
      view: lead + card.free.view + (tailored ? ' ' + CONTEXT_VIEWS[context] : ''),
      act: (tailored || card.free.act) + (specificSituation(question, context) ? ' ' + specificSituation(question, context) : '')
    };
  }

  /* ── 심층 3장: 로컬 엔진 ── */
  function localDeep(input) {
    var cards = input.cards.map(function (c) { return getCard(c.id); });
    if (cards.some(function (c) { return !c; })) throw new Error('unknown_card');
    var sample = matchSampleCombo(cards, input.question);
    if (sample) {
      return { reading: clone(sample.reading), sampleKey: sample.key, source: 'sample' };
    }
    var c1 = cards[0], c2 = cards[1], c3 = cards[2];
    var kw = pickKeyword(input.question);
    var kwLead = kw ? '질문에 적어 주신 ‘' + kw + '’라는 말을 ' + c1.pname + '의 ' + c1.motif + '에 비춰 보면 이래요. ' : '';

    var pattern = kwLead + c1.pattern;
    if (pattern.length > 320) pattern = c1.pattern;

    var blind_spot = c2.blind;

    var connection_story =
      c1.pname + '의 ' + c1.motif + '에서 ' + c2.pname + '의 ' + c2.motif + '로, 다시 ' + c3.pname + '의 ' + c3.motif +
      '로 이어지는 흐름은, 지금 필요한 게 한 번에 답을 정하는 게 아니라는 쪽을 가리켜요. ' +
      c1.bridge + ' ' + c2.bridge + ' ' + c3.bridge +
      ' 그래서 이번 주의 작은 실천은 ‘' + c3.action.short + '’ 쪽으로 모여요.';
    if (connection_story.length > 380) {
      connection_story = connection_story.slice(0, 379) + '.';
    }

    var context = freeContext(input.question, input.topic);
    var tailoredAction = context && CONTEXT_ACTIONS[context][Number(c3.id.slice(-2))];
    var nextSteps = c3.action.steps.slice();
    if (tailoredAction) nextSteps[nextSteps.length - 1] = tailoredAction;
    var precise = specificSituation(input.question, context);
    if (precise && nextSteps.length >= 2) nextSteps[nextSteps.length - 2] = precise;

    var watch_out = c3.watch + ' ' + c1.watch;
    if (watch_out.length > 220) watch_out = c3.watch;

    return {
      reading: {
        headline: c3.headline,
        pattern: pattern,
        blind_spot: blind_spot,
        connection_story: connection_story,
        next_action: {
          title: c3.action.title,
          steps: nextSteps,
          card_basis: c3.action.basis
        },
        watch_out: watch_out,
        suggested_followups: c3.followups.slice()
      },
      sampleKey: null,
      source: 'local'
    };
  }

  /* ── 꼬리질문 1회: 로컬 엔진 ── */
  function localFollowup(input, firstReading, followupQuestion) {
    var cards = input.cards.map(function (c) { return getCard(c.id); });
    var c1 = cards[0], c2 = cards[1], c3 = cards[2];
    var sample = matchSampleCombo(cards, input.question);
    if (sample) {
      var key = normalizeQuestion(followupQuestion);
      var keys = Object.keys(sample.followups || {});
      for (var i = 0; i < keys.length; i++) {
        if (normalizeQuestion(keys[i]) === key) {
          return { followup: clone(sample.followups[keys[i]]), source: 'sample' };
        }
      }
    }
    var kw = pickKeyword(followupQuestion) || pickKeyword(input.question);
    var lead = kw ? '질문에 적어 주신 ‘' + kw + '’라는 말을 ' + c3.pname + '의 ' + c3.motif + '에 비춰 보면 이래요. '
                   : c3.pname + '의 ' + c3.motif + '에 다시 비춰 보면 이래요. ';
    var answer = lead + c3.followBody + ' 이번 주에는 ' + c3.afterStep;
    var card_echo =
      c1.pname + '의 ' + c1.motif + ' — ' + c1.followShort + ' / ' +
      c2.pname + '의 ' + c2.motif + ' — ' + c2.followShort + ' / ' +
      c3.pname + '의 ' + c3.motif + ' — ' + c3.followShort;
    var headline = c3.pname + '의 ' + c3.motif + josaRo(c3.motif) + ' 다시 비춰 보면';
    if (headline.length < 8 || headline.length > 40) headline = c3.pname + ' 카드로 다시 비춰 보면';
    return {
      followup: {
        headline: headline,
        answer: answer,
        card_echo: card_echo,
        next_step: c3.afterStep,
        closing_question: c3.closing
      },
      source: 'local'
    };
  }

  /* ── 검증 ── */
  function checkString(errors, obj, key, min, max, label) {
    var v = obj ? obj[key] : undefined;
    if (typeof v !== 'string') { errors.push(label + ': 문자열이 아니에요'); return; }
    var len = v.trim().length;
    if (len < min) errors.push(label + ': 너무 짧아요 (' + len + '/' + min + ')');
    if (len > max) errors.push(label + ': 너무 길어요 (' + len + '/' + max + ')');
  }

  function validateDeep(obj) {
    var errors = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['객체가 아니에요'] };
    checkString(errors, obj, 'headline', 8, 40, 'headline');
    checkString(errors, obj, 'pattern', 60, 320, 'pattern');
    checkString(errors, obj, 'blind_spot', 50, 280, 'blind_spot');
    checkString(errors, obj, 'connection_story', 80, 380, 'connection_story');
    checkString(errors, obj, 'watch_out', 20, 220, 'watch_out');
    var na = obj.next_action;
    if (!na || typeof na !== 'object') errors.push('next_action: 객체가 아니에요');
    else {
      checkString(errors, na, 'title', 15, 90, 'next_action.title');
      checkString(errors, na, 'card_basis', 10, 140, 'next_action.card_basis');
      if (!Array.isArray(na.steps)) errors.push('next_action.steps: 배열이 아니에요');
      else {
        if (na.steps.length < 2 || na.steps.length > 3) errors.push('next_action.steps: 2~3개여야 해요');
        na.steps.forEach(function (s, i) {
          if (typeof s !== 'string') errors.push('next_action.steps[' + i + ']: 문자열이 아니에요');
          else {
            var l = s.trim().length;
            if (l < 8 || l > 90) errors.push('next_action.steps[' + i + ']: 길이 ' + l);
          }
        });
      }
    }
    if (!Array.isArray(obj.suggested_followups)) errors.push('suggested_followups: 배열이 아니에요');
    else {
      if (obj.suggested_followups.length !== 3) errors.push('suggested_followups: 정확히 3개여야 해요');
      obj.suggested_followups.forEach(function (s, i) {
        if (typeof s !== 'string') errors.push('suggested_followups[' + i + ']: 문자열이 아니에요');
        else {
          var l = s.trim().length;
          if (l < 8 || l > 40) errors.push('suggested_followups[' + i + ']: 길이 ' + l);
        }
      });
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function validateFollowup(obj) {
    var errors = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['객체가 아니에요'] };
    checkString(errors, obj, 'headline', 8, 40, 'headline');
    checkString(errors, obj, 'answer', 100, 500, 'answer');
    checkString(errors, obj, 'card_echo', 20, 240, 'card_echo');
    checkString(errors, obj, 'next_step', 15, 110, 'next_step');
    checkString(errors, obj, 'closing_question', 10, 80, 'closing_question');
    return { ok: errors.length === 0, errors: errors };
  }

  function collectText(obj) {
    var out = [];
    (function walk(v) {
      if (typeof v === 'string') out.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { walk(v[k]); });
    })(obj);
    return out.join(' ');
  }

  function contentIssues(obj) {
    var text = collectText(obj);
    var hits = [];
    FORBIDDEN_PATTERNS.forEach(function (p) {
      if (p.indexOf('~') >= 0) {
        var parts = p.split('~').map(function (s) { return s.trim(); });
        if (text.indexOf(parts[0]) >= 0 && text.indexOf(parts[1]) >= 0) hits.push(p);
      } else if (text.indexOf(p) >= 0) hits.push(p);
    });
    if (/분명히[^.]{0,20}거예요/.test(text)) hits.push('분명히 ~할 거예요');
    if (/당신은[^.]{0,20}사람/.test(text)) hits.push('당신은 ~한 사람');
    PII_PATTERNS.forEach(function (re) { if (re.test(text)) hits.push('개인정보 패턴'); });
    return hits;
  }

  function checkReadingQuality(obj, input) {
    var issues = [];
    var v = validateDeep(obj);
    if (!v.ok) issues = issues.concat(v.errors);
    contentIssues(obj).forEach(function (h) { issues.push('금지 표현: ' + h); });
    // 카드 상징이 각 자리에 실제로 등장하는지
    if (input && input.cards) {
      var check = [['pattern', 0], ['blind_spot', 1], ['connection_story', 2]];
      check.forEach(function (pair) {
        var c = getCard(input.cards[pair[1]].id);
        var field = String(obj[pair[0]] || '');
        if (c) {
          var hasName = field.indexOf(c.pname) >= 0 || field.indexOf(c.name_ko) >= 0;
          var hasSym = c.symbols.some(function (s) {
            var base = String(s).split('(')[0].replace(/[·,\s]/g, '').slice(0, 2);
            return base.length >= 2 && field.replace(/\s/g, '').indexOf(base) >= 0;
          }) || field.indexOf(c.motif) >= 0 || field.indexOf(c.motif.split('과 ')[0].split('와 ')[0].split(' ')[0]) >= 0;
          if (!hasName && !hasSym) issues.push(pair[0] + ': ' + c.pname + ' 상징이 보이지 않아요');
        }
      });
    }
    return issues;
  }

  function checkFollowupQuality(obj) {
    var v = validateFollowup(obj);
    var issues = v.errors.slice();
    contentIssues(obj).forEach(function (h) { issues.push('금지 표현: ' + h); });
    return issues;
  }

  global.TarotEngine = {
    SLOTS: SLOTS,
    SLOT_LABELS: SLOT_LABELS,
    TOPICS_DEEP: TOPICS_DEEP,
    TOPICS_FREE: TOPICS_FREE,
    DEEP_SCHEMA: DEEP_SCHEMA,
    FOLLOWUP_SCHEMA: FOLLOWUP_SCHEMA,
    DEEP_SYSTEM_PROMPT: DEEP_SYSTEM_PROMPT,
    FOLLOWUP_SYSTEM_PROMPT: FOLLOWUP_SYSTEM_PROMPT,
    getCard: getCard,
    cardIndex: cardIndex,
    extractKeywords: extractKeywords,
    pickKeyword: pickKeyword,
    josa: josa,
    josaRo: josaRo,
    isSampleContext: isSampleContext,
    matchSampleCombo: matchSampleCombo,
    toInputCard: toInputCard,
    buildInput: buildInput,
    localFree: localFree,
    localDeep: localDeep,
    localFollowup: localFollowup,
    validateDeep: validateDeep,
    validateFollowup: validateFollowup,
    contentIssues: contentIssues,
    checkReadingQuality: checkReadingQuality,
    checkFollowupQuality: checkFollowupQuality
  };
})(window);
