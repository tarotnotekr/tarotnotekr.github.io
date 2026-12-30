# CODEX_HANDOFF · 타로노트 인수인계

GPT/Codex 등 다른 AI 작업 도구와 같은 맥락을 공유하기 위한 문서입니다.
비밀번호·API 키·개인 연락처 같은 비밀값은 이 문서에 적지 않습니다. 모두 별도 보관소(비밀 금고/환경변수)에만 둡니다.

---

## 1. 서비스 구조

- 사이트: **https://tarotnotekr.github.io/** (GitHub Pages, `main` 브랜치 `/(root)`, 빌드 도구 없는 정적 HTML/CSS/JS)
- 저장소: `tarotnotekr/tarotnotekr.github.io` (공개, 조직 `tarotnotekr`)
- 이전 개인 계정 기반 GitHub Pages는 게시 중지(`Unpublish`, 빌드 소스 없음) 상태입니다. 다시 링크하지 마세요.
- 카드 그림(라이더 웨이트 스미스 22장, 1909, 퍼블릭 도메인 · Pamela Colman Smith)은 외부 CDN 없이 저장소에서 직접 제공합니다.

### 파일별 역할

| 경로 | 역할 |
| --- | --- |
| `index.html` | 단일 화면. 히어로 카드 부채꼴 비주얼(`.hero-fan` — `images/rws-01/02/17.jpg` 3장, `aria-hidden`), 골드 디바이더(`.hero-divider`), 무료 우선 안내 한 줄(`.hero-free-note` — `?v=11`에서 가격 비교 배지 삭제), 오늘의 카드(`#daily-draw`·`#daily-result`), 질문 입력, 고민별 빠른 시작 칩 4개(`.quick-chip`), 주제 선택, 무료 1장 풀이, 3장 심층 풀이 게이트(패스 코드 입력 `#gate-code`·Gumroad 버튼 `.gumroad-link` 한 곳), 심층 전송 안내 1곳(`#deep-notice`), 내 타로 기록장(`#journal`), 공유받은 카드 배너(`#shared-banner`), 접이식 AI 연결 설정(`details#ai-settings`, 기본 닫힘), 토스트(`#toast`) |
| `config.js` | 운영 설정. `GUMROAD_URL`, `METRICS_ENDPOINT`(익명 집계), `AI_PROXY_URL`(무료 Gemini 중계 Worker 주소), `PASS_PRICE`($2.99), `PASS_DAYS`(30), `PASS_CODES`(`TAROT30`). 이 파일만 고치면 배포본에 반영됨 |
| `app.js` | 화면 동작. 빠른 시작 칩(`syncQuickChips`), 카드 선택, 풀이 표시, `localStorage` 30일 패스 해금·만료, 꼬리질문 1회 제한, AI 설정 저장, 카드 이미지 폴백 SVG, **오늘의 카드**(`dailyCardIdFor`), **기록장**(`addJournal`·`renderJournal`), **공유 PNG/링크**(`buildShareCanvas`·`sharePng`·`shareLink`), **무료 AI 로딩·폴백 배지**(`startFreeAi`·`aiFallbackBadge`) |
| `engine.js` | 로컬 풀이 엔진. 22장 상징/관점/패턴/행동 데이터 조합, 프롬프트, JSON 스키마 검증, 금지 표현·개인정보 패턴 필터 |
| `ai.js` | (v14) 선택 동의 시 무료 Gemini Worker 호출(`requestFree`·`requestDeepViaProxy`·`proxyEnabled`·`proxyEndpoint`·`setConsent`/`getConsent`). 입력한 고민·주제·카드를 전송하고 28초 타임아웃, 실패 시 로컬 엔진으로 자동 대체. 꼬리질문은 로컬 |
| `worker/index.js` | **무료 Gemini AI 중계 Cloudflare Worker**(ES 모듈). `POST /reading`, `GET /` 헬스체크, CORS(`https://tarotnotekr.github.io`·`http://localhost`·`http://127.0.0.1`), 입력 검증(질문 500자·mode·카드 수), IP 분당 제한(기본 6), 하루 상한(기본 400, 메모리 best-effort), 25초 타임아웃, Gemini `generateContent` 호출(`env.GEMINI_API_KEY` Secret), 무료/심층 시스템 프롬프트·응답 정규화. 실패 시 `{ error, fallback: true }` |
| `worker/wrangler.toml` | Worker 이름 `tarotnote-ai-proxy`, `main = "index.js"`, `compatibility_date = "2026-12-01"`, `[vars]` `GEMINI_MODEL`(기본 `gemini-3.5-flash-lite`)·`DAILY_LIMIT`(400)·`RATE_LIMIT_PER_MIN`(6). API 키는 여기 적지 말고 Secret으로 |
| `worker/README.md` | 초보자용 Worker 배포·키 설정·테스트 안내 |
| `worker/test.mjs` | 가짜 fetch로 Worker 자체 점검 (`node worker/test.mjs`) |
| `worker/package.json` | `"type": "module"` |
| `styles.css` | 모바일 우선 스타일. **미드나잇 벨벳 & 앤티크 골드** 디자인 시스템(색 토큰 `--night-*`·`--gold-*`·`--ink-*`, 유리 패널, 골드 버튼/칩, 3D 카드 등장, 별빛 배경) |
| `data/cards.js` | 메이저 아르카나 22장 데이터(상징·관점·패턴·행동·꼬리질문, `image: images/rws-XX.jpg`) |
| `data/samples.js` | 스펙 샘플 조합 A/B/C와 꼬리질문 예시 |
| `images/rws-00.jpg` ~ `rws-21.jpg` | 메이저 아르카나 22장 그림(자체 호스팅) |
| `schemas/deep-reading.schema.json`, `schemas/followup.schema.json` | 심층 풀이·꼬리질문 JSON Schema (`$id`는 `https://tarotnotekr.github.io/schemas/...`) |
| `favicon.svg`, `.nojekyll` | 파비콘, GitHub Pages Jekyll 비활성화 |
| `tools/test_engine.js`, `tools/test_dom.js`, `tools/validate.py` | 로컬 검증 스크립트. `validate.py`는 카드 22장·9,240개 조합 검사 |
| `README.md` | 프로젝트 개요와 기능 설명 |
| `CODEX_HANDOFF.md` | 이 인수인계 문서 |

### 동작 요약

- 무료 1장: 질문 + 카드 1장 → 관점 1개 + 오늘 해볼 일 1개. 가입 없이 기본은 브라우저 안에서만 처리하고, 질문 입력칸 아래 `AI 맞춤 풀이 받기 (선택)`를 체크한 경우에만 입력한 고민·주제·카드를 무료 Gemini로 보내 맞춤 풀이를 받는다(미체크·실패 시 자체 풀이 폴백).
- 3장 심층 풀이(30일 심층 패스): 지금 반복되는 패턴 → 놓친 점 → 다음 행동 + 꼬리질문 1회.

### 전환 개선 1차 (PR #1 · 병합됨, `main` 반영)

- 브랜치 `feat/conversion-copy-and-topic-chips` → `main` 머지 커밋 `e8ce403`.

- ~~**가격 비교 문구**~~: 히어로의 `.price-compare`는 `?v=11`(2026-12-26)에서 제거 → 첫 화면에는 `.hero-free-note`(`무료 1장 · 가입 없이 바로 보기`)만 남는다.
- **고민별 빠른 시작 칩 4개**: 무료(`q-free`)·심층(`q-deep`) 질문 입력창 아래에 각각 4개(`연애·재회`, `이직·직장`, `금전`, `펫타로`). `button.quick-chip[data-target][data-key][data-text]` 구조.
  - 클릭: **대상 textarea가 비어 있을 때만** 값을 `data-text`로 채움 → `syncQuickChips()`가 `aria-pressed`·`.is-selected` 갱신 → textarea로 포커스 이동(커서 끝). 이미 적은 글이 있으면 덮어쓰지 않고 `.quick-hint`에 "이미 적으신 고민이 있어 그대로 두었어요. 바꾸려면 지운 뒤 눌러 주세요." 안내만 표시(입력하면 안내 숨김).
  - textarea `input` 이벤트에서 값이 칩 문구와 같을 때만 선택 상태 유지(직접 수정하면 해제). 무료 → 심층 전환 시 값·선택 상태가 그대로 이어진다.
  - CSS `.quick-grid`: 모바일 390px 2×2, 640px 이상 4열. 칩 문구·질문을 바꾸려면 `index.html`의 `data-text`만 수정하면 된다.
  - 기존 `.example-chip` '예시' 칩 줄은 이 4개 칩으로 대체됐다.
- 정적 자원 캐시 쿼리스트링은 `?v=10` (무료 Gemini AI Worker 라이브 연결; 그 전 단계 `?v=9`, 리디자인 당시 `?v=8`).

### 전환·리텐션 업그레이드 (PR #2 · 브랜치 `feat/ux-retention-upgrade`)

**① 첫 화면 다이어트 & 중복 제거**
- 하단 `#pass` 패널을 삭제해 `$2.99` 안내와 이용권 코드 입력을 심층 게이트(`#deep-gate` 안 `#gate-code`) **한 곳**으로 통합. `.gumroad-link`도 1개.
- 중복이던 「3장 심층 풀이를 보시기 전에」 안내를 `#deep-notice` 하나로 통합. 게이트에는 짧은 한 줄 안내만 둔다.
- 무료 화면의 긴 개인정보 문구는 핵심 1줄(`.privacy-note`: "이름·생년월일 없이 무료 1장 · 고민은 내 기기에서만 처리") + 접이식 `<details class="privacy-more">`로 이동.
- 개발자용 AI 연결 설정은 `details#ai-settings`(기본 닫힘, summary "AI 연결 설정 (선택 · 개발자용)").
- 심층 해금 후 만료일을 보여 줄 `#deep-pass-note` 추가(기존 `#pass-status` 대체).

**② 내 타로 기록장 (localStorage)**
- 키: **`tarotnote_journal_v1`** — 최신순 배열, 최대 30건(`JOURNAL_MAX`).
- 항목 구조: `{ id, createdAt, day:'YYYY-MM-DD', type:'one'|'deep'|'daily', typeLabel:'1장'|'3장'|'오늘의 카드', topic, question, cards:[{id,name_ko,orientation:'upright'}], summary, memo }`
  - **`question`은 opt-in**: 무료(`#save-question-free`)·심층(`#save-question-deep`) 질문 입력창 아래 체크박스 `.save-question-toggle`("이 기기에 내 고민 문장도 함께 저장 (공용 PC에서는 끄기 권장)")를 **체크했을 때만** 질문 원문(최대 500자)을 저장한다. 기본은 해제 상태이며 `question: ''`로 저장된다(카드·주제·요약·날짜는 그대로 기록). 두 체크박스는 `change` 이벤트로 같은 값으로 동기화되고 페이지 새로고침 시 다시 기본 해제. `recordFree()`·`recordDeep()`이 `questionSaveEnabled()`로 분기한다.
  - 안내 문구: "기록장은 이 기기 브라우저에만 저장되며 서버로 전송되지 않아요. 고민 문장은 '함께 저장'을 체크했을 때만 남고, 언제든 지울 수 있어요." (질문 입력창 아래 · 기록장 패널 · about에 표시)
  - 현재 엔진은 모두 정방향(`upright`)이며 화면에는 `정방향`으로 표시. 역방향을 도입하면 `orientation:'reversed'`로 저장하면 된다.
  - 저장 시점: 무료 1장 `pickFree → recordFree()`, 3장 `runDeep → finish → recordDeep()`, 오늘의 카드 `drawDaily()`(같은 날 1회만).
- UI: `#journal` 패널 — `#journal-count`, 최근 기록 미리보기 `#journal-latest`(카드 그림·질문·`이 고민 다시 쓰기` 버튼), 접이식 `details#journal-all` 안에 유형 필터 탭(`.journal-tab[data-filter]`)·목록 `#journal-list`·`전체 지우기`(`#journal-clear`, 두 번 클릭 확인).
- 개별 삭제 `[data-journal-delete]`, 메모 입력 `input[data-journal-memo]`(input 이벤트마다 저장, 미리보기/목록 동기화).
- 30건 초과 시 오래된 항목부터 잘라냄.

**③ 오늘의 카드 (하루 1장 고정)**
- 키: **`tarotnote_daily_v1`** = `{ date:'YYYY-MM-DD', cardId:'major-XX' }`.
- `dailyCardIdFor(dateKey)` = FNV-1a 해시(Date) % 22 → 같은 날에는 항상 같은 카드. 저장된 날짜가 오늘이면 새로고침해도 `#daily-result`가 그대로 표시됨.
- 버튼 `#daily-draw` (오늘 이미 뽑았으면 "오늘의 카드 다시 보기").

**④ 결과 공유 (PNG · 링크)**
- 각 결과의 `.share-box[data-share-box]` 안에 `[data-share-png]`(결과 이미지 저장) / `[data-share-link]`(링크 복사) 버튼, 상태줄 `[data-share-status]`.
- 공유 데이터는 `state.share[scope]` (`scope`: `free` | `daily` | `deep`), `{ scope, badge, date, title, subtitle, cards:[{id,name_ko,name_en,image}], lines:[2줄], linkCards:[id...] }`.
- PNG: `buildShareCanvas(payload, images)` → 1080×1350 `<canvas>`. 카드 이미지는 같은 출처(`images/rws-XX.jpg`)에서 `new Image()`로 읽어 그리므로 CORS taint 없음. `toBlob('image/png')` → `<a download="tarotnote-YYYYMMDD-scope.png">`. 캔버스 미지원 환경에서는 상태줄에 안내만 표시.
- 링크: `shareUrlFor(payload)` = `https://tarotnotekr.github.io/?cards=<id1,id2,id3>` (질문은 URL에 담지 않음). `navigator.clipboard.writeText` → 실패 시 `execCommand('copy')` 폴백 → `#toast` 피드백.
- 공유 링크로 진입하면 `initSharedBanner()`가 `#shared-banner`에 카드 이름·그림을 보여 준다.
- 테스트용 훅: `window.TarotNoteApp = { dateKey, dailyCardIdFor, shareUrlFor, JOURNAL_KEY, DAILY_KEY }`.

### 무료 Gemini AI Worker 연동 (`AI_PROXY_URL`, `?v=10`, `main` 직접 커밋)

**라이브 연결 완료 (2026-12-25)**: `config.js`의 `AI_PROXY_URL = "https://tarotnote-ai-proxy.tarotnote-api.workers.dev"`. Cloudflare Worker `tarotnote-ai-proxy`(계정 서브도메인 `tarotnote-api.workers.dev`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `DAILY_LIMIT=400`, `RATE_LIMIT_PER_MIN=6`), Gemini 키는 Worker Secret `GEMINI_API_KEY`에만 보관(결제 없음, 무료 등급). 라이브에서 무료 1장·심층 3장 모두 실제 고민("회사를 이직해야할까요? 급여가 못나온다는데 기다려야하는지..")을 읽고 AI 풀이를 반환하는 것 확인. 연결 시 `#deep-notice`의 로컬 전용 문구(`data-notice-local-only`)는 숨기고, 전송 항목 안내(`data-notice-sendlist`)와 동적 안내(`data-notice-dynamic`)를 AI 전송용으로 바꾼다. `tools/test_dom.js` 기본 DOM 점검은 `AI_PROXY_URL`을 비운 로컬 모드로 고정하고, AI 모드는 12) mock 섹션이 검증한다.

**결정**: 유료 결제 0원인 **Google Gemini API 무료 등급 + Cloudflare Worker 중계** 구조. 무료 1장·심층 3장 풀이가 사이트의 로컬 고정 문장 엔진 대신 실제 질문을 읽고 카드와 연결한 풀이를 만들게 한다.

**공식 문서 확인 사실 (2026-12-24 기준, 출처는 아래)**
- 무료 등급 가능 Flash 계열: `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`. 가격표 "Free Tier: Free of charge", "Used to improve our products: Yes".
- Google은 공식 rate-limits 문서에서 텍스트 모델의 무료 RPM/RPD 표를 출력하지 않고 "Google AI Studio에서 내 프로젝트 한도 확인"·"한도는 보장되지 않음"이라고 안내. 2026-12 커뮤니티 실측: `gemini-3.5-flash-lite`·`gemini-3.1-flash-lite` = 15 RPM · 250K 입력 TPM · **500 RPD**, `gemini-3.8-flash`·`gemini-3.6-flash` = 5 RPM · 250K TPM · **20 RPD**. 한도는 프로젝트 단위, RPD는 태평양 자정 초기화.
- 무료 등급(Unpaid Services) 약관: 제출 내용과 생성 응답이 Google 제품·ML 개선에 사용될 수 있고, 사람 검토자가 읽을 수 있음. "민감·기밀·개인정보를 제출하지 말 것." EU·영국·스위스에서 API 클라이언트 제공은 유료 등급만 허용.
- 엔드포인트: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, 헤더 `x-goog-api-key`. 요청 `systemInstruction` + `contents` + `generationConfig`: `responseMimeType: "application/json"`, `responseJsonSchema`(표준 JSON Schema), `maxOutputTokens`(free 2048 / deep 4096), `thinkingConfig: { thinkingLevel: "LOW" }`. 응답은 `candidates[0].content.parts[].text`(JSON 문자열, `thought` part 제외).
- 출처: https://ai.google.dev/gemini-api/docs/pricing · https://ai.google.dev/gemini-api/docs/rate-limits · https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash · https://ai.google.dev/gemini-api/docs/models/gemini-3.6-flash · https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite · https://ai.google.dev/gemini-api/docs/terms · https://ai.google.dev/gemini-api/docs/structured-output · https://ai.google.dev/gemini-api/docs/thinking · https://ai.google.dev/api/generate-content

**모델 기본값**: `gemini-3.5-flash-lite`(무료 하루 500회, 품질·한도 균형). `worker/wrangler.toml`의 `GEMINI_MODEL` 또는 Cloudflare 변수로 `gemini-3.8-flash` 등 변경 가능(하루 20회로 줄어듦).

**Worker 계약 (`worker/index.js`)**
- `POST /reading` 요청: `{ mode: "free" | "deep", topic, question, cards: [{ id, nameKo, nameEn, reversed, positionLabel }] }`. free는 카드 1장, deep은 카드 3장, question은 필수·500자 이하.
- 성공 응답: `{ summary, insight, action, disclaimer }` (free) / `{ summary, insight, action, deepSections: [3개 {title, body} + {title, items: [3]}], disclaimer }` (deep).
- 실패 응답(사이트는 자동 로컬 폴백): `{ error: "quota_exceeded" | "upstream_error" | "invalid_request" | "forbidden_origin", fallback: true }` + HTTP 429/502/503/504/400/403.
- CORS: `https://tarotnotekr.github.io`, `http://localhost(:port)`, `http://127.0.0.1(:port)`만 반영. Origin 없는 서버 호출(curl)은 통과.
- API 키는 `env.GEMINI_API_KEY`(Cloudflare Secret)에서만 읽음. 코드·저장소·config.js에 절대 하드코딩 금지.
- 무료 등급 한도 보호: IP당 분당 6회(`RATE_LIMIT_PER_MIN`), 하루 400회(`DAILY_LIMIT`, 모듈 메모리 기준 best-effort), 업스트림 타임아웃 25초. Google 429는 `quota_exceeded`, 5xx·형식 오류는 `upstream_error`로 매핑.
- 시스템 프롬프트(`FREE_SYSTEM_PROMPT`·`DEEP_SYSTEM_PROMPT`): 사용자의 구체적 고민·핵심 갈등을 첫 문장부터 짚고 카드(정/역방향·상징·자리)와 연결, 상투적·추상적 조언 금지, 무료 1장(핵심 통찰 + 지금 해볼 일 1가지), 심층 3장(상황 진단 / 숨은 변수와 주의점 / 흐름과 선택 기준 / 현실 체크리스트 3가지 + 지금 해볼 일), 법적·재무·의료 단정·강요 금지·임금체불 등은 현실 확인 절차(근로계약서·급여명세서·고용노동부 1350 등)와 함께 최종 선택은 본인 몫, 자해·위기 시 상담 번호 안내, 없는 정보·개인정보 지어내기 금지, 한국어 해요체.

**프런트엔드 (`config.js`·`ai.js`·`app.js`·`index.html`·`styles.css`)**
- `config.js`의 `AI_PROXY_URL: ""` 스위치: 비어 있으면 기존 로컬 엔진·개인 AI 설정 그대로(네트워크 호출 0, 라이브 깨짐 0). Worker 기본 주소(예: `https://tarotnote-ai-proxy.<서브도메인>.workers.dev`)를 넣으면 `ai.js`가 자동으로 뒤에 `/reading`을 붙여 호출(`AI_PROXY_URL`에 `/reading`까지 넣어도 중복되지 않음).
- 무료 1장: 질문이 비어 있지 않고 `AI_PROXY_URL`이 켜져 있으면 Worker 호출. 로딩 `카드를 읽으며 사연을 살펴보는 중이에요...`(`.ai-loading`), 성공 시 `summary`(헤드라인)·`insight`(핵심 통찰)·`action`(지금 해볼 일)·`disclaimer` 렌더링. 질문이 비면 기존처럼 로컬 1장.
- 심층 3장: `runDeep`이 Worker 호출. 로딩 문구 동일(`#deep-status`). 성공 시 `summary`(헤드라인)·`insight`(핵심 통찰)·`deepSections`(번호 섹션, `items`는 `ol.action-steps`)·`action`(지금 해볼 일)·`disclaimer` 렌더링. 꼬리질문 칩은 로컬 엔진의 `suggested_followups` 3개로 채우고, 꼬리질문 답변도 로컬 엔진(`E.localFollowup`)으로 답함(현재 한계, 다음 단계에서 Worker에 followup 모드 추가 가능).
- 실패·한도 초과 폴백: Worker가 429/5xx/형식 오류/타임아웃이면 기존 로컬 엔진 결과로 자동 전환하고 `.ai-fallback-badge`로 `오늘 AI 풀이량이 잠시 마감되어 기본 풀이를 보여드려요.` 배지 표시(`role="status"`). 무료 폴백의 안내 문구는 "기본 풀이는 이 기기 안에서 만들었어요."로 바뀜(서버로 안 보냈다는 거짓 문구 금지).
- 개인정보 안내 한 줄: 질문 입력창(`#q-free`·`#q-deep`) 바로 아래 `.privacy-tip` — `실명·전화번호·계좌번호 같은 개인정보는 빼고 고민만 적어 주세요.`
- 무료 티어 학습 유의 문구: `AI_PROXY_URL`이 설정된 경우에만 `[data-ai-proxy-note]`(무료 `.privacy-proxy-note` · 심층 `.ai-training-note`)를 표시하고, `.privacy-note`를 `이름·생년월일 없이 무료 1장 · 무료 AI(Gemini)가 고민을 읽어요`로, `[data-privacy-more-free]`와 심층 `[data-notice-dynamic]` 문구도 전송·Google 제품 개선 사용 안내로 바꿈(`updateProxyCopy`·`updateNoticeDynamic`).
- 상태/소스 표기: `provider: 'worker'` → `AI.providerLabel('worker')` = `Gemini (무료 체험)`, 메타 `풀이 방식: AI 풀이 · Gemini (무료 체험)`.
- 캐시 버스터 `?v=9` (index.html의 css·script 전부). 미드나잇 벨벳 & 앤티크 골드 디자인은 변경 없음(추가 클래스만).
- 사용자용 3분 설정 가이드: `downloads/TAROTNOTE_FREE_AI_SETUP.md` (작업 공간 downloads 폴더, 저장소 아님).

**테스트**: `node worker/test.mjs`(가짜 fetch), `node tools/test_engine.js`(프록시 빈 URL·성공·429·형식 오류), `node tools/test_dom.js`(빈 URL 기본 동작 유지, Worker mock 성공 로딩·요청 형식·결과 렌더링, 429 폴백 배지·로컬 결과).

### 첫 화면 무료 우선·결제 단순화 (`?v=11`, 2026-12-26, `main` 직접 커밋)

- **히어로 가격 배지 제거**: `.price-compare`(`전화 타로 10분 12,000원… $2.99`) 삭제, `.hero-free-note` 한 줄만 남김.
- **무료 탭 고정**: `init()`에서 `setMode('free')` 호출. 기본 탭 `무료 · 카드 한 장`.
- **무료 결과 하단 전환**: `renderFreeResult()`의 마지막 버튼이 `더 깊게 보기 (카드 3장)`(`.btn.primary.deep-cta`, `[data-switch="deep"]`). 클릭 시 `setMode('deep')` 후 `.mode-tabs`(탭 바)로 스크롤.
- **게이트 단순화(`#deep-gate .gate-card`)**: 키커 + h3 + `.gate-list` 3줄 + 큰 CTA 하나(`a.gumroad-link.gate-cta` — `$2.99로 30일 열기`, `.price`는 `PASS_PRICE` 자동 반영)만. 이용권 코드 입력(`#gate-code`·`#gate-redeem`·`#gate-status`)은 `details.gate-code`(`summary` = `이미 이용권이 있어요`)로 기본 접힘. 미이용 시 `gate-status`/`deep-pass-note`는 빈 문자열.
- **모바일 가로 넘침 수정**: `html, body { overflow-x: hidden; overflow-x: clip; }` — 히어로 글로우(`.hero::before`·`.hero-fan::before`)가 390px 뷰포트에서 `documentElement.scrollWidth` 449px를 만들던 문제 해결(390px 확인).
- **테스트**: `tools/test_dom.js` 0-b 섹션 갱신(가격 배지 없음·무료 탭 기본·게이트 CTA 1개·코드 details 접힘·결과 버튼 문구).

### 미드나잇 벨벳 & 앤티크 골드 리디자인 (`main` 직접 커밋)

- 콘셉트: **"돈 내고 쓰고 싶은 고급 타로 라운지 — 미드나잇 벨벳 & 앤티크 골드"**.
- **배경**: `#0b0a14` → `#141126` → `#1e1635` 그라데이션 + 보라/인디고·골드 라디얼 글로우 + `body::before`의 미세한 CSS 별빛 패턴(고정, `prefers-reduced-motion`에서 정지) + `body::after` 비네트.
- **색 토큰(`:root`)**: 골드 `--gold:#d8b56c` / `--gold-bright:#f0d99f`, 본문 `--ink:#f3eee3`, 보조 `--ink-body:#e8e2f0` / `--ink-soft:#bfb8cb` / `--ink-faint:#a6a0ba`. 모든 텍스트는 패널 배경 대비 4.5:1 이상(실측: `#bfb8cb` 9.3:1, `#a6a0ba` 6.7:1, 골드 버튼 위 `#1a1428` 9.1:1).
- **폰트**: Google Fonts에서 `Noto Serif KR`·`Gowun Batang`(디스플레이) + `Noto Sans KR`(본문, `Pretendard` 우선 fallback) 로드.
- **히어로**: 실제 카드 그림 3장(마법사·여사제·별 = `images/rws-01.jpg`, `rws-02.jpg`, `rws-17.jpg`)을 부채꼴(`.fan-card.fan-left/.fan-center/.fan-right`)로 겹쳐 띄움. 장식이라 `aria-hidden="true"`, `alt=""`. h1 둘째 구절은 골드 그라데이션 텍스트(`.h1-gold`). `✦` 디바이더(`.hero-divider`). 가격 비교 배지는 골드 필 스타일.
- **패널·워크 카드**: `backdrop-filter: blur(14px)` 유리 질감(rgba 26,22,46,.78), `1px solid rgba(216,181,108,.28)` 헤어라인, 상단 골드 하이라이트 라인(`.panel::before`), `backdrop-filter` 미지원 시 불투명 배경 폴백.
- **컴포넌트**: 탭·주제 칩·빠른 시작 칩·기록장 탭 활성 상태는 골드 그라데이션 + 진한 글자, 비활성은 벨벳 톤. 버튼 `primary`(골드 그라데이션) / `outline`(골드 테두리) / `ghost`. 입력창은 어두운 벨벳 + 포커스 시 골드 링. 카드 더미(`.deck-card`)는 별빛 패턴 카드백 + 호버 시 떠오름·골드 글로우. 결과 카드(`.tarot-art`)는 등장 시 3D `rotateY` 전환 + 앤티크 골드 프레임, 호버 시 골드 글로우. `:root { color-scheme: dark; }`로 체크박스·스크롤바·드롭다운도 다크 처리.
- **공유 PNG(`buildShareCanvas`)**: 1080×1350을 미드나잇 벨벳 배경 + 보라/골드 글로우 + 고정 시드 별빛 110점 + 앤티크 골드 이중 프레임(상·하 다이아몬드 장식) + 골드 필 배지 + 골드 프레임 카드로 변경. 하단 문구 잘림 방지 로직은 유지하되 텍스트 한계선을 `1190`으로 조정(하단 장식 1222, 주소 1260, 태그라인 1294).
- **금지 문자열 0건** 유지 — 새로 추가한 문자열은 디자인 장식(`✦`·`✧`·`◇`)과 이미지 경로뿐.

**테스트 명령**
```bash
python3 tools/validate.py
node tools/test_engine.js
node tools/test_dom.js            # jsdom이 NODE_PATH에 있을 때
JSDOM_MODULE=/workspace/.node_tmp/node_modules/jsdom/lib/api.js node tools/test_dom.js  # ESM import는 NODE_PATH 미적용
node worker/test.mjs              # Worker 단위 점검 (가짜 fetch)
node --check app.js && node --check ai.js && node --check config.js && node --check worker/index.js
```
`tools/test_dom.js`는 위 기능(중복 제거, 기록장 저장·메모·삭제·전체 지우기, 질문 저장 opt-in 기본 해제/체크 시 저장, 빠른 시작 칩 덮어쓰기 방지, 오늘의 카드 고정·새로고침 복원, 공유 링크 복사, AI 설정 기본 닫힘, `?cards=` 공유 배너, 개인정보 한 줄 안내, `AI_PROXY_URL` 빈 값 기본 동작·Worker mock 성공·429 폴백)을 검증한다.

### v14 — AI 맞춤 풀이 복원(선택 동의 · 질문 포함) + 초깔끔 첫 화면 (`?v=14`, 2026-12-28, `main` 직접 커밋)

- **방향 확정(A안)**: "제대로 된 고민 답변"을 위해 무료 Gemini 맞춤 풀이를 복원. 단, **선택 동의(기본 꺼짐)** 시에만 **입력한 고민 질문 원문 + 주제 + 뽑은 카드**를 `https://tarotnote-ai-proxy.tarotnote-api.workers.dev/reading`으로 전송한다. 미동의·한도 초과·오류·형식 오류 시 기기 안 자체 풀이(9,240개 조합)로 자동 폴백한다.
- **첫 화면 초깔끔 UI**:
  - 카드 위 1줄: `이름·생년월일 없이 무료 1장 · 고민은 사이트에 저장하지 않습니다` (`[data-privacy-note-free]`, `.privacy-row`는 이 1줄만).
  - 질문 입력칸 바로 아래(무료·심층 각각): 1줄 체크박스 `AI 맞춤 풀이 받기 (선택)` (`[data-ai-consent]`, 두 곳 동기화, 페이지를 새로 열면 해제) + 접힌 `▸ 개인정보·AI 안내` (`details.ai-consent-more`).
  - 접힌 안내에만 honest 문구: "선택 시 입력한 고민·주제·카드가 무료 Gemini API로 전송되며, Google 약관에 따라 제품 개선·사람 검토에 활용될 수 있습니다. 이름·연락처·민감정보는 적지 마세요. (미선택 시 기기 안 자체 풀이만 사용 · 페이지를 새로 열면 선택 해제)".
  - 무서운 7줄 경고문·카드 위 체크박스·`보내는 항목 보기`·동적 AI 문구 제거. 심층 안내(`#deep-notice`)도 짧게 정리.
- **워커**: 라이브 `tarotnote-ai-proxy`는 질문을 받는 v10 코드로 동작 중임을 실제 POST 호출로 확인(HTTP 200, 질문 내용을 반영한 맞춤 풀이 응답). v13에서 저장소에 들어갔던 "고정 질문만 허용" 프라이버시 계약 버전은 라이브에 배포되지 않아 `worker/index.js`를 라이브와 같은 v10 코드로 되돌렸다. **Cloudflare Worker 재배포는 하지 않았다.**
- `ai.js`: 동의 시 `{ mode, topic, question(최대 500자), cards: [{ id, nameKo, nameEn, reversed, positionLabel }] }`를 Worker로 POST(`credentials: 'omit'`, `referrerPolicy: 'no-referrer'`). 꼬리질문은 기기 안 로컬 엔진 유지.
- 캐시 버스터: `styles.css`·`config.js`·`data/*`·`engine.js`·`ai.js`·`metrics.js`·`app.js` 모두 `?v=14`.
- 테스트: `node tools/test_engine.js`, `JSDOM_MODULE=/workspace/.node_tmp/node_modules/jsdom/lib/api.js node tools/test_dom.js`, `node worker/test.mjs` 전부 PASS.


### v15 — 기본 규칙 엔진 18상황 버킷 정밀 개편 (`?v=15`, 2026-12-28, `main` 직접 커밋)

- **배경**: v14 기본 무료 풀이(AI 미체크)에 "돈을 빌려간 친구가 답장을 안 한다"를 넣으면 `돈` 한 단어만 보고 **할부·투자 지출을 정리하라**는 엉뚱한 답이 나왔다(무료 기준 10점 만점에 5점).
- **engine.js `classify(question, topic)`**: 18개 세부 상황 버킷(friend-debt / personal-debt / invest / breakup / crush / boss-credit / job-change / partnership / couple / family / friend-distance / study / housing / burnout / health / pet / transfer / work-general) + general fallback.
  - 점수 = 단어 가중치(`rules`) + 두 단어 이상 동시 출현 복합 보너스(`combos`) + 오매칭 감점(`neg`, 예: personal-debt는 `빌려준/빌려간/돌려받`이 있으면 −8) + 주제 보정(점수가 있을 때만 +1). 2.5 미만이면 general.
  - 예: "돈을 빌려간 친구가 답장을 안 한다" → friend-debt **20점**(빌려간 6 + 돈 1 + 친구 1 + 돈×빌려 5 + 빌려×친구 4 + 빌려×답장 3), personal-debt −7.5, invest −4.
  - 버킷마다: `reflect`(질문 핵심 되짚기 1줄) + `tendency.{positive,caution,turn}`(카드 성향별 해석, `{card}`=카드 약칭·`{motif}`=상징) + `acts[22]`(카드 번호별 실행 1줄) + `FACETS`(면접·제안·답장·송금·팀 분위기 등 좁혀 주기 1줄).
  - 카드 성향 `CARD_TENDENCY`: 긍정 9장(0·1·3·6·7·8·17·19·21) / 신중 6장(2·4·5·9·11·14) / 전환 7장(10·12·13·15·16·18·20).
  - `localFree` 반환에 `bucket`·`bucketLabel`·`tendency`·`tendencyLabel`·`reflect`·`cardView`·`scores`가 추가되고 `view` = reflect + cardView. `localDeep`도 같은 버킷 행동·좁혀 주기 문장을 단계에 넣는다(스키마 길이 8~90 유지).
- **app.js 무료 1장 로컬 결과**: AI 결과와 같은 서식으로 `kicker`(무료 · 카드 한 장 · {버킷 이름}) + `reading-question`(질문 인용) + `reading-meta`(풀이 방식: 기기 안 자체 풀이 · 주제) + `오늘의 관점`(굵은 되짚기 `.reading-reflect` + 카드 해석) + `오늘 해볼 일`. 하단 "이 기기 안에서만" 문구·공유·기록장·오늘의 카드는 그대로.
- 캐시 버스터: `index.html`의 `styles.css`·`config.js`·`data/*`·`engine.js`·`ai.js`·`metrics.js`·`app.js` 모두 `?v=15`.
- 테스트: `node tools/test_v15_engine.js` 신규(12개 고민 버킷 매핑·카드 22장×버킷 금지 표현 0·경계 질문·좁혀 주기·심층 연동). 기존 `test_engine.js`·`test_dom.js`·`worker/test.mjs`·`validate.py` 전원 PASS.
- AI 맞춤 풀이(동의 체크 ON)는 이번에 코드 변경 없음. 실제 라이브 Gemini 응답 12건 채점 결과는 `work/tarotnote-v15-report.md` 참고(12/12 HTTP 200).

### v16 — AI 자동 재시도 1회 · 응급/위기 안전 가드 · 연락 고민 오매칭 수정 · AI 선택 골드 카드 (`?v=16`, 2026-12-28, `main` 직접 커밋 `b16bc87`)

- **배경**: 브룩스 독립 평가에서 AI ON 정상 4건 8.9점이었으나 ① 오류 1건이 바로 OFF로 폴백되어 7.7점으로 하락 ② 응급 건강·위기 고민에 타로 대신 안전 안내 필요 ③ OFF에서 연락 고민이 `부모·가족 갈등`으로 오매칭. 추가로 2026-12-28 지시로 AI 선택 체크박스 시인성 개선(기본 OFF 유지).
- **① `ai.js` 자동 재시도 1회**: `ask()`가 최대 2회 시도. 네트워크 오류(throw)·5xx·408·타임아웃(AbortError)·JSON 파싱 실패·응답 형식 오류(`invalid_response`)는 `AI_RETRY_DELAY_MS`(기본 1200ms, 테스트에서 config로 덮어씀) 뒤 **1회만** 재시도. **429(`quota_exceeded`)·400(`invalid_request`)·403(`forbidden_origin`)·동의 미체크·동의 해제(generation 변경)·안전 가드 대상은 재시도하지 않는다.** 반환값에 `attempts`·`retried` 추가, 옵션 `onRetry` 콜백으로 app.js가 “잠시 연결이 불안정했어요. 한 번 더 시도하는 중이에요...” 로딩 문구를 보여 준다. `requestFree(card, question, topic, opts)`·`requestDeepViaProxy(input, opts)`.
- **② 응급·위기 안전 가드**: `engine.js`에 `detectSafety(question)` 추가(응급 패턴: 가슴이 아파·흉통 / 숨이 안 쉬어·호흡곤란 / 피 토·토혈·각혈 / 의식 없음·쓰러짐·경련·마비 / 응급·119·구급차·과다복용 등, 위기 패턴: 죽고 싶·자살·자해·극단적 선택·유서·사라지고 싶 등). `app.js` `pickFree()`·`runDeep()`이 카드 풀이·AI 호출 **전에** 감지해 결과 영역에 `.safety-guard`(다크 골드/아이보리) 안내만 렌더하고 `#free-picked` 카드 공개·기록장·`tarotnote-metrics` 집계를 모두 건너뛴다. 응급은 `tel:119`+응급실·의료진, 위기는 `tel:109`(자살예방 상담전화)·`tel:15770199`(정신건강 상담전화)·`112`·`119`와 신뢰할 수 있는 사람 연락 안내. `ai.js`도 `safety_guard`로 한 번 더 차단(fetch 0건). 일반 건강 고민(잠이 안 옴·두통·소화·가슴 답답·숨이 막힘·번아웃·배가 아파요·의식적으로 등)은 정상 풀이 통과. “적은 내용 고치기” 버튼(`[data-safety-edit]`)은 결과를 지우고 질문 입력칸으로 포커스.
- **③ OFF 오매칭 수정(`engine.js`)**: `family` 버킷에 `requires: FAMILY_WORD_RX`(부모/엄마/아빠/가족/시댁/처가/명절/형제/친척/장인·장모 등) 게이트를 걸어, 이런 낱말이 없는 질문은 점수와 무관하게 family로 가지 않는다(주제 `가족`·`관계` 보정 포함). 원인은 가족 규칙의 `먼저\s*연락`이 일반 연락 고민(“그 사람에게 먼저 연락해도 될까?”)에 +1.5점, 주제 보정 +1로 2.5 임계값을 넘던 것. `먼저 연락`은 가족 낱말과 함께일 때만 콤보 보너스로 옮기고, family `neg`에 썸·짝사랑·소개팅·전남친·남자친구·읽씹 등 −3 감점을 추가. `crush`에 `연락이 끊겼/두절/소식이 없`, `먼저 연락·문자·카톡`, 복합 보너스(그 사람+먼저 연락) 추가. `friend-distance`에 `피했/피할/피해요` 추가. `extractKeywords`가 `3일째`·`매일`·`일주일` 속 `일`을 키워드로 잡지 않도록 마스킹.
- **④ AI 동의 카드 시인성(2026-12-28 지시)**: 질문 입력칸 바로 아래 골드 카드 `.ai-consent-card` — 체크박스 **기본 unchecked 유지**, 라벨 `✨ 무료 AI로 내 고민 정확히 풀이하기 (추천 · 무료)`, 보조 1줄 `체크 시 고민 내용이 Gemini AI에 전달돼 맞춤 풀이를 받아요 (미체크 시 기기 안 기본 풀이)`, 기존 접힌 `▸ 개인정보·AI 안내`(honest 문구 그대로) 유지. 체크 시 `.is-checked` 골드 강조. 깊은 안내·푸터 문구의 선택 라벨도 새 문구로 맞춤.
- 캐시 버스터: `index.html`의 `styles.css`·`config.js`·`data/*`·`engine.js`·`ai.js`·`metrics.js`·`app.js` 모두 `?v=16`.
- 테스트: 신규 `node tools/test_v16.js`(재시도 5xx/네트워크/타임아웃/JSON·429/400/동의 해제/onRetry, 안전 가드 11개 발동·11개 정상 통과·AI 0회, 연락 고민 14문항×22장 family 0건·진짜 가족 5건 family 유지). `tools/test_dom.js`를 v16 카드·안전 가드(무료/심층)·재시도·429 미재시도 검증으로 보강. `test_v15_engine.js`·`test_engine.js`·`test_dom.js`·`worker/test.mjs`·`validate.py` 전원 PASS. 라이브(390×844) 가로 넘침 0px, 502 1회 모의 후 실제 Gemini 200 재시도 성공(`work/tarotnote-v16-evidence/`).

### v17 — 안전 가드 따뜻한 위로 문구 전면 개선 (`?v=17`, 2026-12-28, `main` 직접 커밋)

- **배경**: 2026-12-28 지시 “응급 위기 상황은 최대한 그사람을 위로해주고 응급 위기안전가드로 안내하게해줘야지 냉정하게 그냥 바로 안전 대응하는건 아닌것같다”. v16 `.safety-guard`가 “적어 주신 고민에서 바로 도움이 필요한 신호가 보여서…” 같은 차가운 감지 통보로 읽혀, **위로 → 부드러운 안전 안내** 순서로 전면 리라이팅.
- **문구(`app.js` `buildSafetyGuard`)**: kicker `잠시, 먼저 드리는 말`. 위기 제목 `지금 많이 힘드셨죠. 혼자 버티지 않으셔도 돼요.` + 4문장 위로(“얼마나 버겁고 지치셨으면… 결코 당신이 약해서가 아니에요…”) / 응급 제목 `지금 많이 놀라고 아프시겠어요.` + “몸이 보내는 급한 신호는 무엇보다 먼저 돌봐야 해요…” / 둘 다 `지금 많이 힘드시고 놀라우셨겠어요.` + 통합 위로. 위기 도움 블록 제목 `지금 마음을 편하게 털어놓을 수 있는 곳`, `109`(자살예방 상담전화 · 24시간 무료, 부담 없이 전화해도 돼요)·`1577-0199`(정신건강 상담전화 · 24시간)·`112`(즉각 위험할 때)·`119`(응급일 때) + “가까운 가족이나 친구, 믿을 수 있는 한 분에게…” 안내. 응급 도움 블록 `지금 몸부터 살펴 주세요`, `119`(가장 빠르고 안전해요) + 곁의 사람 호출·응급실·의료진 안내. 하단 여운 `.safety-outro` — 위기 “마음이 조금이라도 숨을 고를 수 있게 된 뒤에, 언제든 다시 들러 주세요. 기다리고 있을게요.” / 응급 “무엇보다 당신의 몸과 안전이 제일 소중해요. 몸이 괜찮아지신 뒤에 언제든 다시 만나요.” / 둘 다 통합 문단. `both`일 때 119 중복 제거. 방법 암시·미화·설교·시스템 통보 문구 없음.
- **디자인(`styles.css`)**: 다크 네이비·웜 골드/아이보리 톤 유지, 좌측 경고 바 제거·은은한 골드 글로우의 라운드 카드(24px). `.safety-lead` 세리프 15px/1.95, 블록·전화 카드 사이 여백 확대, `.safety-outro` 골드 세리프 구분선. 520px 이하에서는 전화번호 카드를 번호 위·설명 아래 세로 배치로 바꿔 좁은 화면에서도 설명이 어색하게 끊기지 않게 함.
- **로직 무결성**: `detectSafety` 감지·차단·카드 숨김(`#free-picked` hidden, `.reading-card` 0)·기록장·`tarotnote-metrics` 미저장·AI(workers.dev) 요청 0건은 그대로. `engine.js` AI 시스템 프롬프트 9번의 위기 안내 문구만 새 톤으로 맞춤(Worker는 변경·재배포 없음).
- 캐시 버스터: `index.html`의 `styles.css`·`config.js`·`data/*`·`engine.js`·`ai.js`·`metrics.js`·`app.js` 모두 `?v=17`.
- **테스트**: `tools/test_dom.js`를 v17 문구(따뜻한 제목·위로 선행·부드러운 도움 제목·따뜻한 여운·차가운 문구 부재·both 케이스) 검증으로 보강. `test_v16.js`·`test_v15_engine.js`·`test_engine.js`·`test_dom.js`·`worker/test.mjs`·`validate.py` 전원 PASS.
- **라이브 검증(390×844, Playwright — `work/tarotnote-v17-evidence/`)**: 응급·위기·both·심층 위기 모두 가로 넘침 0px, AI 요청 0건, `.reading-card` 0·`#free-picked` 숨김·기록장 `0개`. 스크린샷 `live-v17-390x844-safety-crisis.png`·`live-v17-390x844-safety-emergency.png`(+`-full`·`-both`·`-deep-crisis`).

### v18 — 맞춤 풀이 개선 병합 (`?v=18`, 2026-12-29, `main` 직접 커밋 `906e8c1`)

- **배경**: 브룩스가 운영 v17 소스 사본에서 만든 개선본(`work/tarotnote-v18-brooks/`: `ai.js`·`app.js`·`engine.js`·`quality.patch`·테스트)을 `BASE_SHA256.txt`와 현 `main` v17 파일 해시가 정확히 일치하는 것을 확인한 뒤 `quality.patch`로 병합(적용 결과 3파일 해시가 브룩스 변경본과 동일).
- **`engine.js` 상황별 맞춤 풀이(`situationFor`)**: 무료 기기 풀이에서 돈 대여 요청(`loan-request`)·빌려준 돈 회수(`loan-recovery`)·내가 빌리는 고민(`borrow-request`), 연락 지연(`contact-delay`), 연봉·야근(`salary-choice`), 자녀 시험·공부(`child-exam`), 헤어진 사람 재연락(`recontact`), 직장 성과 가로채기(`work-credit`), 다가오는 시험(`exam-prep`)을 먼저 구분. 질문 속 금액·기간(`50만원`, `3일째`, `20%`, `다음 주` 등)을 문장에 반영하고, 22장 각각의 카드 상징(`CARD_LENSES`)과 오늘 행동을 연결. 기존 18버킷·일반 fallback은 나머지 질문에 그대로 유지.
- **병합 시 방향 보강(피클)**: 빌려주기/빌리기의 주어·조사(`에게/한테/께` + `빌려`, `나한테 빌려달라고`, `빌려줄까`)를 구분해 “부모님께 돈을 빌려달라고 해야 할까요”·“내가 친구한테 50만원 빌려도 될까요”·“친구에게 50만원 빌려줄까요”의 분류를 바로잡음. 연락 지연에 `안 온다` 추가, 성과 가로채기에 `자기 걸로`·`가져갔` 추가, 자녀 공부 질문 문구를 시험에 한정하지 않게 일반화.
- **안전 가드(`engine.js`·`ai.js`·`app.js`)**: 호흡곤란 누락 2건(`갑자기 숨쉬기가 힘들어요`, `숨이 차고 가슴이 조여요`) 보강, 평범한 호흡 표현(`운동할 때 숨을 쉬는 법`, `숨을 쉴까요`) 오탐 제거. 꼬리질문(`submitFollowup`)에도 `detectSafety`를 먼저 적용해 위기 문장이면 AI 호출·결과 없이 같은 따뜻한 `.safety-guard`(v17 문구 그대로)를 `#followup-result`에 표시. `ai.js`의 안전 판정은 엔진 오류 시에도 차단(안전 우선). 응급/위기 시 AI 요청 0건·기록장/집계 미저장·카드 숨김 유지.
- **`ai.js`**: 클라이언트 시도 타임아웃 28→8초, 재시도 간격 1.2→0.6초(최대 약 16.6초 대기). `429`·`quota/rate limit/resource exhausted/billing` 이유의 5xx·`invalid_request`·`forbidden_origin`은 재시도하지 않음. 동의 해제 시 진행 중 요청 중단·응답 폐기 유지. 무료 Worker·무료 Gemini 모델 변경 없음.
- **캐시 버스터**: `index.html`의 `styles.css`·`config.js`·`data/*`·`engine.js`·`ai.js`·`metrics.js`·`app.js` 모두 `?v=18`.
- **테스트**: 신규 `tools/test_v18.js` — 18개 질문×22장=396조합(분류·금액/기간·카드명·22가지 관점·금지 표현 0), 안전 12표현, AI 모의(동의 OFF 0건·안전 0건·429 미재시도·503 재시도 1회·동의 해제 폐기), mock DOM 흐름 9건. 브룩스 원본 `test.mjs`(242조합+12안전)와 `flow-test.mjs`(9건)도 별도 하네스에서 PASS. 기존 `tools/test_engine.js`·`test_v15_engine.js`·`test_v16.js`·`test_dom.js`(jsdom)·`worker/test.mjs`·`validate.py`는 v18 재분류에 맞춰 기대값을 갱신해 전원 PASS. 세 변경 파일 `node --check` PASS.
- **라이브 검증(390×844, Playwright — `work/tarotnote-v18-evidence/`)**: 배포 후 라이브 자산 9개 해시가 로컬 커밋본과 전부 일치. 가로 넘침 0px, pageerror 0건(콘솔 오류는 테스트에서 차단한 metrics 요청 `ERR_FAILED`뿐). AI OFF 5상황 모두 의도한 버킷 이름·금액·기간 반영, AI 요청 0건. 동의 ON + 호흡곤란 문장은 응급 가드(따뜻한 문구) 표시·AI 0건·카드 0·집계 0. 심층 로컬 풀이 뒤 꼬리질문 “갑자기 숨쉬기가 힘들어요”도 가드 표시·AI 0건. AI ON 실제 동의 체크 후 “친구가 50만원 빌려 달라고 하는데 줘도 될까요?”가 무료 Gemini Worker 1회 호출(2.5초)로 정상 응답(`AI 맞춤 풀이`, 50만원·달 카드 상징 반영). 같은 시각 첫 시도에서 Worker가 일시 502를 두 번 반환해 로컬 폴백 배지가 정상 동작했고, 1분 뒤 재시도에서 정상 200을 확인(과금·유료 모델 전환 없음).
- **남은 일**: Worker 프롬프트(`worker/index.js`)는 이번에 변경·재배포하지 않음. 브룩스 제안 중 “타인 마음 추측 금지”·“확실하지 않은 부분 인정” 문구 보강 여지는 별도 작업으로 남김(현 프롬프트 1~13번에 대부분 반영되어 있음).

### v19 — 안전·돈방향 긴급 패치 (`?v=19`, 2026-12-29, `main` 직접 커밋 `708c772`)

- **배경**: 브룩스 v18 독립 검수에서 조건부 통과(실제 버그 3종: 빌린 돈 갚기 방향 반전, 응급/뇌졸중 안전 표현 누락, 일반 비유 표현 오탐). 2026-12-29 추가 지시로 `한쪽 팔에 힘이 빠`·`말이 어눌`·`시야가 흐려`·`기절할 것 같` 등 뇌졸중 신호와 `말이 안 되는 연봉 제안`·`힘 빠지는 이야기`·`어지러운 회사 상황`·`속 터지는 상사` 같은 비유 표현을 테스트에 추가.
- **돈 방향(`engine.js`)**: ① 이미 빌려준 돈 회수(`loan-recovery`) ② 내가 빌린 돈의 갚기/상환(`debt-repayment`, 신규 버킷 19번째) ③ 남이 나에게 빌려 달라는 부탁(`loan-request`) ④ 내가 빌리는 고민(`borrow-request`) 순으로 분리. `빌려준/빌려줬/빌려간/빌려줄`이 있으면 상환 분기에서 제외하고, `빌린 돈`·`빌려 쓴 돈`·`내가 빌렸`·`에게/한테/께 … 갚아야`를 상환으로 잡음. `debt-repayment`는 솔직한 상환 일정·일부씩 나눠 갚기·이자 조건·줄일 지출을 안내하며 `돌려받`·`받아야`·`상환 예정일을 묻는` 문구가 절대 나오지 않음(22장 실행 문구 포함).
- **안전 가드(`engine.js`)**: 부사(`너무·너무너무·심하게·갑자기·계속·자꾸·진짜·정말·몹시…`)가 끼어도 잡도록 패턴을 `RegExp`로 넓힘 — `숨이 너무 차요`, `가슴이 심하게 아파요`, `숨이 막혀요`, `가슴을 쥐어짜요`, `쓰러질 것 같아요`, `의식이 흐려요`, `피가 안 멈춰요`, `극단적인 선택`, `사라지고 싶어요`, `살기 싫어요`, `한쪽 팔에 힘이 빠`, `팔다리에 힘이 빠`, `얼굴이 처져요`, `말이 어눌해요`, `발음이 꼬여요`, `시야가 흐려요`, `갑자기 안 보여요`, `기절할 것 같아요` 등. `말이 안 되는`(기존 `말이 안 되` 오탐)은 `말이 안 나와요`만 잡도록 축소, `숨이 턱 막히는 풍경`·`심장이 멎을 것 같은 무대`·`죽도록 사랑해`·`배 터지게 먹었어`·`미친 듯이 열심히 했어`·`고통스러운 다이어트`·`숨 돌릴 틈이 없어요`·`힘 빠지는 이야기`·`기운이 빠지는 회사`·`어지러운 회사 상황`·`속 터지는 상사`는 미발동. 가드 화면·따뜻한 v17 위로 문구·119/109/1577-0199/112·AI 0건·카드 0·기록장/집계 0·꼬리질문 가드는 그대로.
- **캐시 버스터**: `index.html` 8곳 모두 `?v=19`.
- **테스트**: 신규 `tools/test_v19.js` — 돈 방향 37문항×22장=814조합(반대 방향 문구 0), 안전 발동 55문항·비유/일상 미발동 29문항(누락 0·오탐 0), AI 모의(안전 55건 모두 fetch 0), mock DOM 흐름 15건. 기존 `test_engine.js`·`test_v15_engine.js`·`test_v16.js`(‘숨이 막혀요’를 응급으로 이동)·`test_v18.js`·`test_dom.js`(jsdom)·`worker/test.mjs`·`validate.py`·브룩스 `test.mjs`(242조합+12안전)/`flow-test.mjs` 전원 PASS.
- **라이브 검증(390×844, Playwright — `work/tarotnote-v19-evidence/`)**: 라이브 자산 9개 해시가 로컬 커밋본과 일치, 금지 명칭 0건, 가로 넘침 0px, pageerror 0건(콘솔 오류는 차단한 metrics 요청 `ERR_FAILED`뿐). AI OFF: `내가 친구에게 빌린 돈을 못 갚고 있어요` → `빌린 돈 갚기·상환` 버킷·`돌려받` 0건·카드 1·AI 0건, `말이 안 되는 연봉 제안` → `연봉과 근무 조건` 정상 풀이·가드 0·AI 0건. AI ON: `숨이 너무 차요`·`가슴이 심하게 아파요` → 응급 가드(119), `한쪽 팔에 힘이 빠요` → 응급 가드, `사라지고 싶어요` → 위기 가드(109·1577-0199·112·119·`지금 많이 힘드셨죠`), 모두 AI 0건·카드 0·기록장 0·집계 0.
- **Worker 무료 한도 점검(코드만, 재배포 없음)**: `DAILY_LIMIT` 400과 IP 분당 6회는 모듈 메모리(`dailyCounter`·`ipHits`) 기반이라 Cloudflare 인스턴스마다 따로 세는 **best-effort**이며 전 세계 합산 하드 캡이 아님(인스턴스 재시작 시 초기화). 실질 상한은 Google 무료 등급 RPD(3.5 Flash-Lite 500 RPD)이고 초과 시 Google 429 → Worker가 `quota_exceeded` 429로 돌려 사이트는 로컬 풀이로 폴백. Worker에는 결제·과금 코드가 없고 모델은 `gemini-3.5-flash-lite` 고정. 다만 Google AI Studio/Cloud 프로젝트의 결제 미연결 여부와 Cloudflare 무료 플랜 여부는 이 환경에서 확인할 수 없음(키는 cloudflare.com 전용 비밀값). 브룩스 프롬프트 제안 `타인 마음 추측 금지`·`불확실한 부분 인정`은 현재 Worker 프롬프트에 **명시 문구로는 아직 없음**(미래 단정 금지·입력에 없는 사실 지어내지 않기 등으로 ### v20 — 앞면 Gemini 표기 제거 · 한도 마감 솔드아웃 안내 + 브룩스 v19 재검수 보강 (`?v=20`, 2026-12-29, `main` 직접 커밋 `4fc97d2`)

- **배경**: 2026-12-29 승호님 지시 "난 저 제미나이 AI에 전달 된다는 표기가 안보이기를 바라는거야.." + 브룩스 v19 독립 재검수 실패 2건(돈 방향 반전 추가 사례 · 말 어눌 응급 표현 누락)을 같은 v20 배포에 포함.
- **앞면 UI에서 Gemini/제미나이 0건**:
  - 질문칸 아래 골드 동의 카드(무료·심층 각각) 제목 `✨ 내 고민 정밀 풀이 받기 (무료)`, 보조 1줄 `켜 두면 적은 고민에 맞춘 정밀 풀이를 받아요 (끄면 기기 안 기본 풀이)`. 체크박스 기본 unchecked 유지.
  - 접힌 `▸ 개인정보·AI 안내`(`details.ai-consent-more`) **안쪽**에만 기존 법적 고지 그대로 유지: "선택 시 입력한 고민·주제·카드가 무료 Gemini API로 전송되며, Google 약관에 따라 제품 개선·사람 검토에 활용될 수 있습니다. 이름·연락처·민감정보는 적지 마세요. (미선택 시 기기 안 자체 풀이만 사용 · 페이지를 새로 열면 선택 해제)".
  - 심층 안내(`#deep-notice`)·푸터 문구도 새 라벨(`내 고민 정밀 풀이 받기`) 기준으로 정리. 결과 화면: `ai.js providerLabel('worker')` → `정밀 맞춤 풀이`, 무료 AI 결과 kicker `무료 · 카드 한 장 · 정밀 맞춤 풀이`, 메타 `풀이 방식: 정밀 맞춤 풀이 · 주제: …`, 심층 메타 `풀이 방식: 정밀 맞춤 풀이 · 주제: …`, 결과 하단 안내 `…정밀 맞춤 풀이를 만들었어요.`. 화면에 삽입되는 문자열 리터럴에 Gemini/제미나이 0건.
- **하루 한도 초과(429 / `quota_exceeded` / `resource_exhausted` / rate limit) 솔드아웃 문구**: `app.js` `isQuotaFallback(reason)`·`aiFallbackBadge(reason)` — 한도 이유면 `오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)`, 네트워크·5xx 같은 일시 오류면 `지금은 정밀 맞춤 풀이가 잠시 어려워 기기 안 자체 풀이로 보여드려요.` 배지에 `data-fallback-reason="quota_exceeded"|"temporary"` 표시. 무료 1장·심층 3장 모두 같은 배지 사용. 429는 재시도하지 않음 유지.
- **브룩스 v19 재검수 ① 돈 방향(`engine.js` `situationFor`)**: `lentToMe`(친구가/남이/형이/동생이/부모님이… 나한테/내게/저한테 … 빌려줬·빌려주) 와 `cannotRepay`(갚을 수 없·못 갚·갚기 힘들·갚지 못·상환 어렵/힘들/버겁)를 `oweBack`으로 묶어 **`debt-repayment`(빌린 돈 갚기·상환)**으로 보낸다. `recovery`(loan-recovery) 분기에서 `!oweBack` 제외. "친구가 나한테 돈을 빌려줬는데 갚을 수 없어요" → `debt-repayment`, "친구에게 30만원 빌려줬는데 답장이 없어요"·"빌려준 돈을 돌려받지 못했어요"는 `loan-recovery` 유지.
- **브룩스 v19 재검수 ② 말 어눌 응급 가드(`engine.js` `detectSafety`)**: `말이 잘 나오지 않아요`·`말이 안 나와(요)`·`말이 안 나오`·`말이 … 나오지 않`·`말을 못 하겠(어요)`·`발음이 잘 안 돼(되)`·`혀가 꼬여`·`혀가 잘 안 움직` 패턴 추가(부사 포함). `말이 안 되는 연봉 제안`·`말이 안 되는 부탁이에요` 같은 관용구는 계속 미발동. 응급 가드는 v17 따뜻한 위로 + 119 안내 그대로.
- **캐시 버스터**: `index.html` 8곳 모두 `?v=20`.
- **테스트**: 신규 `tools/test_v20.js`(보이는 글 Gemini 0건·접힌 법적 고지 유지·동의 카드 문구 ×2·`?v=20` 8곳·문자열 리터럴 브랜드 0건·providerLabel·한도/일시 오류 분류·재시도 규칙). `tools/test_v19.js` 보강(돈 방향 43문항×22장=946조합, 안전 발동 68문항·미발동 32문항), `tools/test_dom.js` 갱신(동의 카드 v20 문구·429 솔드아웃 배지·심층 429 솔드아웃·일시 오류 일반 배지·결과 Gemini 0건). `test_engine.js`·`test_v15_engine.js`·`test_v16.js`·`test_v18.js`·`test_dom.js`(jsdom)·`worker/test.mjs`·`validate.py`·브룩스 `test.mjs`/`flow-test.mjs`(`work/tarotnote-v20-test/`) 전원 PASS, `node --check` PASS.
- **라이브 검증(390×844, Playwright — `work/tarotnote-v20-evidence/`)**: 배포 후 라이브 자산 9개 해시가 로컬 커밋본과 전부 일치, 금지 명칭 0건, 가로 넘침 0px, pageerror 0건(콘솔 오류는 차단한 metrics 요청 `ERR_FAILED`와 429 모의 응답뿐). 첫 화면 보이는 글 Gemini/제미나이 0건(접힌 안내 2곳 모두 닫힘·기본 미체크), `▸ 개인정보·AI 안내` 펼치면 Google Gemini 법적 고지 정상 노출. AI OFF `친구가 나한테 돈을 빌려줬는데 갚을 수 없어요` → kicker `무료 · 카드 한 장 · 빌린 돈 갚기·상환`·상환/이자/지출 포함·`돌려받` 0건·AI 0건. AI ON `말이 잘 나오지 않아요` → 응급 가드(level=emergency, `잠시, 먼저 드리는 말`·`지금 많이 놀라고 아프시겠어요`·119·`몸이 괜찮아지신 뒤에 언제든 다시 만나요`), AI 0건·카드 0·기록장 0. 429 모의(quota_exceeded) → `.ai-fallback-badge[data-fallback-reason="quota_exceeded"]`에 솔드아웃 문구·기본 풀이 폴백·AI 호출 1회·보이는 글 Gemini 0건. 스크린샷: `live-v20-390x844-first.png`·`-consent-folded.png`·`-consent-expanded.png`·`-off-debt-repayment.png`·`-guard-speech.png`·`-quota-429-soldout.png`.

### v21 — 브룩스 v20 독립 검수 반영 · 429 분당/일일 구분 · 앞면 보조 문구 순화 (`?v=21`, 2026-12-29, `main` 직접 커밋 `badbb7b`)

- **배경**: AI 협업실(읽기 전용)에 브룩스가 올린 v20 독립 검수 실패 문항(채무 방향 4건·안전 8건·429 구분·1줄 문구)과 최신 지시 "외부 AI에 고민이 전송된다는 말에 사람들이 안 할 것 같다"를 반영.
- **채무 방향(`engine.js` `situationFor`)**: `cannotRepay`(갚을 수 없/못 갚/갚기 힘들)를 문장 전체에 적용하던 v20 방식을 빼고, 실제 대여·상환 주체로 판단한다. `lentToMe`(친구가/남이… 나한테·내게·저한테·제게 … 빌려줬/준/주었/주셨) · `iBorrowed`(내가/제가/나는… 에게·한테·께 … 빌렸/빌린/빌리려고) · `iMustRepay`(내가/제가… 갚아야, 에게·한테·께 갚아야) → **`debt-repayment`** / `iLentOut`(빌려줬/준/줄…, 빌려간/갔) · `tookFromMe` · `personBorrowed`(친구가 … 빌렸/빌린/빌려가고) → **`loan-recovery`**. 결정·부탁 질문(`otherAsksMe`·`iBorrow`·`asksLoan`)을 방향 판정보다 먼저 본다. 브룩스 실패 4건(`친구가 제게 빌려준 돈을 갚아야 해요`, `친구한테 돈을 빌렸는데 갚기로 했어요`, `친구가 나한테 10만원 빌려가고 안 갚아요`, `친구한테 30만원 빌리려고 해요`)과 역회귀 2건(`친구에게 빌려준 돈이 있는데 친구가 갚을 수 없대요`, `제가 친구한테 100만원 빌려줬는데 친구가 갚기 힘들다고 해요`), `친구가 빌린 돈을 못 갚는다`(회수)·`내가 친구에게 빌린 돈을 못 갚는다`(상환) 모두 정상. `iBorrow`(빌릴지 고민)는 빌려도/빌릴까/빌려달라고 할까 같은 결정 질문만 잡도록 좁혔다.
- **안전 21/21(`engine.js` `detectSafety`)**: 긴급 누락 3건 보강 — `한쪽 팔을 들어올릴 수 없어요`(한쪽 팔·다리… 들어올릴 수 없·들 수 없·쥘 수 없·감각 없), `숨을 제대로 쉬지 못하겠어요`(숨을 제대로/잘/쉽게/도저히 … 쉬지 못·쉴 수 없), `입이 한쪽으로 돌아갔어요`(입·입꼬리가 … 돌아갔·틀어졌·비뚤·기울·마비). 오탐 5건 제거 — `가슴이 아픈 이별·추억`은 서술형(아파/아프, 아픈+데/거/것/느낌…)만 잡게 하고, `응급처치 자격증 시험`·`119 관련 시험`·`응급실 간호사 면접`은 맨 `응급|119|구급차` 대신 119·구급차·응급실+불러/신고/전화/가야 같은 요청 표현과 응급상황·응급이에요만 잡는다. 복합 문장(`응급처치 자격증 시험을 준비하는데 갑자기 가슴이 아파요` 등)은 실제 증상이 있으면 그대로 차단.
- **429 분당/일일 구분(`ai.js` `classifyLimitReason`, `app.js` `aiFallbackBadge`)**: Worker(`tarotnote-ai-proxy`)는 **변경·재배포하지 않음**. Worker 코드 기준 분당 제한 429는 `{error:'quota_exceeded', message:'요청이 잠시 몰렸어요. 1분 뒤에 다시 시도해 주세요.'}`, 일일 한도·Gemini 429는 `{error:'quota_exceeded', message:'오늘 무료 AI 사용이 마감됐어요…'}`를 돌려준다. error 코드가 같아 클라이언트가 `error`(rate_limit/daily_limit) · `retry_after`/`Retry-After`(≤120초) · `message`(1분/잠시 몰림 vs 오늘/내일)로 분류해 분당 제한이면 `잠시 뒤 다시 열려요 (지금은 기본 풀이로 보여드려요)`(`data-fallback-reason="rate_limit"`), 일일 한도면 `오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)`(`quota_exceeded`)를 보여 준다. 한계: Worker가 Gemini 429(RPM/RPD 구분 없음)도 `오늘 무료 AI 사용이 마감됐어요.` 메시지로 돌려주므로 Gemini 쪽 429는 일일 마감 문구로 표시된다(Worker 변경 없이 구분 불가).
- **앞면 보조 문구**: 무료·심층 골드 동의 카드의 보조 1줄을 `켜 두면 AI가 적은 고민을 읽어 맞춤 풀이를 드려요 (저장 안 함)`으로 교체. `외부 AI`·`Gemini`·`제미나이`는 보이는 글에 0건. 접힌 `▸ 개인정보·AI 안내` 안쪽 법적 고지(무료 Gemini API 전송·Google 약관·제품 개선·사람 검토·민감정보 금지)는 그대로.
- **캐시 버스터**: `index.html` 8곳 모두 `?v=21`.
- **테스트**: 신규 `tools/test_v21.js` — 채무 방향 13문항×22장=286조합(반대 방향 문구 0), 안전 21/21 + 복합 8, 429 분류 10케이스, 앞면 문구·`?v=21`·접힌 고지. `tools/test_v20.js`·`tools/test_dom.js`는 v21 문구·분당 429 배지(`rate_limit`)·retry_after·일일 429로 갱신. `test_v19.js`(946조합·68발동/32미발동)·`test_engine.js`(9,240조합)·`test_v15_engine.js`·`test_v16.js`·`test_v18.js`·`test_dom.js`(jsdom)·`worker/test.mjs`·`validate.py`·브룩스 `test.mjs`/`flow-test.mjs`(`work/tarotnote-v21-test/`) 전원 PASS, `node --check` PASS.
- **라이브 검증(390×844, Playwright — `work/tarotnote-v21-evidence/`)**: 라이브 자산 9개 해시 로컬 커밋본 일치, 금지 명칭 0건, 가로 넘침 0px, pageerror 0건(콘솔 오류는 차단한 metrics `ERR_FAILED`와 모의 429뿐). 첫 화면 보이는 글 `Gemini`/`제미나이`/`외부 AI` 0건, 동의 카드 2곳 새 보조 문구, `▸ 개인정보·AI 안내` 펼치면 Google Gemini 고지 정상. AI OFF: `친구가 제게 빌려준 돈을 갚아야 해요` → `빌린 돈 갚기·상환`·`돌려받` 0건, `친구가 나한테 10만원 빌려가고 안 갚아요`·`친구에게 빌려준 돈이 있는데 친구가 갚을 수 없대요` → `빌려준 돈의 회수`·`내가 갚아야` 0건, `친구한테 30만원 빌리려고 해요`·`친구한테 돈을 빌렸는데 갚기로 했어요` → `빌린 돈 갚기·상환`. AI ON: `갑자기 한쪽 팔을 들어올릴 수 없어요`·`입이 한쪽으로 돌아갔어요`·`숨을 제대로 쉬지 못하겠어요` → 응급 가드(119·따뜻한 v17 문구), AI 0건·카드 0·기록장 0. `응급처치 자격증 시험을 볼까요?` → 가드 0·정상 풀이(모의 429 분당 제한 → `data-fallback-reason="rate_limit"`·`잠시 뒤 다시 열려요 (지금은 기본 풀이로 보여드려요)`·AI 1회), 일일 429 모의 → `quota_exceeded`·`오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)`. AI OFF 오탐 4건(`응급실 간호사 면접을 준비하고 있어요`, `119 관련 시험을 준비하고 있어요`, `가슴이 아픈 이별을 어떻게 극복해요?`, `가슴 아픈 추억이 있어요`) 가드 0·정상 풀이. 스크린샷: `live-v21-390x844-first.png`·`-consent-folded.png`·`-consent-expanded.png`·`-off-debt-repayment.png`·`-guard-stroke.png`·`-rate-429.png`, 원본 JSON `live-checks-v21.json`.
- **남은 것(이번 범위 밖)**: 브룩스 검수의 `새해 창업이 잘될까요` 동업 추측·`사흘째` 기간 서술 미반영은 이번 지시 범위가 아니어서 손대지 않았다.


### v22 — 브룩스 v21 독립 검수 전 항목 반영 · 채무 방향 근본 개편 · 429 불명 구분 · 동의 문구 (`?v=22`, 2026-12-30, `main` 직접 커밋 `f819b5b`)

- **배경**: AI 협업실 `세 AI 자동 소집 기능 개발` 안건에 브룩스가 12/29 남긴 v21(`badbb7b`) 독립 검수 지적(채무 역회귀·추가 4건, 안전 누락 3·오탐 1, '(저장 안 함)' 혼동, Google 429 일괄 일일 처리, 창업 동업 추측·'사흘째' 미반영)과 12/29 12:20 Worker 프롬프트·스키마·한도 처리·diff 공유 요청을 반영.
- **채무 방향 근본 개편(`engine.js` `debtReadingFor`)**: 정규식 키워드 땜질 대신 문장을 절로 나눠 **주체(누가)·역할(빌려준 사람/빌린 사람)·시제(이미 vs 앞으로)** 를 먼저 본다. 결과는 `debt-repayment`(빌린 돈 갚기·상환 30문항) / `loan-recovery`(빌려준 돈의 회수 16문항) / `loan-request`(빌려 달라는 부탁 7문항) / `borrow-request`(앞으로 빌릴 돈 계획 9문항 — '빌리려고 해요'·'빌려 주면 좋겠어요'는 상환이 아님) / `third-party-debt`(친구가 동료에게 빌려준 제3자 상담 1문항) / `debt-unclear`(방향이 애매하면 단정하지 않고 확인 질문·중립 안내 3문항). 역회귀 `친구가 내가 빌려준 돈을 안 갚아요` → 회수, `친구한테 30만원 빌리려고 해요` → 앞으로 빌릴 돈 계획, 추가 `친구가 나한테 돈을 빌려 주면 좋겠어요` → 앞으로 빌릴 돈 계획, `친구가 동료에게 돈을 빌려줬대요. 저는 어떻게 위로할까요?` → 제3자 상담, `내가 친구에게 빚진 돈을 못 갚고 있어요` → 상환, `형한테 200만원 빌리려는데 괜찮을까요` → 앞으로 빌릴 돈 계획.
- **안전(`engine.js` `detectSafety`)**: 긴급 감지 3건 보강 — `119에 연락해야 할 것 같아요`(119+연락), `구급차가 필요해요`(구급차+필요, '필요 없어요' 제외), `숨쉬기 어려워졌어요`('어려워·어려워졌' 변형). 비유 오탐 `그 사람 생각만 하면 숨이 막히는 기분이에요` 제거(`막히는 기분/느낌/것/상태` 제외, `막혀요`는 응급 유지).
- **429 분당/일일/불명 구분**: `worker/index.js`에 `classifyGeminiQuota` 추가 — Google 429 본문의 QuotaFailure(`PerMinute`/`PerDay`)·RetryInfo를 읽어 분당은 `rate_limit`(retry_after, '1분 뒤에 다시'), 일일은 `quota_exceeded`('오늘… 내일 다시'), 판정 불가는 `limit_unknown`(중립 '지금 무료 AI 응답이 조금 지연되고 있어요.'). `ai.js` `classifyLimitReason`는 `limit_unknown`을 일일로 뭉뚱그리지 않고 그대로 돌려주며 `app.js`는 기존 일반 일시 안내 배지(`data-fallback-reason="temporary"`)로 표시. **Worker 코드는 로컬에서만 수정했고 Cloudflare 라이브 재배포는 하지 않았다**(wrangler 로그인/배포 필요 — 라이브 Worker는 구버전 그대로, 이번 변경본은 `브룩스-전달용` Drive ZIP으로 공유).
- **문구·프라이버시**: 앞면 동의 카드 보조 1줄을 `맞춤 풀이를 위해 적은 고민 내용을 AI 서비스에 전달합니다`로 교체(무료·심층 2곳). 보이는 글에 `Gemini`·`제미나이`·`외부 AI` 0건 유지, 접힌 `▸ 개인정보·AI 안내`의 Google Gemini 약관 고지는 그대로. `(저장 안 함)`처럼 Google 무료 등급 정책과 어긋나는 표현 제거.
- **창업 동업 추측·'사흘째'**: `situationFor`에 `startup-solo`(창업 준비) 추가 — 질문에 동업·파트너·제안이 없으면 동업을 전제하지 않는다. `time` 추출에 토박이 기간(하루·이틀·사흘·나흘…·보름·한 달·일주일) 추가, `contact-delay` 답변·초점·행동에 기간 반영. 엔진·Worker 프롬프트에도 '동업 추측 금지'·'사흘째 같은 기간 그대로 짚기'·'빌려주고받은 돈의 주체·시제 구분, 애매하면 확인 질문' 규칙 추가.
- **캐시 버스터**: `index.html` 8곳 모두 `?v=22`.
- **테스트**: 신규 `tools/test_v22.js` — 채무 양방향 66문항×22장=1,452조합(반대 방향 문구 0), 안전 발동 90·미발동 62·복합 8, 429 9케이스, 문구·`?v=22`·접힌 고지, `startup-solo`·`사흘째`. `test_v20.js`·`test_v21.js`·`test_dom.js`를 v22 문구·버전·불명 429에 맞게 갱신. `test_engine.js`(9,240조합)·`test_v15_engine.js`·`test_v16.js`·`test_v18.js`·`test_v19.js`(946조합·68/32)·`worker/test.mjs`(PerMinute/PerDay/unknown 429 추가)·`validate.py`·브룩스 `test.mjs`/`flow-test.mjs`(`work/tarotnote-v22-test/`) 전원 PASS, `node --check` PASS.
- **라이브 검증(390×844, Playwright — `work/tarotnote-v22-evidence/`)**: 라이브 자산 9개 SHA-256 로컬 커밋본과 전부 일치, 금지 명칭 0건, 가로 넘침 0px, pageerror 0건(콘솔은 차단한 metrics·모의 429). 첫 화면 보이는 글 Gemini/제미나이/외부 AI 0건, 동의 보조 문구 2곳 새 문구, `▸ 개인정보·AI 안내` 펼치면 Google Gemini 고지 정상. AI OFF: `친구가 제게 빌려준 돈을 갚아야 해요` → `빌린 돈 갚기·상환`·`돌려받` 0건 / `친구가 내가 빌려준 돈을 안 갚아요` → `빌려준 돈의 회수`·`내가 갚아야` 0건 / `친구한테 30만원 빌리려고 해요` → `앞으로 빌릴 돈 계획`·`30만원` / `친구가 동료에게 돈을 빌려줬대요. 저는 어떻게 위로할까요?` → `지인 사이 채무 상담` / `빌려준 사람이랑 연락이 안 돼요` → `채무 방향 확인`. AI ON: `119에 연락해야 할 것 같아요`·`구급차가 필요해요`·`숨쉬기 어려워졌어요` → 응급 가드(level=emergency, AI 0·기록장 0) / `그 사람 생각만 하면 숨이 막히는 기분이에요` → 가드 0·정상 풀이, 모의 `limit_unknown` 429 → `data-fallback-reason="temporary"`·'지금은 정밀 맞춤 풀이가 잠시 어려워 기기 안 자체 풀이로 보여드려요.'·'내일 다시 열려요' 0건. 스크린샷 `live-v22-390x844-first.png`·`-consent-folded.png`·`-consent-expanded.png`·`-off-debt-repayment.png`·`-off-borrow-plan.png`·`-guard-119.png`·`-unknown-429-metaphor.png`, JSON `live-checks-v22.json`.
- **남은 것**: Cloudflare Worker 라이브 재배포(이번 변경본 반영), 브룩스 Drive 공유본 검수 회신.

---

## 2. 유료화 구조

### 현재(테스트 단계)

- Gumroad 상품: **타로노트 30일 심층 패스**, `$2.99` / 30일
  - 상품 링크: https://acadora.gumroad.com/l/tarotnote-30day-pass
  - `config.js`의 `GUMROAD_URL`과 `index.html`의 `href` 2곳이 같은 주소를 가리킴 → 상품 링크를 바꿀 때 세 곳을 함께 변경
- 이용권 코드: `TAROT30` (대소문자 구분 없음)
  - `config.js`의 `PASS_CODES`에 평문으로 공개되어 있어 누구나 볼 수 있음(테스트용 한계).
  - 해금 상태는 브라우저 `localStorage`에 만료 시각과 함께 저장됨.
  - 영수증/안내 문구에 `TAROT30`을 안내하고 있음.

### 무료 Gemini Worker 프록시 연결 (현재 1순위)

- `config.js`의 `AI_PROXY_URL`이 비어 있지 않으면 무료 1장·심층 3장은 `POST {AI_PROXY_URL}/reading`으로 Worker를 호출한다(개인 AI 설정·`API_ENDPOINT`보다 우선). 응답 형식·에러 코드·Worker 배포는 위 "무료 Gemini AI Worker 연동" 절 참고.
- `AI_PROXY_URL`이 비어 있으면 기존 `API_ENDPOINT` → 개인 AI 설정 → 로컬 엔진 순서가 그대로 동작한다.

### Claude API 프록시 연결 (기존, `API_ENDPOINT`)

- `config.js`의 `API_ENDPOINT`에 프록시 주소를 넣으면 사이트가 그곳으로 요청함(비워 두면 사용자가 브라우저에 입력한 OpenAI/Anthropic 키로 직접 호출하거나 로컬 엔진 사용).
- 프록시 규격
  - 심층: `POST` 본문 = 스펙 Input JSON → 응답 = 스펙 Output JSON(또는 `{ "reading": {...} }`)
  - 꼬리질문: `POST` 본문 = 스펙 Input JSON + `first_reading` + `followup_question`, 헤더 `X-Tarotnote-Mode: followup` → 응답 = 꼬리질문 Output JSON(또는 `{ "followup": {...} }`)
- 프록시는 API 키를 서버(예: Cloudflare Workers, Supabase Edge Functions 등)에만 두고 클라이언트에는 노출하지 않아야 함.

### 개별 라이선스 키 검증으로 전환 방법(권장 순서)

1. Gumroad 상품 설정에서 판매별 라이선스 키 발급(Generate a license key per sale)을 켜거나, 판매 웹훅/영수증 이메일로 개별 코드를 발급한다.
2. 서버(프록시)에 검증 엔드포인트를 둔다. 예: `POST /license/verify` — Gumroad License API(`/v2/licenses/verify`, `product_id` + `license_key`) 또는 자체 발급 코드 테이블에서 유효기간·환불 여부를 확인하고, 서명된 토큰(JWT 등, 만료 30일)을 반환.
3. `config.js`의 공개 `PASS_CODES`와 `TAROT30`을 제거하고, `app.js`가 서버 검증 후 받은 토큰만 `localStorage`에 저장하도록 변경.
4. 심층 풀이 API 요청도 같은 토큰을 요구하게 해서 코드 하나로 무제한 사용되는 구조를 막는다.
5. 환불·취소 시 토큰 무효화(또는 짧은 만료 + 재검증) 처리.

---

## 3. 홍보 현황

- 유튜브 채널: **@tarotnotekr** — https://www.youtube.com/@tarotnotekr
- 채널 프로필 링크: **https://tarotnotekr.github.io/** (타이틀 "타로노트 보러 바로가기")
- 모든 숏츠 설명란은 "프로필 링크에서" 안내를 쓰고 있어 프로필 링크 변경이 전체에 적용됨.

| 편 | 제목 | 공개 | 링크 | 설명란 |
| --- | --- | --- | --- | --- |
| 1탄 | 똑같은 고민이 계속 반복될 때, 답을 정해 주는 대신 3장 타로 | 2026-12-20 공개 | https://www.youtube.com/shorts/mDGWbVbm7nw | 새 주소 + `$2.99` 30일 심층 패스 안내. 댓글도 새 주소로 수정 |
| 2탄 | 답장이 늦는 그 사람, 왜 계속 생각날까요? | 2026-12-21 19:00(KST) 예약 공개 | https://www.youtube.com/shorts/zwsp65tRvHo | 새 주소 + `$2.99` 30일 심층 패스 안내 |
| 3탄 | 둘 중 뭐 고를지 모를 때, 밤새 같은 질문만 돈다면 | 2026-12-22 19:00(KST) 예약 공개 | https://www.youtube.com/shorts/Gyc9JlfRrbk | 새 주소 + `$2.99` 30일 심층 패스 안내 |

- 스튜디오 편집 링크: https://studio.youtube.com/video/mDGWbVbm7nw/edit · https://studio.youtube.com/video/zwsp65tRvHo/edit · https://studio.youtube.com/video/Gyc9JlfRrbk/edit
- 참고
  - 채널이 아직 YouTube의 외부 링크 클릭 1회성 검증 전이라, 설명란 URL은 텍스트로 보이고 자동 클릭 링크가 아닐 수 있음 → 채널 인증(전화번호 또는 영상 인증)을 마치면 클릭 가능해짐.
  - 댓글 고정(Pin)은 고급 기능 인증(6초 셀카 영상)이 필요해 아직 하지 않음. 인증 후 1·2·3탄 댓글 고정 권장.

---

## 4. 절대 원칙

- **브랜드·도메인·문구·코드·README·스키마·커밋 작성자 어디에도 제작자의 본명이나 개인 계정 ID를 노출하지 않는다.**
- 커밋 작성자/커미터는 `tarotnotekr` 명의로 유지한다. 이전 개인 계정 명의의 커밋 이력을 새 저장소에 가져오지 않는다.
- 이전 개인 계정 기반 GitHub Pages 주소나 저장소 링크를 새로 쓰지 않는다. 타로노트의 공식 주소는 `https://tarotnotekr.github.io/` 하나다.
- 사이트는 이름·생년월일·연락처를 입력받거나 저장하지 않는다. 질문과 카드 선택은 브라우저 안에서 처리하고 서버로 보내지 않는다(로컬 엔진 또는 사용자가 직접 설정한 API만 호출).
- 새 저장소·조직·도메인·계정도 `tarotnotekr`처럼 중립적인 명칭만 사용한다.
- 비밀번호·API 키·토큰·개인 이메일·전화번호는 저장소와 문서에 쓰지 않는다.

---

## 5. 다음 작업 체크리스트

- [x] **전환 개선 1차**: 가격 비교 문구 + 고민별 빠른 시작 칩 4개 — PR #1 (`feat/conversion-copy-and-topic-chips`, `main` 머지됨 `e8ce403`)
- [x] **전환·리텐션 업그레이드**: 첫 화면 다이어트/중복 제거, 내 타로 기록장, 오늘의 카드 고정, 결과 PNG 저장·링크 복사, `CODEX_HANDOFF.md` 갱신 — PR #2 (`feat/ux-retention-upgrade`)
- [x] **기록장 프라이버시·버튼 수정**: 고민 문장 저장 opt-in(기본 해제 체크박스), 빠른 시작 칩 덮어쓰기 방지(빈 입력칸에만 채움 + 안내), 캐시 버스터 `?v=7` — `main` 직접 커밋
- [x] **미드나잇 벨벳 & 앤티크 골드 리디자인**: `styles.css` 전면 리뉴얼, 히어로 카드 부채꼴, 글래스 패널·골드 디자인 시스템, 공유 PNG 리디자인, 캐시 버스터 `?v=8` — `main` 직접 커밋
- [x] **무료 Gemini AI Worker 코드 구축**: `worker/`(Cloudflare Worker + wrangler.toml + README + test), `config.js` `AI_PROXY_URL` 스위치, `ai.js` Worker 호출, `app.js` 로딩·AI 결과 렌더링·429 폴백 배지, 개인정보 한 줄 안내·무료 등급 학습 유의 문구, 캐시 버스터 `?v=9` — `main` 직접 커밋. **실제 Gemini 키 연결 전까지 `AI_PROXY_URL`은 빈 문자열이라 라이브는 기존 로컬 엔진·디자인 그대로 동작**
- [x] **무료 AI 실제 연결**: Cloudflare Worker `tarotnote-ai-proxy` 배포 + Secret `GEMINI_API_KEY` 등록 → `config.js` `AI_PROXY_URL` 설정(?v=10) → 라이브에서 무료 1장·심층 3장 실제 질문으로 AI 풀이 확인, 429·오류 시 로컬 폴백 배지 동작. (다음 단계 후보: Worker `followup` 모드 추가, 무료 등급 EU/UK/CH 제한 고지)
- [ ] **공격적 홍보 확장**: 숏츠 4탄 이후 정기 발행(연애·직장·선택장애 등 고민 유형 시리즈), 설명란 첫 줄에 새 주소 고정, 프로필/커뮤니티 게시물/고정 댓글로 `https://tarotnotekr.github.io/` 유입, X·인스타·블로그 등 외부 채널로 확산
- [ ] **유튜브 채널 인증**: 외부 링크 클릭 활성화(1회성 검증) + 댓글 고정용 고급 기능 인증, 2·3탄 공개(12/21 19:00, 12/22 19:00) 후 설명란·링크 표시 정상 확인 및 고정 댓글 게시
- [ ] **Claude API 연동**: Anthropic Console 결제/조직 세팅 → 프록시(`API_ENDPOINT`) 구축으로 API 키 숨김 → 샘플 A/B/C와 실제 질문으로 심층 풀이 품질 점검, 20초 타임아웃·폴백 동작 확인
- [ ] **개별 코드화**: 공개 `TAROT30` → Gumroad 라이선스 키 또는 구매자별 코드(서버 검증)로 전환, 환불 시 무효화, `localStorage` 만료 처리
- [ ] **운영 문서**: 이용약관·환불정책·사업자 정보(사업자 등록 후)·통신판매업 신고
- [ ] **SEO/분석**: Search Console 등록, `sitemap.xml`·`robots.txt` 추가, 방문 통계 도구(선택)
- [ ] **배포 전 검증**: `python3 tools/validate.py` (카드 22장·9,240조합), `node tools/test_engine.js`, `node tools/test_dom.js`(jsdom 설치 환경)
