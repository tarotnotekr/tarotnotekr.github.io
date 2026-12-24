# 타로노트 무료 AI 중계 서버 (Cloudflare Worker)

타로노트가 **비용 0원**으로 Google Gemini 무료 등급을 쓸 수 있게 해 주는 작은 중계 서버입니다.
API 키는 이 서버(Cloudflare Secret)에만 들어가고, 사이트 코드에는 절대 들어가지 않습니다.

> 다 준비된 순서는 이렇습니다.
> 1. Google AI Studio에서 무료 API 키 받기
> 2. Cloudflare 무료 계정에 이 Worker 올리기 + 키 붙이기
> 3. Worker 주소를 타로노트 `config.js`의 `AI_PROXY_URL`에 넣기
>
> `AI_PROXY_URL`이 비어 있으면 사이트는 지금처럼 기기 안 로컬 엔진으로 동작합니다.

---

## 0. 준비물

- Google 계정 (AI Studio 무료 API 키용)
- Cloudflare 무료 계정 (카드 등록 없이 무료 플랜 사용)
- 브라우저만 있으면 됩니다. 프로그램 설치 없이 대시보드에서 다 할 수 있습니다.

---

## 1. Google AI Studio에서 무료 API 키 받기

1. <https://aistudio.google.com/apikey> 를 엽니다.
2. Google 계정으로 로그인합니다.
3. **Create API key** (또는 **API 키 만들기**) 버튼을 누릅니다.
   - 새 프로젝트를 만들어도 되고, 기본으로 잡힌 프로젝트를 써도 됩니다.
4. `AIza...` 로 시작하는 키가 나오면 **복사**해 둡니다.
5. **결제(Billing) 설정은 하지 마세요.** 결제를 붙이지 않아야 무료 등급 그대로입니다.

주의:
- 이 키는 비밀번호와 같습니다. 다른 사람에게 보여 주거나 저장소·문서에 적지 마세요.
- 무료 등급에서는 **입력한 내용과 AI 응답이 Google 제품·머신러닝 개선에 사용될 수 있고, 사람 검토자가 읽을 수 있습니다.** 그래서 타로노트는 질문 입력창에 개인정보를 적지 말라는 안내와 무료 등급 안내를 함께 보여 줍니다.

---

## 2. Cloudflare Worker 올리기 (대시보드에서 복붙)

### 2-1. 무료 계정 만들기
1. <https://dash.cloudflare.com/sign-up> 에서 이메일로 무료 가입하고 이메일 인증을 마칩니다.
2. 카드 등록은 필요 없습니다.

### 2-2. Worker 새로 만들기
1. 왼쪽 메뉴에서 **Workers & Pages** (또는 **Compute → Workers & Pages**) → **Create** → **Workers** → **Create Worker** 를 누릅니다.
2. 이름을 `tarotnote-ai-proxy` 로 적고 **Deploy** 를 누릅니다.
3. 화면에 나온 **Edit code** (또는 **Edit** / 연필 아이콘) 를 눌러 코드 편집기를 엽니다.
4. 편집기 안의 기존 코드를 **전부 지우고**, 이 저장소의 `worker/index.js` 내용을 **전체 복사해서 붙여넣습니다.**
5. 오른쪽 위 **Deploy** 를 눌러 저장합니다.

### 2-3. API 키를 Secret으로 넣기
1. Worker 화면에서 **Settings** → **Variables and Secrets** (또는 **Variables**) 로 갑니다.
2. **Add** 를 누릅니다.
   - Type: **Secret**
   - Variable name: `GEMINI_API_KEY`
   - Value: 1단계에서 복사한 `AIza...` 키를 붙여넣기
3. **Save and deploy** 로 저장합니다.

> `GEMINI_API_KEY`는 반드시 **Secret** 타입으로 넣으세요. 일반 텍스트 변수로 넣으면 화면에 보일 수 있습니다.
> `wrangler.toml` 파일에는 키를 적지 않습니다.

### 2-4. (선택) 모델·한도 바꾸기
같은 **Variables and Secrets** 화면에서 아래 값을 추가할 수 있습니다.

| 이름(Variable) | 기본값 | 설명 |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | 무료 등급에서 하루 한도가 가장 큰 Flash-Lite 모델. 더 높은 품질을 원하면 `gemini-3.8-flash`(무료 하루 한도가 훨씬 작음)로 바꿀 수 있습니다. |
| `DAILY_LIMIT` | `400` | Worker 인스턴스가 하루에 보낼 최대 요청 수(무료 한도 보호용, 대략적인 상한). `0`이면 상한 없음. |
| `RATE_LIMIT_PER_MIN` | `6` | 같은 IP에서 1분에 보낼 수 있는 요청 수. |

### 2-5. 주소 확인
1. Worker 화면 위쪽에 나오는 주소 `https://tarotnote-ai-proxy.<본인-서브도메인>.workers.dev` 를 복사합니다.
2. 브라우저 새 탭에 **주소만** 열어 봅니다. 아래처럼 나오면 정상입니다.

```json
{"ok":true,"service":"tarotnote-ai-proxy","model":"gemini-3.5-flash-lite"}
```

> 사이트 코드가 뒤에 `/reading` 을 자동으로 붙이므로, `AI_PROXY_URL`에는 **기본 주소만** 넣습니다.
> 예: `https://tarotnote-ai-proxy.myteam.workers.dev` (끝에 `/`나 `/reading` 붙이지 않아도 됨)

### 2-6. 사이트에 주소 넣기
`config.js` 의 `AI_PROXY_URL` 에 복사한 주소를 넣고 배포하면 그때부터 무료 1장·심층 3장 풀이가 Gemini로 만들어집니다.

```js
AI_PROXY_URL: "https://tarotnote-ai-proxy.<본인-서브도메인>.workers.dev",
```

주소를 비워 두면 사이트는 기존 기기 안 로컬 엔진으로 안전하게 동작합니다.
꼬리질문은 현재 로컬 엔진으로 답합니다(Worker는 `free`/`deep` 풀이만 담당).

---

## 3. 동작 확인 (curl)

```bash
curl -X POST "https://tarotnote-ai-proxy.<본인-서브도메인>.workers.dev/reading" \
  -H "Content-Type: application/json" \
  -H "Origin: https://tarotnotekr.github.io" \
  -d '{
    "mode": "free",
    "topic": "일·진로",
    "question": "회사를 이직해야 할까요? 급여가 못 나온다는데 기다려야 하는지 고민이에요.",
    "cards": [{"id":"major-11","nameKo":"정의","nameEn":"Justice","reversed":false,"positionLabel":"오늘의 한 장"}]
  }'
```

성공하면 아래와 같은 JSON이 돌아옵니다.

```json
{
  "summary": "급여와 이직, 기다림의 값을 먼저 따져볼 때예요",
  "insight": "…",
  "action": "…",
  "disclaimer": "이 풀이는 참고용이며, 최종 선택은 본인 몫이에요."
}
```

`mode: "deep"` 이면 `deepSections`(상황 진단 / 숨은 변수와 주의점 / 흐름과 선택 기준 / 현실 체크리스트 3가지)가 함께 돌아옵니다.

실패할 때는 아래 형태로 돌아오고, 사이트는 자동으로 기본 풀이(로컬 엔진)로 바꿔 보여 줍니다.

```json
{ "error": "quota_exceeded", "fallback": true }
{ "error": "upstream_error", "fallback": true }
```

---

## 4. 무료 등급 한도 (꼭 읽어 주세요)

Google은 공식 문서에서 텍스트 모델의 무료 RPM/RPD 표를 더 이상 출력하지 않고, **Google AI Studio의 내 프로젝트 화면에서 확인하라**고 안내합니다("지정된 한도는 보장되지 않음"). 2026년 12월 커뮤니티 실측값은 아래와 같습니다. 내 프로젝트 화면(<https://aistudio.google.com/rate-limit>)에서 꼭 확인하세요.

| 모델 | 무료 등급 실측 (2026-12 기준) | 비고 |
| --- | --- | --- |
| `gemini-3.5-flash-lite` (기본) | 15 RPM · 250K 입력 TPM · **500 RPD** | 무료 공개 서비스에 권장 |
| `gemini-3.1-flash-lite` | 15 RPM · 250K TPM · 500 RPD | 대안 |
| `gemini-3.8-flash` | 5 RPM · 250K TPM · **20 RPD** | 품질은 높지만 하루 20회뿐 |
| `gemini-3.6-flash` | 5 RPM · 250K TPM · 20 RPD | 이전 세대 |

- 한도는 **프로젝트 단위**라 API 키를 여러 개 만들어도 늘어나지 않습니다.
- 하루 요청 수(RPD)는 **태평양 시간 자정**에 초기화됩니다.
- 한도를 넘으면 Google이 `429 RESOURCE_EXHAUSTED`를 돌려주고, Worker는 `{ "error": "quota_exceeded", "fallback": true }` 로 바꿔 사이트에 알려 줍니다. 사이트에는 "오늘 AI 풀이량이 잠시 마감되어 기본 풀이를 보여드려요." 배지가 뜹니다.
- Cloudflare Workers 무료 플랜은 하루 100,000 요청까지 무료입니다(이 중계 서버 용도로는 충분).

---

## 5. 보안·개인정보 체크

- `GEMINI_API_KEY`는 Cloudflare Secret에만 있습니다. 코드·저장소·사이트에 노출되지 않습니다.
- CORS는 `https://tarotnotekr.github.io` 와 로컬 개발용 `http://localhost`·`http://127.0.0.1`만 허용합니다.
- 아무 Origin도 없는 서버 간 요청(curl 등)은 CORS 헤더 없이 처리합니다.
- 질문은 500자, 카드는 free 1장 / deep 3장만 받습니다. 빈 질문·빈 카드·허용되지 않은 mode는 400으로 거절합니다.
- IP당 분당 요청 제한(기본 6회)과 하루 상한(기본 400회)은 Worker 인스턴스 메모리 기준의 간단한 보호 장치입니다. 인스턴스가 여러 개로 늘어나면 합산되지 않으므로, 최종 한도는 Google이 429로 알려 줍니다.
- Worker는 질문 내용을 저장하지 않습니다. 다만 **무료 등급 Gemini API 특성상** Google이 입력·출력을 제품 개선에 사용할 수 있습니다.
- EU·영국·스위스에서 사이트를 여는 사용자에게는 Gemini API 무료 등급 사용이 허용되지 않습니다(유료 등급만 허용). 해당 지역 이용자가 많아지면 유료 전환을 검토하세요.

---

## 6. 문제 해결

| 증상 | 원인 / 해결 |
| --- | --- |
| 브라우저에서 Worker 주소를 열었는데 `has key` 관련 오류 또는 요청 시 `upstream_error` | `GEMINI_API_KEY` Secret이 없거나 오타입니다. Settings → Variables and Secrets에서 Secret 이름을 정확히 `GEMINI_API_KEY` 로 다시 넣고 Deploy하세요. |
| `quota_exceeded` 가 자주 나요 | 오늘 무료 한도(Flash-Lite 500회, Flash 20회)를 다 썼거나, 같은 IP에서 1분에 6회를 넘겼습니다. 태평양 자정에 초기화됩니다. |
| 사이트에서 `forbidden_origin` | 호출 Origin이 `https://tarotnotekr.github.io` 가 아닙니다. 로컬 테스트는 `http://localhost` 주소를 쓰세요. |
| 사이트 풀이가 갑자기 기본 풀이로 보여요 | Worker 연결 실패·한도 초과 때 자동 폴백된 정상 동작입니다. "오늘 AI 풀이량이 잠시 마감되어 기본 풀이를 보여드려요." 배지가 함께 표시됩니다. |
| AI 응답이 잘못된 JSON이라고 나와요 | `GEMINI_MODEL` 값을 지원되는 모델명(`gemini-3.5-flash-lite` 등)으로 확인하세요. Worker는 응답을 검증해 형식이 맞지 않으면 `upstream_error`로 돌려보내고, 사이트는 로컬 엔진으로 폴백합니다. |

---

## 7. (개발자용) 명령줄로 배포하기

대시보드 대신 터미널을 쓰고 싶을 때만:

```bash
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put GEMINI_API_KEY   # 붙여넣고 Enter, 키는 화면에 표시되지 않음
```

`wrangler.toml` 의 `GEMINI_MODEL`, `DAILY_LIMIT`, `RATE_LIMIT_PER_MIN` 은 그대로 `[vars]`로 배포됩니다.
배포 후 나온 `https://tarotnote-ai-proxy.<서브도메인>.workers.dev` 주소를 `config.js`의 `AI_PROXY_URL`에 넣으세요.

---

## 8. 코드 구조 (참고)

- `worker/index.js` — 엔드포인트, CORS, 입력 검증, IP 분당 제한, 하루 상한, Gemini 호출, 응답 검증, 시스템 프롬프트·응답 스키마
- `worker/wrangler.toml` — Worker 이름·호환 날짜·무료 티어 변수
- `worker/package.json` — `"type": "module"` (ES 모듈 문법용)
- `worker/test.mjs` — 가짜 fetch로 Worker 자체 점검 (CORS·검증·Gemini 요청 형식·429/500/타임아웃 매핑·IP 제한·하루 상한). 실행: `node worker/test.mjs`
- `config.js` — `AI_PROXY_URL` 스위치
- `ai.js` — `TarotAI.requestFree`·`requestDeepViaProxy`·`proxyEnabled`
- `app.js` — 로딩 표시, AI 결과 렌더링, 실패 시 로컬 폴백·배지, 개인정보 안내
