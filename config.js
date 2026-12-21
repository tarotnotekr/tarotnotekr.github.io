/* 타로노트 운영 설정 — 이 파일만 고치면 배포본에 반영됩니다. */
window.TAROTNOTE_CONFIG = {
  // 결제(30일 심층 패스) 버튼이 연결되는 주소. 새 상품 링크가 나오면 이 주소만 바꾸면 됩니다.
  GUMROAD_URL: "https://acadora.gumroad.com/l/tarotnote-30day-pass",

  // 심층 풀이를 만들 백엔드/프록시 주소(선택). 비워 두면 사용자가 'AI 연결 설정'에 입력한 키로
  // 브라우저에서 직접 호출하거나, 아무 설정이 없으면 기기 안 로컬 엔진으로 풀이합니다.
  // 프록시 규격: POST JSON(스펙 Input JSON) → 같은 JSON(스펙 Output JSON) 반환.
  // 꼬리질문은 요청 본문에 followup_question·first_reading이 함께 옵니다(헤더 X-Tarotnote-Mode: followup).
  API_ENDPOINT: "",

  // 30일 심층 패스 가격 표기
  PASS_PRICE: "$2.99",
  PASS_DAYS: 30,

  // 이용권 코드 (대소문자 구분 없음). 코드가 늘어나면 여기에 추가하세요.
  // 결제 후 영수증에 발급되는 코드: TAROT30 → 30일 심층 패스 해금
  PASS_CODES: {
    "TAROT30": { days: 30, label: "30일 심층 패스" }
  }
};
