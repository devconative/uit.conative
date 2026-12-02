# uit.conative 설계 — 연구실 친구들용 잡다한 정보 모음

2026-12-01. 저장소 `devconative/uit.conative`(public), 서비스 `https://uit.conative.dev`.

## 왜

대학 UIT 연구실 친구들이 보고 싶어 하는 잡다한 정보를 한곳에 모은다. 처음 둘은 **롤 패치노트 요약**(챔피언별 상향·하향·조정을 색으로)과 **이번 주 썬데이 메이플**. 친구들은 사이트에 직접 들어오거나 **conative 모바일 앱**의 홈 섹션으로 본다(알림 전달은 원하지 않음). 앱은 이 서버의 공개 GET API를 직접 읽는다.

## 목표 / 비목표 / 실패 조건

- 목표
  - 롤: 최신 패치의 챔피언별 상향(초록)·하향(빨강)·조정(중립)과 한 줄 요약, 원문 변경 줄, 원문 링크.
  - 메이플: 이번 주 썬데이 메이플 혜택 몇 줄, 적용 기간, 공지 링크.
  - 웹(`uit.conative.dev`, 모바일 웹 먼저)과 앱이 같은 API를 쓴다.
  - 앞으로 "잡다한 것"을 카드(섹션) 단위로 쉽게 더할 수 있는 구조.
- 비목표
  - 계정·로그인·서버 저장(POST·DB). 사용자별 설정은 앱이 기기에 저장한다.
  - 푸시 알림, 단톡·디스코드 전달.
  - 개인 데이터(내 롤 전적 등), 패치 기록 보관 화면(1차는 최신 패치 하나).
- 실패 조건(동작해도 실패)
  - 요약이 원문과 다른 상향·하향 판정을 내는 것(색이 틀리면 기능의 의미가 없음).
  - 비밀 값(넥슨 API 키, Claude 토큰)이 저장소에 들어가는 것(public).
  - 수집이 실패했을 때 화면이 비거나 깨진 데이터로 덮이는 것.

## 제약

- **독립 서비스**: 이 저장소만으로 빌드·운영된다. 다른 서비스의 코드·스케줄러·API에 기대지 않는다.
- 아래 "구조와 규칙"을 지킨다: 설정은 파일, 웹은 GET 전용, 수집 결과는 파일로만 넘김, 실패 시 덮어쓰지 않음, 원문 URL·출처 보존.
- 운영: 운영자 맥의 Docker 컨테이너 두 개(웹 `127.0.0.1:8070`, 스케줄러 — 같은 이미지). 외부 공개는 Cloudflare Tunnel `uit.conative.dev → http://127.0.0.1:8070`. 컨테이너 기동·배포는 저장소 밖 운영 스크립트가 한다.
- Claude 요약은 운영자의 Claude 구독으로 `claude` CLI를 부른다(컨테이너 안 OAuth 토큰은 비밀 파일). 실제 CLI를 손으로 부르지 않고 테스트는 모킹.
- 넥슨 Open API 키(`openapi.nexon.com`)는 비밀 파일.

## 구조와 규칙

- 패키지 루트 `src/`: `app.ts`(Express 앱), `bin/`(웹 `www.ts`, 스케줄러 `scheduler.ts`, 설정 검사), `config/`(json 설정), `front/`(웹), `interfaces/`(공통 타입), `modules/`(로직), `routes/`(GET 라우트), `test/`(vitest). npm 스크립트·컨테이너 `WORKDIR`은 `src/`, 경로는 모두 `process.cwd()` 기준.
- **설정**은 모두 `src/config/*.json`이고 `.env`·환경 변수는 쓰지 않는다. 실행 인자 `--runtime <파일>`(덮어쓰기)·`--runtime-base <파일>`(기본값 바꾸기, 테스트는 `config/runtime.test.json`)로 같은 모양을 깊게 병합한다. 키가 빠지거나 모르는 키가 있으면 시작하지 않는다. **git 제외 파일 = 비밀 값 파일**(`token-info.json`·`nexon-info.json`, 모양은 `*.example.json`), 값은 출력·문서에 옮기지 않는다. 튜닝 값(주기·모델·키워드)은 코드에 하드코딩하지 않는다.
- **웹 서버**는 GET 전용이고 `src/data/*.json`만 읽는다.
- **스케줄러**는 `config/schedule.json`의 작업을 주기(`intervalMin`)마다 돌리고, 결과를 `writeData`(임시 파일에 쓴 뒤 `rename`으로 교체 — 웹이 반쯤 쓴 파일을 읽지 않음)로 저장한다. 프로세스 간에는 `src/data/.scheduler.lock` 잠금 파일(pid·시각, 죽은 프로세스의 잠금은 회수)로 직렬화해 수동 1회 실행과 겹쳐도 결과가 사라지지 않게 한다. 작업마다 성공·실패를 `data/status.json`에 기록하고 `/api/status`로 보인다. **수집에 실패하면 덮어쓰지 않는다**(이전 데이터가 화면에 남음).
- 웹 로그는 JSON 한 줄(pino), 스케줄러 로그는 `[작업]` 평문(실패는 stderr).
- 코드: TypeScript strict, `any` 금지, ESLint + Prettier(4칸 들여쓰기, 작은따옴표, 줄 160, 끝 쉼표 없음). 추측성 방어 코드 금지 — 실제로 일어나는 실패(네트워크·timeout·페이지 구조 변경·CLI 실패·잘못된 JSON)만 처리.

## 방법(Approaches)

- **A. 이 서버가 직접 수집하고 GET API로 준다 — 채택.** 다른 서비스와 장애·배포가 분리되고, 공개 저장소에서 친구들이 수집 코드까지 보고 고칠 수 있다. 대가: 스케줄러·잠금·저장·Claude 호출 뼈대를 이 저장소에 직접 갖는다.
- B. 다른 서비스의 기존 스케줄러가 수집하고 그 API로 준다. 빠르지만 그 서비스에 관계없는 수집이 쌓이고, 공개 저장소에서 수집 코드를 볼 수 없어 기각.
- C. 앱이 이 서버만 보고 이 서버가 다른 API를 대신 받아 준다. 중간 다리만 늘어 기각.

## 결정(사용자)

- 서브도메인 `uit.conative.dev`, 별도 public 저장소.
- 보는 곳: 사이트 + conative 앱 홈 섹션. 알림 전달 없음.
- 사람마다 섹션 켜기·정렬은 **앱이 기기마다 저장**(계정 없음). 앱에서 이 섹션들은 **기본 꺼짐**(더보기에서 켬).
- 롤 판정은 **코드 파싱 + 숫자 방향 규칙 → Claude Sonnet 전체 검사**, 화면 표기 **상향 / 하향 / 조정**.

## 설계

### 1. 수집 작업(`config/schedule.json`)

- **`lol-patch`**(예: 3시간마다): 공식 한국어 패치노트 목록(`https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/`)에서 최신 패치 글을 찾고, 저장된 버전과 다르면 본문을 받아 처리한다(소스 비교·근거는 `docs/research/2026-12-01-lol-patch-sources.md`).
  1. **코드가 원문 구조를 파싱**: 페이지 `__NEXT_DATA__` 안의 서버 렌더 HTML에서 챔피언 블록(`patch-change-block` → `h3.change-title` 이름, `blockquote.context` 설명, `<li>항목: 이전 ⇒ <strong>이후</strong></li>` 변경 줄)을 그대로 뽑는다. 변경 줄은 원문 문자열이다.
  2. **숫자 비교로 방향**: 줄마다 이전·이후 수치를 비교하고 항목 이름 규칙(`config/lol.json` — 재사용 대기시간·마나·기력·소모·시전 시간은 감소가 상향, 나머지는 증가가 상향)으로 줄 방향(`up|down|mixed|null`)을 정한다. 챔피언의 모든 줄이 같은 방향이면 규칙 판정 `buff`/`nerf`, 아니면 없음.
  3. **Claude Sonnet이 검사**(모델은 `config/claude.json`): 패치당 한 번의 호출로 모든 챔피언(`name, context, changes, ruleVerdict`)을 넘겨, 규칙 판정이 원문과 맞는지 확인하고 규칙이 못 정한 챔피언(수치 없음·형식 다름·새 효과·리워크·신규·상향/하향 줄 섞임)을 판정한다(확신 없으면 `adjust`). 규칙과 다르면 Sonnet 판정을 쓰고 `decidedBy: 'llm'`·불일치를 로그에 남긴다. 한 줄 요약(해요체 40자 안팎)도 같은 호출.
  - 결과 `data/lol-patch.json`: `{ updatedAt, patch: { version, title, url, publishedAt, champions: [{ name, key, change: 'buff'|'nerf'|'adjust', decidedBy: 'rule'|'llm', summary, context, changes: [{ text, direction }] }] } }`. 같은 패치면 다시 처리하지 않는다(구독 사용량). 파싱 결과가 비거나(구조 변경) Claude 응답이 깨지면(모르는/빠진 챔피언, 허용 밖 값) 패치 전체를 저장하지 않는다.
  - 화면 표기: `buff|nerf|adjust` → **상향 / 하향 / 조정**(▲ 초록 / ▼ 빨강 / ● 중립).
  - 검토하고 버린 소스: Data Dragon 버전 비교(13명 중 4명만 잡힘·약 2시간 늦음), CommunityDragon(키가 내부 해시), LoL 위키(영어·API 수집 금지), Leaguepedia(차단), Riot 개발자 API(패치노트 없음). 방향 표시 공개 피드는 없음.
  - Riot 이용약관의 자동 수집·재노출 범위는 확인 못 함(robots.txt는 `Allow: /`) — 원문 링크와 비공식 고지를 반드시 둔다.
- **`maple-sunday`**(예: 6시간마다): 넥슨 Open API `notice-event`(헤더 `x-nxopen-api-key`)에서 제목에 "썬데이 메이플"이 든 최신 공지를 찾고, 상세(`notice-event/detail`)에서 혜택을 뽑는다(공지 HTML 목록에서 규칙으로, 비면 Claude). 결과 `data/maple-sunday.json`: `{ updatedAt, event: { title, url, startsAt, endsAt, benefits: string[] } | null }`. 이번 주 공지가 아직 없으면 `event: null`(실패 아님). 키가 없으면 건너뛰고 상태에 남긴다.
- **챔피언 아이콘**: Riot Data Dragon(`ddragon.leagueoflegends.com`)의 최신 버전 `ko_KR/champion.json`으로 한국어 이름 → 챔피언 `key`(아이콘 URL용). 못 맞추면 `key: null`(아이콘 없이 이름만).

### 2. API(GET만, 앱과 웹이 함께 씀)

- `GET /api/lol/patch` → 위 `lol-patch.json`(없으면 `{ updatedAt: null, patch: null }`)
- `GET /api/maple/sunday` → 위 `maple-sunday.json`(없으면 `{ updatedAt: null, event: null }`)
- `GET /api/status` → 작업별 마지막 성공·실패
- 응답 모양을 바꾸면 conative 앱도 맞춰야 하므로 **필드를 지우거나 이름을 바꾸지 않고 더하기만** 한다(바꿔야 하면 새 경로).

### 3. 웹(`src/front`, React + Vite + CSS Modules)

- 카드 두 개. LoL 카드 — 패치 번호·날짜, 상향·하향·조정 묶음의 챔피언 칩(아이콘 + 이름 + ▲▼●, 색만이 아니라 기호도), 칩을 누르면 요약 + 원문 변경 줄, 원문 링크. 메이플 카드 — 제목·기간·혜택 목록·공지 링크, `event:null`이면 "이번 주 썬데이 메이플 공지가 아직 없어요".
- 색은 `styles/tokens.css` 변수만(어두운 기본 + 밝은 테마, 밝은 테마 작은 글자 대비 4.5:1). 하단에 Riot 비공식 고지·넥슨 데이터 출처.

### 4. 운영

- `Dockerfile`: 1단계에서 `claude` CLI 바이너리를 고정 버전으로 받아 공식 manifest의 SHA256으로 검증, 빌드 단계에서 `src`와 `src/front`를 빌드, 실행 이미지는 node 공식 이미지 + CLI. `compose.yaml`: 서비스 `web`(포트 8070, 헬스체크 `/api/status`)·`scheduler`(같은 이미지, 명령만 다름), `src/config` 읽기 전용 마운트, `src/data` 볼륨.
- 운영자 작업: Tunnel 한 줄, 비밀 파일 두 개(권한 600) 배치, 넥슨 키 발급.

## 리더가 정한 것

- **판정 정확도**: 위 하이브리드 — 규칙이 먼저 판정하고 Sonnet이 모든 챔피언을 검사·애매한 것 판정·요약. 칩을 펼치면 요약과 원문 변경 줄이 같이 보여 사람이 바로 대조할 수 있다. 테스트는 실제 패치노트 HTML 픽스처(최근 2~3개)로 파싱·방향 규칙을 검증하고 Claude 응답은 모킹.
- **작업 방식**: `dev` → `main` 브랜치 흐름, 작업(Task)마다 커밋, hook 없음.

## 빌더 몫

- 롤 요약에 아이템·룬·시스템 변경을 넣을지(1차는 챔피언만), 이전 패치 하나 보기.
- 방향 규칙 키워드 세부(설정 파일), Claude 출력 스키마 검증과 실패 처리.
- 썬데이 메이플 혜택을 규칙으로 뽑을지 Claude로 뽑을지(공지 HTML을 보고).
- 수집 주기 값, Data Dragon 버전 갱신 주기, 웹 디자인 세부.

## 2단계 (2026-12-02 추가)

1차 운영 준비가 끝난 뒤, 위 "빌더 몫"에서 다음을 정했다. 계획은 `docs/superpowers/plans/2026-12-02-uit-phase2.md`.

- **시즌 전환 대비**: 연초 시즌 첫 패치(번호·URL·본문 구조가 달라질 수 있음)와 새 패치(26.24 이후)를 픽스처로 받아 파서·목록 필터·버전 추출이 통과하는지 확인한다. 챔피언 절 구조가 다르면 실패로 두고(덮어쓰지 않음) 파서를 고친다. 아이템 절(`#patch-items`)이 없는 패치(시즌 첫 패치 등)는 실패가 아니라 `items: []`로 정상 저장하고 경고 로그 한 줄을 남긴다(시즌 첫 패치의 아이템 절 파싱은 후보, `docs/backlog.md`).
- **신선도 표시**: 카드마다 작업의 마지막 성공(`lastSuccessAt`)이 있으면 "n분·시간 전 확인", 없으면 데이터 `updatedAt` 기준 "n 전 갱신"을 보이고, 마지막 실패가 마지막 성공보다 늦으면 "갱신 실패 중"을 함께 보인다(`/api/status` 사용, 기존 응답은 그대로).
- **아이템 변경**: 패치노트 아이템 절(`#patch-items`)도 챔피언과 같은 방식(파싱 → 숫자 규칙 → 같은 Claude 호출에서 검사·요약)으로 상향/하향/조정을 정한다. **패치당 Claude 호출은 여전히 1회.** 가격(골드)은 낮을수록 상향. 응답은 `patch.items` 필드를 **추가**한다(기존 필드 그대로). 룬·시스템 변경은 하지 않는다.
- **이전 패치 하나 보기**: 새 패치를 저장할 때 직전 패치를 따로 보관하고 새 경로 `GET /api/lol/patch/previous`로 준다(기존 경로 응답 모양 그대로). 웹 LoL 카드에서 "이전 패치"로 전환.
- **카드 추가 가이드**: 새 "잡다한 것" 카드를 더하는 순서(작업 등록 → 데이터 이름 → 라우트 → 웹 섹션 → 문서)를 문서로 남긴다. 큰 리팩터링은 하지 않는다.
- 하지 않는 것(후보로만): 새 데이터 소스·새 카드, 이미지 공지 OCR, 룬·시스템 변경, 잠금 대기 초과의 상태 기록(신선도 표시로 대신 드러남).
