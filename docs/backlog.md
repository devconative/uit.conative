# 남은 일

## 구현(계획 Task)

구현은 모두 끝났습니다. 1단계(Task 1~8 1단계, `lol-patch` Claude 시도 상한 포함)는 `main`에 병합됐고, 2단계(시즌 전환 대비·신선도 표시·아이템 변경·이전 패치 하나 보기·카드 추가 가이드, 계획 Task 1~6)와 Task 7 최종 리뷰 수정이 `dev`에 있습니다. 남은 것은 운영자 승인 뒤 `dev` → `main` 병합(0번)과 아래 운영자 작업입니다.

## 운영자가 할 일 (순서대로)

> **진행 상황(2026-12-02)**: 0~7번 완료(웹·스케줄러 기동, 외부 주소 200, 첫 수집 26.23 챔피언 13명·아이템 1개, 판정 14개 원문과 일치). 2번(넥슨 키)도 같은 날 넣어 `maple-sunday` 정상 수집(그 주 썬데이 공지 없음 → `event: null`). **운영자 작업은 모두 끝났습니다.** 아래 절차는 새 컴퓨터로 옮기거나 다시 세울 때도 그대로 씁니다.

### 0. `main` 최신화

- **무엇을**: 운영자가 "main 병합해 줘"라고 승인하면 Claude Code가 `dev` → `main`을 병합·push합니다(`git merge --ff-only dev` → `git push -u origin main`, `CLAUDE.md` 규칙). 운영자는 메인 체크아웃(`main`)에서 최신 상태를 받습니다.
- **명령**: `git pull --ff-only` (메인 체크아웃, `main`)
- **확인 방법**: `git log main -1`이 `dev`와 같고 `git status`가 깨끗합니다. 그 뒤 메인 체크아웃은 `main`에 두고(컨테이너가 설정을 마운트·이미지를 빌드하는 곳) 파일 수정은 작업 트리에서 합니다.

명령은 저장소 루트(`compose.yaml`이 있는 곳)에서 실행합니다. 비밀 값은 아래 파일 외에는 어디에도 붙여 넣지 않습니다(채팅·문서·로그·명령 인자 포함).

> **알아 둘 점(2단계 Task 4)**: 운영 스케줄러를 2단계 코드로 처음 띄우면(6번) 첫 실행이 현재 최신 패치를 아이템과 함께 저장하므로 별도 재처리는 필요 없습니다. 이미 `items` 없이 저장된 옛 저장본이 있는 운영 볼륨일 때만 웹이 아이템 묶음을 생략하니, 지금 패치에 아이템을 넣고 싶다면 7번 "틀렸을 때"의 재처리 절차(저장 파일 삭제 후 `run lol-patch`, Claude 1회)를 쓰세요.

### 1. Claude 토큰 만들기

- **무엇을**: 운영자 맥에서 `claude setup-token`(구독용 장기 OAuth 토큰을 발급하는 Claude Code 명령)을 실행하고, `src/config/token-info.example.json`을 복사해 `src/config/token-info.json`을 만든 뒤 키 `claudeCodeOauthToken`에 토큰을 넣습니다. 권한은 600.
- **명령**: `claude setup-token` → `cp src/config/token-info.example.json src/config/token-info.json && chmod 600 src/config/token-info.json` → 편집기로 값 입력
- **확인 방법**(호스트에서, 값은 출력하지 않음): `ls -l src/config/token-info.json` → 권한 `-rw-------`, 소유자가 본인. 컨테이너 안에서 읽히는지는 4번(`web` 기동 뒤)에서 확인합니다. **스케줄러(6번)를 띄우기 전에** 토큰 파일을 먼저 두세요(없으면 6번에서 시도 횟수만 소모됨).
- **안 될 때**: 컨테이너는 uid 1000(`node`)으로 돌므로 리눅스 호스트에서는 파일 소유자도 맞아야 읽힙니다(Docker Desktop for Mac은 보통 가려 주지만 미검증). `chown`으로 소유자를 맞추거나 `UIT_USER="<호스트 uid>:<gid>"`를 운영 스크립트가 넘기고, `UIT_DATA_VOLUME`을 호스트 경로로 쓴다면 그 폴더도 그 사용자가 쓸 수 있어야 합니다.

### 2. 넥슨 Open API 키 (선택)

- **무엇을**: 키가 없어도 나머지는 정상이고 메이플 카드만 실패 상태("넥슨 API 키 없음")로 남습니다. 키를 받으려면 https://openapi.nexon.com 에 로그인 → 애플리케이션 등록 → 키 발급 → `src/config/nexon-info.example.json`을 복사해 `src/config/nexon-info.json`의 `apiKey`에 넣습니다(권한 600).
- **명령**: `cp src/config/nexon-info.example.json src/config/nexon-info.json && chmod 600 src/config/nexon-info.json`
- **확인 방법**: 키를 넣고 스케줄러를 다시 띄운 뒤(`docker compose up -d --force-recreate scheduler`; 다시 뜨면 작업이 한 번 돌아 Claude를 부를 수 있음) `curl -s 127.0.0.1:8070/api/status`의 `maple-sunday`에 `lastSuccessAt`이 찍힘. 키가 생기면 Claude Code에 "넥슨 실제 응답으로 픽스처·필드 확인"이라고 맡기세요(키를 출력하지 않고 API를 한 번 불러 `src/test/fixtures/maple/`을 실제 응답으로 바꾸고, 필드·본문 HTML 모양이 다르면 코드를 고칩니다).
- **안 될 때**: 401·403이면 키·애플리케이션 승인 상태를 확인하고, `maple-sunday`의 `lastError`는 `/api/status`에서 봅니다.

### 3. 운영 스크립트에 앱 등록

운영 스크립트(저장소 밖)의 앱 목록에 `uit`를 더하고, 필요하면 다음 변수를 `docker compose`에 넘기게 합니다(모두 선택, 괄호는 기본값). 프로젝트 이름은 compose 파일에 `conative-uit`로 고정돼 있습니다.

| 변수              | 뜻                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `UIT_PORT`        | 호스트 쪽 웹 포트(8070). `127.0.0.1`에만 열림                                                            |
| `UIT_CONFIG_DIR`  | 설정 폴더(`./src/config`). `/app/src/config`에 읽기 전용 마운트, 비밀 파일 포함                          |
| `UIT_DATA_VOLUME` | 수집 결과·잠금 파일 볼륨(`uit-data`). 이름 또는 호스트 경로(호스트 경로면 실행 사용자가 쓸 수 있어야 함) |
| `UIT_USER`        | 컨테이너 실행 사용자(`node`=uid 1000). 비밀 파일을 읽을 수 있어야 함                                     |
| `IMAGE_TAG`       | 이미지 태그(`current`). 이미지 이름은 `conative-uit:<태그>`                                              |

- **확인 방법**: `docker compose config`에서 포트·볼륨·`user`가 의도한 값으로 풀려 있는지 봅니다(비밀 파일 내용은 나오지 않음).
- **안 될 때**: 변수가 비어 있으면 위 기본값이 쓰입니다. 포트가 이미 쓰이면 `UIT_PORT`를 바꾸고 Tunnel 대상도 같이 바꿉니다.

### 4. 빌드·웹 기동

- **명령**: `docker compose build` → `docker compose up -d web` → `curl -s 127.0.0.1:8070/api/status`
- **확인 방법**: `{"jobs":{}}`가 나오고, 브라우저에서 http://127.0.0.1:8070 을 열면 카드 둘이 빈 안내 문구("아직 패치 정보가 없어요" 등)를 보입니다. `docker compose ps`에서 `web`이 healthy.
- **읽기 권한 확인**(`web`이 뜬 뒤, 값은 출력하지 않음; token-info는 항상, nexon-info는 파일이 있을 때만): `docker compose exec web node -e "const fs=require('fs');for(const f of ['token-info','nexon-info'])if(f==='token-info'||fs.existsSync('config/'+f+'.json'))fs.accessSync('config/'+f+'.json',fs.constants.R_OK);console.log('ok')"` → `ok`
- **안 될 때**: 권한 확인이 실패하면 컨테이너는 uid 1000(`node`)으로 돌므로 리눅스 호스트에서는 파일 소유자도 맞아야 읽힙니다(Docker Desktop for Mac은 보통 가려 주지만 미검증). `chown`으로 소유자를 맞추거나 `UIT_USER="<호스트 uid>:<gid>"`를 운영 스크립트가 넘기고, `UIT_DATA_VOLUME`을 호스트 경로로 쓴다면 그 폴더도 그 사용자가 쓸 수 있어야 합니다. 그 밖에는 `docker compose logs web`. "index.html이 없다"는 프론트가 빌드되지 않은 것(`docker compose build`를 다시), 설정 키 누락·모르는 키는 시작 거부 메시지에 키 이름이 나옵니다. 이미지가 x64 맥에서 안 빌드되면 아래 "Claude Code에 맡길 수 있는 것"을 보세요.

### 5. Cloudflare Tunnel

- **무엇을**: 기존 Tunnel에 공개 호스트 이름 `uit.conative.dev → http://127.0.0.1:8070`을 추가합니다. 새 Tunnel을 만들 필요는 없습니다.
- **어디서**: Cloudflare 대시보드의 Tunnels 목록에서 운영 맥에서 도는 기존 Tunnel을 고른 뒤 **Add route → Published application**을 누릅니다. 예전 화면에서는 "Public Hostname"이라고 불렀고, 따로 Zero Trust 설정은 필요 없습니다. Subdomain에 `uit`, Domain에 `conative.dev`, Service Type에 `HTTP`, URL에 `127.0.0.1:8070`(또는 `UIT_PORT`)을 넣습니다. DNS CNAME 레코드는 저장할 때 자동으로 생깁니다. 같은 이름의 DNS 레코드가 이미 있으면 충돌하니 먼저 지웁니다.
- **주의**: `cloudflared`가 호스트가 아니라 Docker 컨테이너로 돈다면, `127.0.0.1`은 그 컨테이너 자신을 가리킵니다. 이 경우 URL은 `host.docker.internal:8070`으로 넣습니다.
- **설정 파일로 운영할 때**: `cloudflared`를 대시보드가 아니라 `config.yml`의 `ingress`로 운영한다면, 맨 끝의 `http_status:404` 규칙보다 위에 `- hostname: uit.conative.dev` / `service: http://127.0.0.1:8070`을 넣습니다. 그다음 `cloudflared tunnel route dns <터널> uit.conative.dev`를 실행하고 cloudflared를 재시작합니다.
- **확인 방법**: https://uit.conative.dev 가 열리고 4번과 같은 화면이 보입니다. `https://uit.conative.dev/api/status`도 `{"jobs":{}}`.
- **안 될 때**: 502면 `curl -s 127.0.0.1:8070/api/status`가 호스트에서 되는지, Tunnel이 같은 포트(`UIT_PORT`)를 가리키는지 확인합니다.

### 6. 스케줄러 기동

- **무엇을**: 스케줄러는 뜨자마자 작업(`lol-patch`·`maple-sunday`)을 한 번씩 돌립니다. 현재 LoL 패치를 처음 보므로 **Claude를 한 번 부릅니다**(구독 사용량).
- **명령**: `docker compose up -d scheduler` → `docker compose logs --tail 50 scheduler`(`[lol-patch] 26.xx 저장: 챔피언 N명, 아이템 M개`; 아이템이 0개면 그 앞에 "아이템 0개" 경고 한 줄이 더 나옵니다) → `curl -s 127.0.0.1:8070/api/status`
- **확인 방법**: `lol-patch`에 `lastSuccessAt`이 찍히고 웹 LoL 카드에 챔피언 칩(아이템이 있는 패치라면 아이템 묶음도)이 보이고, 카드 머리에 신선도 줄("n 전 확인")이 보입니다. 넥슨 키가 없으면 `maple-sunday`만 `lastErrorAt`(키 없음)이고 정상입니다.
- **안 될 때**: "토큰이 없습니다"면 1번(`token-info.json`), CLI·검증 실패면 `lastError`를 봅니다. 같은 패치에서 Claude를 연달아 `maxClaudeAttemptsPerVersion`(기본 3)번 실패하면 "Claude 시도 상한 — 수동 재처리 필요"로 멈추니 원인을 고친 뒤 7번의 재처리 절차를 씁니다. **토큰이 없거나 틀려서 실패한 것도 시도 횟수를 소모합니다**(호출 전에 센다). 토큰을 고친 뒤에는 `data/lol-patch-attempts.json`을 지우고(7번 절차) 다시 실행하세요.

### 7. 첫 LoL 판정 대조

- **무엇을**: 웹 LoL 카드에서 챔피언마다 상향/하향/조정을 원문 패치노트(카드 아래 "원문 패치노트 보기" 링크)와 대조합니다. 칩을 누르면 그 챔피언의 요약과 원문 변경 줄이 펼쳐집니다.
- **확인 방법**: 상향·하향·조정이 원문 변경 줄의 방향과 맞으면 통과. 아이템이 있는 패치라면 **아이템 칩도 원문 줄과 대조**합니다(가격이 오르면 하향 ▼, 조합식 줄은 판정 불가라 조정이어도 정상).
- **이전 패치 확인**: 첫 배포에서는 `curl -s 127.0.0.1:8070/api/lol/patch/previous`가 `{"updatedAt":null,"patch":null}`이고 웹에 "이전 패치" 버튼이 **보이지 않는 것이 정상**입니다(직전 패치 저장본이 아직 없음). 다음 새 패치가 저장된 뒤에 "이전 패치 (26.xx)" 버튼이 나타납니다.
- **틀렸을 때**: 운영 데이터 볼륨의 `data/lol-patch.json`과 `data/lol-patch-attempts.json`을 지우고(**`data/lol-patch-previous.json`은 지우지 않습니다**; 볼륨 이름이면 `docker compose exec scheduler sh -c "rm -f data/lol-patch.json data/lol-patch-attempts.json"`, 호스트 경로면 그 폴더에서 직접) `docker compose exec scheduler node dist/bin/scheduler.js run lol-patch`(Claude를 한 번 부름, 그때까지 LoL 카드는 빈 안내; 스케줄러가 떠 있는 중에 실행해도 안전합니다 — 잠금이 순서대로 실행시킴). 프롬프트·규칙을 고쳤다면 **먼저 배포한 뒤에** 합니다. 어떤 챔피언이 어떻게 틀렸는지 Claude Code에 알려 주면 규칙·프롬프트를 개선합니다. 상한을 더 올리려면 `src/config/lol.json`의 `maxClaudeAttemptsPerVersion`.

운영 중 반영 방법: 파일 수정은 작업 트리에서 하고 `main` 병합 뒤 운영자가 `docker compose build` 후 `web`·`scheduler`를 각각 다시 만듭니다(`docker compose up -d --force-recreate web scheduler`). 스케줄러는 다시 뜰 때 작업이 한 번 돌고 Claude를 부를 수 있습니다.

## 운영자가 정할 것

- `maxClaudeAttemptsPerVersion` 값(`src/config/lol.json`, 기본 3): 같은 패치에서 Claude를 몇 번까지 시도할지.
- 이미지뿐인 썬데이 공지를 혜택 `[]`로 저장하고 웹에 "혜택은 공지 원문에서 확인해 주세요"로 보이는 것이 괜찮은지.
- `maple-sunday`용 Claude 모델(현재 haiku, `src/config/claude.json`의 `tasks.maple-sunday.model`; 이미지 읽기가 틀리면 `sonnet`으로).

## Claude Code에 맡길 수 있는 것

- `dev`를 origin에 push.
- `main` 병합(0번).
- 넥슨 키 발급 뒤 실제 응답으로 픽스처·필드 확인(2번).
- 운영 맥이 Intel(x64)이면 x64 이미지 확인: arm64에서만 검증했습니다. 비대화형 세션에서 x64 빌드를 시도했을 때 Docker Desktop 키체인 접근이 막혀 못 했으니, 필요하면 대화형 터미널에서 `docker buildx build --platform linux/amd64 .`를 실행해 보세요(첫 빌드에서 `claude --version`도 확인).

## 확인된 것

- 2026-12-02: 운영 첫 배포. 웹 healthy, `https://uit.conative.dev` 200, 컨테이너 안 토큰 읽기 확인. 스케줄러 첫 실행이 26.23을 Claude 1회로 저장(챔피언 13명·아이템 1개, 규칙 판정 11개·Claude 판정 3개: 애니 상향, 크산테 조정, 신드라 하향, 벼락폭풍검 하향 — 원문과 대조해 모두 맞음). `/api/lol/patch/previous`는 `{updatedAt:null, patch:null}`(정상).
- 2026-12-02: 2026 시즌 첫 패치 26.1(`patch-26-1-notes`, 챔피언 34명·변경 103줄)을 파서·방향 규칙으로 통과(파서 변경 없음). 목록 필터가 26.x·25.x는 잡고 `2025.S1.x`는 건너뜀. 26.24는 아직 목록에 없음(나오면 목록 맨 앞에서 잡힘).
- 2026-12-01: 실제 Riot ko-kr 패치 목록·26.23 글을 Claude 없이 파싱해 통과(챔피언 13명, 변경 줄 25개, 규칙으로 판정 못 한 줄 4개).
- arm64 이미지 빌드, 컨테이너 안 `claude` CLI 2.1.330 실행, 웹 컨테이너 healthy.

## 후보 / 알아 둘 점

- **설정과 이미지는 함께 움직입니다**: 컨테이너는 메인 체크아웃의 `src/config`를 그대로 마운트하고 설정 로더가 모르는 키를 거부하므로, 새 설정 키(예: 2026-12-02 `api.corsOrigins`)가 들어간 커밋을 `main`에 병합하면 곧바로 웹·스케줄러를 **모두** 다시 배포합니다. 옛 이미지로 되돌릴 때는 `runtime.json` 등 설정도 그 커밋으로 되돌려야 시작합니다.

- **알려진 한계(그대로 둠, 썬데이 `lastEvent`)**: 같은 이벤트인지는 `url`로만 봅니다. 넥슨 목록이 잠깐 비는 등으로 진행 중인 이벤트가 저장본 `lastEvent`로 넘어가도 API는 끝난 것만 내보내므로 화면에는 영향이 없습니다. 어두운 테마에서 "지난주 · 종료" 배지 배경 대비가 낮지만 글자·점선 테두리로 구분됩니다.

- **27.1(2027년 1월 초) 시즌 첫 패치에서 아이템 절 구조 재확인**: 26.1은 아이템 절이 `#patch-items`가 아니라 `patch-new-items` 같은 `h4` 구조라 아이템이 0개로 저장됐습니다(작업은 정상 저장하고 "아이템 0개" 경고 로그 한 줄). 27.1이 나오면 로그·웹에서 `items`가 `[]`인지 확인하고, `[]`이면 먼저 파서(`src/modules/lol/parse.ts`)를 고친 뒤(새 픽스처 + 테스트) 배포하고 그 패치를 재처리합니다(7번 "틀렸을 때": `lol-patch.json`·`lol-patch-attempts.json` 삭제 → `run lol-patch`, `lol-patch-previous.json`은 유지).
- **같은 이름이 한 목록에 둘이면 상한까지 실패**: 파싱 결과에 같은 이름이 중복되면(챔피언·아이템 공통) Claude 응답 검증이 매번 실패해 `maxClaudeAttemptsPerVersion`을 다 쓰고 "Claude 시도 상한" 메시지로 멈추며, 아이템 절의 이상 하나가 챔피언 갱신까지 막습니다. 아직 실제로 나온 적은 없습니다. 증상은 같은 검증 실패 `lastError`가 3회 이어진 뒤 상한 메시지, 복구는 원문과 파서 결과를 확인해 파서를 고친 뒤 7번 재처리 절차입니다.
- **알려진 한계(그대로 둠)**: 아이템 블록에서 첫 `.change-title` 앞의 줄은 조용히 버려집니다(던지면 챔피언 갱신까지 막혀서).
- **알려진 한계(그대로 둠)**: 26.1처럼 본문 `title`이 영어(`Patch 26.1 Notes`)인 패치가 있어 API `patch.title`이 영어로 나갈 수 있습니다(웹은 `version`만 사용, 앱이 `patch.title`을 쓴다면 알려야 함).

## 썬데이 메이플 이미지 읽기 배포 뒤 확인 (2026-12-05)

- **무엇을**: `main` 병합 뒤 `docker compose build` 하고 웹·스케줄러를 **함께** 다시 만듭니다(`docker compose up -d --force-recreate web scheduler`). 설정 키(`claude.json`·`maple.json`)가 바뀌어 옛 이미지와는 시작하지 못합니다. 스케줄러가 뜨며 `maple-sunday`가 한 번 돌고 이번 주 공지가 있으면 Claude(haiku)를 한 번 부릅니다.
- **확인 방법**: `/api/status`의 `maple-sunday`에 `lastSuccessAt`, `/api/maple/sunday`의 `benefits`를 **공지 이미지와 직접 대조**합니다(12-06 공지(1424)는 수동 교정한 5줄과 비교). 몇 주 동안 매주 대조해 haiku가 틀리면 `tasks.maple-sunday.model`만 `sonnet`으로 바꿉니다.
- **안 될 때**: `lastError`가 `Claude 시도 상한(3회) — 수동 재처리 필요`이면 원인(`docker logs conative-uit-scheduler`)을 보고 `data/maple-sunday-attempts.json`을 지운 뒤 `run maple-sunday`. 새 공지 직후 잠깐 혜택이 비어(`[]`) 보이는 것은 정상입니다(먼저 저장 → Claude 뒤 채움).

## 썬데이 메이플 "지난주" 표시 (2026-12-02)

- `lastEvent`는 저장본에서만 채워집니다. **첫 "지난주 · 종료" 표시는 첫 썬데이 공지가 수집되고 그 이벤트가 끝난 뒤에야 나타납니다**(그 전에는 `lastEvent`가 `null`이라 기존 빈 문구). 배포 직후 바로 보이지 않는 것은 정상입니다.

## 접근 로그 축소 배포 뒤 확인 (2026-12-03)

- **무엇을**: `web`을 다시 만든 뒤(`docker compose up -d --force-recreate web`, 헬스체크 명령도 바뀌었으니 `build`까지) 접근 로그에 IP·헤더가 없는지 봅니다.
- **확인 방법**: 아무 요청(예: 브라우저로 사이트 열기) 뒤 `docker logs --tail 5 conative-uit-web`의 줄에 `remoteAddress`·`user-agent`·`headers`가 없고 `req`가 `id`·`method`·`url`(쿼리 없음), `res`가 `statusCode`만이며, 30초마다 헬스체크 줄(`/api/status`)이 쌓이지 않습니다. `docker compose ps`에서 `web`이 healthy. 이미 쌓인 옛 로그(json-file 10MB × 5)에는 IP·헤더가 남아 있으니 필요하면 컨테이너를 다시 만들어 비웁니다.

## 썬데이 메이플 앱 알림 켜기 (2026-12-09)

- **무엇을**: 새 공지를 저장한 뒤 FCM 주제 `maple-sunday`로 알림을 보냅니다. 서비스 계정 비밀 파일이 있어야 켜지고, 없으면 알림만 꺼집니다(수집·카드는 그대로). 앱이 같은 주제를 구독하는 새 빌드가 있어야 받을 수 있습니다.
- **순서**: ① 앱이 쓰는 Firebase 프로젝트에서 서비스 계정 키(JSON)를 만들어 `src/config/push-info.example.json`을 복사한 `src/config/push-info.json`에 `projectId`·`clientEmail`·`privateKey`를 넣고 `chmod 600`(메인 체크아웃의 설정 폴더 — 컨테이너가 읽기 전용으로 마운트) ② `main` 병합 뒤 스케줄러를 다시 만듭니다(`maple.json`에 새 키 `push`가 생겨 웹도 같은 설정을 읽으므로 **웹·스케줄러 모두** 다시 만듦). 다시 뜨면 작업이 한 번 돌아 `data/maple-sunday-push.json`을 만들고 **그 실행에서는 보내지 않습니다**(이미 올라온 공지는 표시만).
- **확인 방법**: `docker compose exec scheduler ls data/maple-sunday-push.json`(값은 읽지 않음), `/api/status`에 `maple-sunday-push`는 알림을 실제로 보내려 한 뒤에야 생깁니다(첫 알림 전에는 없음). 실제 수신은 다음 새 썬데이 공지(보통 금요일) 때 앱 새 빌드에서 확인합니다. 먼저 바로 확인하려면 `data/maple-sunday-push.json`의 `lastUrl`을 다른 값으로 바꾸고 `docker compose exec scheduler node dist/bin/scheduler.js run maple-sunday`(이번 주 공지가 있을 때, Claude가 불릴 수 있음).
- **안 될 때**: `maple-sunday-push`의 `lastError`: `FCM 토큰 교환 실패 (HTTP 4xx)`는 `clientEmail`·`privateKey` 확인(키가 폐기됐는지), `FCM 전송 실패 (HTTP 403/404)`는 서비스 계정 권한(FCM 전송)·`projectId`·Firebase Cloud Messaging API 사용 설정 확인, `FCM 서명 실패`는 `privateKey` 형식(줄바꿈 `\n`). 실패하면 `lastUrl`이 그대로라 60분 뒤 자동으로 다시 시도합니다.
