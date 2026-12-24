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
| `index.html` | 단일 화면. 히어로 카드 부채꼴 비주얼(`.hero-fan` — `images/rws-01/02/17.jpg` 3장, `aria-hidden`), 골드 디바이더(`.hero-divider`), 가격 비교 문구(`.price-compare`), 오늘의 카드(`#daily-draw`·`#daily-result`), 질문 입력, 고민별 빠른 시작 칩 4개(`.quick-chip`), 주제 선택, 무료 1장 풀이, 3장 심층 풀이 게이트(패스 코드 입력 `#gate-code`·Gumroad 버튼 `.gumroad-link` 한 곳), 심층 전송 안내 1곳(`#deep-notice`), 내 타로 기록장(`#journal`), 공유받은 카드 배너(`#shared-banner`), 접이식 AI 연결 설정(`details#ai-settings`, 기본 닫힘), 토스트(`#toast`) |
| `config.js` | 운영 설정. `GUMROAD_URL`, `API_ENDPOINT`, `PASS_PRICE`($2.99), `PASS_DAYS`(30), `PASS_CODES`(`TAROT30`). 이 파일만 고치면 배포본에 반영됨 |
| `app.js` | 화면 동작. 빠른 시작 칩(`syncQuickChips`), 카드 선택, 풀이 표시, `localStorage` 30일 패스 해금·만료, 꼬리질문 1회 제한, AI 설정 저장, 카드 이미지 폴백 SVG, **오늘의 카드**(`dailyCardIdFor`), **기록장**(`addJournal`·`renderJournal`), **공유 PNG/링크**(`buildShareCanvas`·`sharePng`·`shareLink`) |
| `engine.js` | 로컬 풀이 엔진. 22장 상징/관점/패턴/행동 데이터 조합, 프롬프트, JSON 스키마 검증, 금지 표현·개인정보 패턴 필터 |
| `ai.js` | AI 연결(OpenAI / Anthropic Claude / 프록시). 20초 타임아웃, 스키마 검증 실패 시 1회 재생성, 실패 시 로컬 엔진으로 자동 대체 |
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

- 무료 1장: 질문 + 카드 1장 → 관점 1개 + 오늘 해볼 일 1개. 가입 없이, 질문은 서버로 보내지 않음(브라우저 안에서만 처리).
- 3장 심층 풀이(30일 심층 패스): 지금 반복되는 패턴 → 놓친 점 → 다음 행동 + 꼬리질문 1회.

### 전환 개선 1차 (PR #1 · 병합됨, `main` 반영)

- 브랜치 `feat/conversion-copy-and-topic-chips` → `main` 머지 커밋 `e8ce403`.

- **가격 비교 문구**: 히어로의 `.price-compare` — `전화 타로 10분 12,000원, 여기선 한 달 내내 $2.99(약 4,000원대)`. 경쟁사 브랜드명은 쓰지 않는다. `$2.99`는 `.price` 클래스라 `config.js`의 `PASS_PRICE`가 자동 반영되며, 가격을 바꾸면 `(약 4,000원대)` 환산 문구는 수동으로 맞춰야 한다.
- **고민별 빠른 시작 칩 4개**: 무료(`q-free`)·심층(`q-deep`) 질문 입력창 아래에 각각 4개(`연애·재회`, `이직·직장`, `금전`, `펫타로`). `button.quick-chip[data-target][data-key][data-text]` 구조.
  - 클릭: **대상 textarea가 비어 있을 때만** 값을 `data-text`로 채움 → `syncQuickChips()`가 `aria-pressed`·`.is-selected` 갱신 → textarea로 포커스 이동(커서 끝). 이미 적은 글이 있으면 덮어쓰지 않고 `.quick-hint`에 "이미 적으신 고민이 있어 그대로 두었어요. 바꾸려면 지운 뒤 눌러 주세요." 안내만 표시(입력하면 안내 숨김).
  - textarea `input` 이벤트에서 값이 칩 문구와 같을 때만 선택 상태 유지(직접 수정하면 해제). 무료 → 심층 전환 시 값·선택 상태가 그대로 이어진다.
  - CSS `.quick-grid`: 모바일 390px 2×2, 640px 이상 4열. 칩 문구·질문을 바꾸려면 `index.html`의 `data-text`만 수정하면 된다.
  - 기존 `.example-chip` '예시' 칩 줄은 이 4개 칩으로 대체됐다.
- 정적 자원 캐시 쿼리스트링은 `?v=8` (리디자인 이후).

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
```
`tools/test_dom.js`는 위 기능(중복 제거, 기록장 저장·메모·삭제·전체 지우기, 질문 저장 opt-in 기본 해제/체크 시 저장, 빠른 시작 칩 덮어쓰기 방지, 오늘의 카드 고정·새로고침 복원, 공유 링크 복사, AI 설정 기본 닫힘, `?cards=` 공유 배너)을 검증한다.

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

### Claude API 프록시 연결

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
- [ ] **공격적 홍보 확장**: 숏츠 4탄 이후 정기 발행(연애·직장·선택장애 등 고민 유형 시리즈), 설명란 첫 줄에 새 주소 고정, 프로필/커뮤니티 게시물/고정 댓글로 `https://tarotnotekr.github.io/` 유입, X·인스타·블로그 등 외부 채널로 확산
- [ ] **유튜브 채널 인증**: 외부 링크 클릭 활성화(1회성 검증) + 댓글 고정용 고급 기능 인증, 2·3탄 공개(12/21 19:00, 12/22 19:00) 후 설명란·링크 표시 정상 확인 및 고정 댓글 게시
- [ ] **Claude API 연동**: Anthropic Console 결제/조직 세팅 → 프록시(`API_ENDPOINT`) 구축으로 API 키 숨김 → 샘플 A/B/C와 실제 질문으로 심층 풀이 품질 점검, 20초 타임아웃·폴백 동작 확인
- [ ] **개별 코드화**: 공개 `TAROT30` → Gumroad 라이선스 키 또는 구매자별 코드(서버 검증)로 전환, 환불 시 무효화, `localStorage` 만료 처리
- [ ] **운영 문서**: 이용약관·환불정책·사업자 정보(사업자 등록 후)·통신판매업 신고
- [ ] **SEO/분석**: Search Console 등록, `sitemap.xml`·`robots.txt` 추가, 방문 통계 도구(선택)
- [ ] **배포 전 검증**: `python3 tools/validate.py` (카드 22장·9,240조합), `node tools/test_engine.js`, `node tools/test_dom.js`(jsdom 설치 환경)
