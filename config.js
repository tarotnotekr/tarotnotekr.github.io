/* 타로노트 운영 설정 — 이 파일만 고치면 배포본에 반영됩니다. */
window.TAROTNOTE_CONFIG = {
  // 결제(30일 심층 패스) 버튼이 연결되는 주소. 새 상품 링크가 나오면 이 주소만 바꾸면 됩니다.
  GUMROAD_URL: "https://acadora.gumroad.com/l/tarotnote-30day-pass",

  // 기존 개인 API 연결은 원문 전송 방지를 위해 비활성화합니다.
  API_ENDPOINT: "",

  // 익명 방문·무료 풀이 완료 횟수 전용. 질문이나 카드 데이터를 전송하지 않습니다.
  METRICS_ENDPOINT: "https://tarotnote-metrics.tarotnotekr.workers.dev",

  // 선택한 카드·주제만 별도 동의 뒤 참고 풀이로 전송됩니다.
  // 자유 입력 원문은 동의해도 전송하지 않습니다.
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
