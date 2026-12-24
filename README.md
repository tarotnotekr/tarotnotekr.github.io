# 타로노트 · 카드 한 장, 생각 한 줄

답을 미리 정해주는 대신, 지금 내 마음을 다른 각도에서 볼 수 있게 돕는 정적 웹 앱입니다.
빌드 도구 없이 HTML/CSS/JS만으로 동작하며 GitHub Pages(`main` 브랜치 루트)에서 바로 열립니다.

- 라이브: https://tarotnotekr.github.io/
- 저장소: https://github.com/tarotnotekr/tarotnotekr.github.io

## 기능

### 무료 · 카드 한 장
- 질문 입력 + 주제(오늘 / 일·진로 / 관계 / 선택) + 메이저 아르카나 22장 중 한 장 선택
- 질문과 카드는 **기기(브라우저) 안에서만** 처리되며 서버로 보내지 않습니다.
- 카드별 관점 1개와 오늘 해볼 일 1개를 보여 줍니다.

### 오늘의 카드 (하루 1장 고정)
- 날짜(`YYYY-MM-DD`)를 시드로 22장 중 한 장을 정해, 같은 날에는 새로고침하거나 다시 눌러도 같은 카드를 보여 줍니다.
- 날짜와 카드가 `localStorage`(`tarotnote_daily_v1`)에 저장됩니다.

### 내 타로 기록장 (브라우저 `localStorage`)
- 무료 1장 · 3장 심층 · 오늘의 카드 결과를 서버 전송 없이 이 브라우저에만 자동 저장합니다.
- 항목: 날짜·시간, 유형(`1장`/`3장`/`오늘의 카드`), 주제, 고민 한 줄, 뽑은 카드 이름·방향, 짧은 요약, 사용자 한 줄 메모(입력·수정 가능).
- 최근 30건 보관, 유형 필터 탭, 개별 삭제, 전체 지우기(두 번 눌러 확인), 최근 기록 미리보기와 `이 고민 다시 쓰기`.

### 결과 공유
- 1장 · 오늘의 카드 · 3장 결과에서 **결과 이미지 저장(PNG)** (`<canvas>` 1080×1350, 카드 그림·제목·날짜·핵심 문구 2줄·`tarotnotekr.github.io`)과 **링크 복사** (`?cards=...`)를 제공합니다.
- 공유 링크로 들어오면 상단에 공유받은 카드가 표시됩니다(질문 내용은 링크에 담지 않습니다).

### 심층 · 카드 세 장 + 꼬리질문 1회 (30일 심층 패스)
- 자리: 1번 지금 반복되는 패턴 → 2번 놓친 점 → 3번 다음 행동
- 심층 풀이를 누르기 전에 데이터 전송 사전 안내 문구를 표시합니다(이름·생년월일 없음).
- 결과: 지금 반복되는 패턴 → 놓친 점 → 3장 연결 풀이 → 다음 행동(제목·단계·카드 근거) → 주의할 점 → 꼬리질문 칩 3개
- 같은 카드로 꼬리질문 **1회**만 입력·응답할 수 있고, 사용 후에는 안내 문구로 바뀝니다.

### 풀이 엔진
0. `config.js`의 `AI_PROXY_URL`(무료 Gemini 중계 Worker)이 설정돼 있으면 무료 1장·심층 3장을 `POST {AI_PROXY_URL}/reading`으로 요청합니다. Worker가 없거나 한도 초과·오류면 기존 로컬 엔진으로 자동 폴백하고 "오늘 AI 풀이량이 잠시 마감되어 기본 풀이를 보여드려요." 배지를 보여 줍니다. 비워 두면 기존 방식 그대로입니다.
1. `config.js`의 `API_ENDPOINT`(프록시)가 설정돼 있으면 그곳으로 요청합니다.
2. 또는 페이지 아래 **AI 연결 설정(선택)** 에서 OpenAI / Anthropic Claude / 프록시를 입력하면
   스펙의 시스템 프롬프트와 JSON 스키마로 실제 LLM API를 호출합니다.
   - 응답은 클라이언트에서 스키마 검증 + 금지 표현·개인정보 패턴 필터를 거치고, 실패하면 1회 재생성합니다.
   - 20초 타임아웃, 실패 시 기기 안 로컬 엔진으로 자동 대체합니다.
3. 아무것도 연결하지 않아도 **로컬 엔진**이 22장 카드별 고유 상징·관점·행동 데이터와 질문 키워드로
   카드 조합마다 다른 다음 행동을 만듭니다. 스펙 4장의 샘플 조합 A(정의→은둔자→별),
   B(악마→탑→절제), C(바보→매달린 사람→전차)는 샘플 고민과 맞을 때 그대로 적용됩니다.

### 30일 심층 패스
- 가격: `$2.99` · 30일 — 가격·이용권 코드 안내와 결제 버튼은 심층 게이트 한 곳에 모여 있습니다(하단 중복 섹션 없음).
- Gumroad 결제 버튼: `config.js`의 `GUMROAD_URL`(현재 `https://acadora.gumroad.com/l/tarotnote-30day-pass`)만 바꾸면 새 상품 링크로 교체됩니다.
- 이용권 코드 입력으로 해금됩니다. `config.js`의 `PASS_CODES`에 코드를 추가할 수 있습니다.
  - 상품 코드: `TAROT30` (30일 심층 패스 해금 · Gumroad 구매 영수증에 안내)
- 해금 상태는 브라우저 `localStorage`에 만료 시각과 함께 저장됩니다.

## 파일 구조

```
index.html            화면
styles.css            스타일 (모바일 우선)
config.js             결제 링크·프록시 주소·이용권 코드 설정
data/cards.js         메이저 아르카나 22장 데이터 (상징·관점·패턴·행동·꼬리질문)
data/samples.js       스펙 샘플 조합 A/B/C와 꼬리질문 예시
images/rws-00.jpg ~ rws-21.jpg  메이저 아르카나 22장 라이더 웨이트 스미스 그림(1909, 퍼블릭 도메인 · Pamela Colman Smith)
engine.js             로컬 풀이 엔진, 프롬프트, JSON 스키마, 검증
ai.js                 AI 연결(OpenAI / Anthropic / 프록시 / 무료 Gemini Worker)과 폴백
app.js                화면 동작 (카드 뽑기, 풀이 표시, 패스 코드, AI 설정, 기록장, 오늘의 카드, 공유)
worker/               무료 Gemini AI 중계 Cloudflare Worker (index.js·wrangler.toml·README.md·test.mjs)
schemas/              스펙의 JSON Schema 파일
favicon.svg
.nojekyll
```

## 개발 메모

- 카드 그림은 `data/cards.js`의 각 카드 `image` 필드(`images/rws-XX.jpg`)로 연결되며, 이미지가 열리지 않으면 `app.js`의 `cardFallbackSvg`가 카드 번호·상징 SVG 폴백을 대신 보여 줍니다.
- 로컬에서 `index.html`을 브라우저로 열어도 대부분 동작합니다.
- 무료 Gemini Worker(`AI_PROXY_URL`) 규격
  - `POST {AI_PROXY_URL}/reading`: `{ mode: "free"|"deep", topic, question, cards: [{ id, nameKo, nameEn, reversed, positionLabel }] }`
  - 성공: `{ summary, insight, action, disclaimer }` (free) · `{ summary, insight, action, deepSections, disclaimer }` (deep)
  - 실패: `{ error: "quota_exceeded"|"upstream_error"|..., fallback: true }` → 사이트는 로컬 엔진으로 자동 폴백
  - API 키는 Cloudflare Secret(`GEMINI_API_KEY`)에만 보관합니다. 자세한 배포 방법은 `worker/README.md` 참고.
- 프록시(`API_ENDPOINT`) 규격
  - 심층: `POST` 본문 = 스펙 Input JSON → 응답 = 스펙 Output JSON (또는 `{ "reading": {...} }`)
  - 꼬리질문: `POST` 본문 = 스펙 Input JSON + `first_reading` + `followup_question`, 헤더 `X-Tarotnote-Mode: followup`
    → 응답 = 꼬리질문 Output JSON (또는 `{ "followup": {...} }`)
- 직접 API 키를 입력하는 방식은 키를 해당 브라우저의 `localStorage`에만 저장하며, 타로노트 서버로 보내지 않습니다.
- 이름·생년월일·연락처는 화면·프롬프트·입력 스키마 어디에도 사용하지 않습니다.
