/* 타로노트 운영 설정 — 이 파일만 고치면 배포본에 반영됩니다. */
window.TAROTNOTE_CONFIG = {
  // 결제(30일 심층 패스) 버튼이 연결되는 주소. 새 상품 링크가 나오면 이 주소만 바꾸면 됩니다.
  GUMROAD_URL: "https://acadora.gumroad.com/l/tarotnote-30day-pass",

  // 심층 풀이를 만들 백엔드/프록시 주소(선택). 비워 두면 사용자가 'AI 연결 설정'에 입력한 키로
  // 브라우저에서 직접 호출하거나, 아무 설정이 없으면 기기 안 로컬 엔진으로 풀이합니다.
  // 프록시 규격: POST JSON(스펙 Input JSON) → 같은 JSON(스펙 Output JSON) 반환.
  // 꼬리질문은 요청 본문에 followup_question·first_reading이 함께 옵니다(헤더 X-Tarotnote-Mode: followup).
  API_ENDPOINT: "",

  // 익명 방문·무료 풀이 완료 횟수 전용. 질문이나 카드 데이터를 전송하지 않습니다.
  METRICS_ENDPOINT: "https://tarotnote-metrics.tarotnotekr.workers.dev",

  // 무료 Gemini AI 중계 Worker 주소(선택). Cloudflare Worker(worker/ 폴더)를 배포한 뒤
  // 그 기본 주소만 여기에 넣으면 무료 1장·심층 3장 풀이가 즉시 AI로 바뀝니다.
  // 예: "https://tarotnote-ai-proxy.<본인-서브도메인>.workers.dev"
  // 비워 두면 지금처럼 기기 안 로컬 엔진으로 안전하게 동작합니다(사이트가 깨지지 않음).
  AI_PROXY_URL: "https://tarotnote-ai-proxy.tarotnote-api.workers.dev",

  // 30일 심층 패스 가격 표기
  PASS_PRICE: "$2.99",
  PASS_DAYS: 30,

  // 이용권 코드 (대소문자 구분 없음). 코드가 늘어나면 여기에 추가하세요.
  // 결제 후 영수증에 발급되는 코드: TAROT30 → 30일 심층 패스 해금
  PASS_CODES: {
    "TAROT30": { days: 30, label: "30일 심층 패스" }
  }
};
