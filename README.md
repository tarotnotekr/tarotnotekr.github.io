# 타로노트 · 카드 한 장, 생각 한 줄

답을 미리 정해주는 대신, 지금 내 마음을 다른 각도에서 볼 수 있게 돕는 정적 웹 앱입니다.
빌드 도구 없이 HTML/CSS/JS만으로 동작하며 GitHub Pages(`main` 브랜치 루트)에서 바로 열립니다.

- 라이브: https://tarotnotekr.github.io/
- 저장소: https://github.com/tarotnotekr/tarotnotekr.github.io

## 기능

### 무료 · 카드 한 장
- 질문 입력 + 주제(오늘 / 일·진로 / 관계 / 선택) + 메이저 아르카나 22장 중 한 장 선택
- 기본은 **기기(브라우저) 안에서만** 처리되며 서버로 보내지 않습니다.
- 질문 입력칸 아래 **‘AI 맞춤 풀이 받기 (선택)’**를 체크한 경우에만 입력한 고민·주제·카드를 무료 Gemini API로 보내 맞춤 풀이를 받습니다(미체크·한도 초과·오류 시 자체 풀이로 자동 폴백). 동의는 페이지를 새로 열면 해제됩니다.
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
- 질문 입력칸 아래 ‘AI 맞춤 풀이 받기 (선택)’를 체크하면 입력한 고민·주제·카드로 무료 Gemini 3장 풀이를 만들고, 체크하지 않거나 한도 초과·오류 시에는 기기 안 자체 풀이(9,240개 조합)로 보여 줍니다.
- 결과: 지금 반복되는 패턴 → 놓친 점 → 3장 연결 풀이 → 다음 행동(제목·단계·카드 근거) → 주의할 점 → 꼬리질문 칩 3개
- 같은 카드로 꼬리질문 **1회**만 입력·응답할 수 있고(기기 안 로컬 엔진), 사용 후에는 안내 문구로 바뀝니다.

### 풀이 엔진
- **기기 안 자체 풀이(기본)**: 22장 카드 조합(3장 22×21×20 = 9,240개)마다 다른 패턴·놓친 점·다음 행동을 만듭니다. 무료 1장은 v15부터 **18개 세부 상황 버킷 + 일반 고민 fallback**(지인 채무·개인 부채·투자·이별·썸·상사·이직·동업·부부·가족·친구 거리감·시험·주거·번아웃·건강·반려동물·송금 주의·직장 일반)을 단어 가중치 + 복합 키워드 보너스 + 오매칭 감점으로 고르고, 버킷마다 질문 핵심 되짚기 1줄 + 카드 성향(긍정 9장·신중 6장·전환 7장)별 해석 + 카드별 실행 1줄을 보여 줍니다. 질문의 구체적 상황(면접·제안·답장·송금·팀 분위기 등)은 좁혀 주기 문장으로 한 번 더 짚습니다. 스펙 4장의 샘플 조합 A(정의→은둔자→별), B(악마→탑→절제), C(바보→매달린 사람→전차)는 샘플 고민과 맞을 때 그대로 적용됩니다.
- **무료 Gemini AI 맞춤 풀이(선택)**: ‘AI 맞춤 풀이 받기 (선택)’ 체크 + 질문 입력 시 `config.js`의 `AI_PROXY_URL`(무료 Gemini 중계 Worker)로 `POST {AI_PROXY_URL}/reading` 요청을 보냅니다.
  - 본문: `{ mode: "free"|"deep", topic, question(최대 500자), cards: [{ id, nameKo, nameEn, reversed, positionLabel }] }`
  - Worker가 없거나 한도 초과·오류·응답 형식 오류면 기기 안 자체 풀이로 자동 폴백하고 안내 배지를 보여 줍니다.
  - API 키는 Cloudflare Secret(`GEMINI_API_KEY`)에만 보관합니다. 자세한 배포 방법은 `worker/README.md` 참고.
- 질문·카드·고민 원문은 체크하지 않으면 외부로 보내지 않습니다. 익명 집계(`metrics.js`)는 `event_id`·`event_type`·`source` 3필드만 전송합니다.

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
config.js             결제 링크·AI 중계 주소·익명 집계 주소·이용권 코드 설정
data/cards.js         메이저 아르카나 22장 데이터 (상징·관점·패턴·행동·꼬리질문)
data/samples.js       스펙 샘플 조합 A/B/C와 꼬리질문 예시
images/rws-00.jpg ~ rws-21.jpg  메이저 아르카나 22장 라이더 웨이트 스미스 그림(1909, 퍼블릭 도메인 · Pamela Colman Smith)
engine.js             로컬 풀이 엔진, 프롬프트, JSON 스키마, 검증
ai.js                 선택 동의 시 무료 Gemini Worker 호출(질문·주제·카드 전송)과 자체 풀이 폴백
app.js                화면 동작 (카드 뽑기, 풀이 표시, 패스 코드, AI 선택 동의, 기록장, 오늘의 카드, 공유)
worker/               무료 Gemini AI 중계 Cloudflare Worker (index.js·wrangler.toml·README.md·test.mjs) — 라이브 배포본과 같은 코드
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
  - 실패: `{ error: "quota_exceeded"|"upstream_error"|..., fallback: true }` → 사이트는 자체 풀이로 자동 폴백
  - API 키는 Cloudflare Secret(`GEMINI_API_KEY`)에만 보관합니다. 자세한 배포 방법은 `worker/README.md` 참고.
  - 요청 시 `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`로 보냅니다.
- 이름·생년월일·연락처는 화면·프롬프트·입력 스키마 어디에도 사용하지 않습니다.
