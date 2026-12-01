# 남은 일

## 구현(계획 Task)

구현은 모두 끝났습니다(Task 1~8 1단계, `lol-patch` Claude 시도 상한 포함). 남은 것은 아래 운영자 작업(Task 8 2단계)과 `main` 병합뿐입니다.

## 운영자가 할 일 (순서대로)

명령은 저장소 루트(`compose.yaml`이 있는 곳)에서 실행합니다. 비밀 값은 아래 파일 외에는 어디에도 붙여 넣지 않습니다(채팅·문서·로그·명령 인자 포함).

> **알아 둘 점(2단계 Task 4)**: 이미 저장된 26.23(또는 그 이후 저장본)에는 `items`가 없어 웹이 아이템 묶음을 생략합니다. 아이템은 **다음 패치부터** 생기고, 지금 패치에 바로 넣으려면 "틀렸을 때"의 재처리 절차(저장 파일 삭제 후 `run lol-patch`, Claude 1회)를 쓰세요.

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

운영 스크립트(저장소 밖)가 다음 변수를 `docker compose`에 넘기게 합니다(모두 선택, 괄호는 기본값).

| 변수              | 뜻                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `UIT_PORT`        | 호스트 쪽 웹 포트(8070). `127.0.0.1`에만 열림                                                            |
| `UIT_CONFIG_DIR`  | 설정 폴더(`./src/config`). `/app/src/config`에 읽기 전용 마운트, 비밀 파일 포함                          |
| `UIT_DATA_VOLUME` | 수집 결과·잠금 파일 볼륨(`uit-data`). 이름 또는 호스트 경로(호스트 경로면 실행 사용자가 쓸 수 있어야 함) |
| `UIT_USER`        | 컨테이너 실행 사용자(`node`=uid 1000). 비밀 파일을 읽을 수 있어야 함                                     |
| `UIT_IMAGE`       | 이미지 이름(`uit-conative:local`)                                                                        |

- **확인 방법**: `docker compose config`에서 포트·볼륨·`user`가 의도한 값으로 풀려 있는지 봅니다(비밀 파일 내용은 나오지 않음).
- **안 될 때**: 변수가 비어 있으면 위 기본값이 쓰입니다. 포트가 이미 쓰이면 `UIT_PORT`를 바꾸고 Tunnel 대상도 같이 바꿉니다.

### 4. 빌드·웹 기동

- **명령**: `docker compose build` → `docker compose up -d web` → `curl -s 127.0.0.1:8070/api/status`
- **확인 방법**: `{"jobs":{}}`가 나오고, 브라우저에서 http://127.0.0.1:8070 을 열면 카드 둘이 빈 안내 문구("아직 패치 정보가 없어요" 등)를 보입니다. `docker compose ps`에서 `web`이 healthy.
- **읽기 권한 확인**(`web`이 뜬 뒤, 값은 출력하지 않음; token-info는 항상, nexon-info는 파일이 있을 때만): `docker compose exec web node -e "const fs=require('fs');for(const f of ['token-info','nexon-info'])if(f==='token-info'||fs.existsSync('config/'+f+'.json'))fs.accessSync('config/'+f+'.json',fs.constants.R_OK);console.log('ok')"` → `ok`
- **안 될 때**: 권한 확인이 실패하면 컨테이너는 uid 1000(`node`)으로 돌므로 리눅스 호스트에서는 파일 소유자도 맞아야 읽힙니다(Docker Desktop for Mac은 보통 가려 주지만 미검증). `chown`으로 소유자를 맞추거나 `UIT_USER="<호스트 uid>:<gid>"`를 운영 스크립트가 넘기고, `UIT_DATA_VOLUME`을 호스트 경로로 쓴다면 그 폴더도 그 사용자가 쓸 수 있어야 합니다. 그 밖에는 `docker compose logs web`. "index.html이 없다"는 프론트가 빌드되지 않은 것(`docker compose build`를 다시), 설정 키 누락·모르는 키는 시작 거부 메시지에 키 이름이 나옵니다. 이미지가 x64 맥에서 안 빌드되면 아래 "Claude Code에 맡길 수 있는 것"을 보세요.

### 5. Cloudflare Tunnel

- **무엇을**: Tunnel 공개 호스트 이름 `uit.conative.dev → http://127.0.0.1:8070`을 추가합니다.
- **확인 방법**: https://uit.conative.dev 가 열리고 4번과 같은 화면이 보입니다. `https://uit.conative.dev/api/status`도 `{"jobs":{}}`.
- **안 될 때**: 502면 `curl -s 127.0.0.1:8070/api/status`가 호스트에서 되는지, Tunnel이 같은 포트(`UIT_PORT`)를 가리키는지 확인합니다.

### 6. 스케줄러 기동

- **무엇을**: 스케줄러는 뜨자마자 작업(`lol-patch`·`maple-sunday`)을 한 번씩 돌립니다. 현재 LoL 패치를 처음 보므로 **Claude를 한 번 부릅니다**(구독 사용량).
- **명령**: `docker compose up -d scheduler` → `docker compose logs --tail 50 scheduler`(`[lol-patch] 26.xx 저장: 챔피언 N명`) → `curl -s 127.0.0.1:8070/api/status`
- **확인 방법**: `lol-patch`에 `lastSuccessAt`이 찍히고 웹 LoL 카드에 챔피언 칩이 보입니다. 넥슨 키가 없으면 `maple-sunday`만 `lastErrorAt`(키 없음)이고 정상입니다.
- **안 될 때**: "토큰이 없습니다"면 1번(`token-info.json`), CLI·검증 실패면 `lastError`를 봅니다. 같은 패치에서 Claude를 연달아 `maxClaudeAttemptsPerVersion`(기본 3)번 실패하면 "Claude 시도 상한 — 수동 재처리 필요"로 멈추니 원인을 고친 뒤 7번의 재처리 절차를 씁니다. **토큰이 없거나 틀려서 실패한 것도 시도 횟수를 소모합니다**(호출 전에 센다). 토큰을 고친 뒤에는 `data/lol-patch-attempts.json`을 지우고(7번 절차) 다시 실행하세요.

### 7. 첫 LoL 판정 대조

- **무엇을**: 웹 LoL 카드에서 챔피언마다 상향/하향/조정을 원문 패치노트(카드 아래 "원문 패치노트 보기" 링크)와 대조합니다. 칩을 누르면 그 챔피언의 요약과 원문 변경 줄이 펼쳐집니다.
- **확인 방법**: 상향·하향·조정이 원문 변경 줄의 방향과 맞으면 통과.
- **틀렸을 때**: 운영 데이터 볼륨의 `data/lol-patch.json`과 `data/lol-patch-attempts.json`을 지우고(**`data/lol-patch-previous.json`은 지우지 않습니다**; 볼륨 이름이면 `docker compose exec scheduler sh -c "rm -f data/lol-patch.json data/lol-patch-attempts.json"`, 호스트 경로면 그 폴더에서 직접) `docker compose exec scheduler node dist/bin/scheduler.js run lol-patch`(Claude를 한 번 부름, 그때까지 LoL 카드는 빈 안내; 스케줄러가 떠 있는 중에 실행해도 안전합니다 — 잠금이 순서대로 실행시킴). 프롬프트·규칙을 고쳤다면 **먼저 배포한 뒤에** 합니다. 어떤 챔피언이 어떻게 틀렸는지 Claude Code에 알려 주면 규칙·프롬프트를 개선합니다. 상한을 더 올리려면 `src/config/lol.json`의 `maxClaudeAttemptsPerVersion`.

### 8. `main` 병합 요청

- **무엇을**: 7번까지 이상이 없으면 Claude Code에 "main 병합해 줘"라고 합니다(`git merge --ff-only dev` + push, `CLAUDE.md` 규칙).
- **확인 방법**: `git log main -1`이 `dev`와 같고 원격 `main`이 갱신됩니다.
- **그 뒤**: 메인 체크아웃은 `main`에 두고(컨테이너가 설정을 마운트·이미지를 빌드하는 곳) 파일 수정은 작업 트리에서 합니다. 운영자는 반영 때마다 `docker compose build` 후 `web`·`scheduler`를 각각 다시 만듭니다(`docker compose up -d --force-recreate web scheduler`). 스케줄러는 다시 뜰 때 작업이 한 번 돌고 Claude를 부를 수 있습니다.

## 운영자가 정할 것

- `maxClaudeAttemptsPerVersion` 값(`src/config/lol.json`, 기본 3): 같은 패치에서 Claude를 몇 번까지 시도할지.
- 이미지뿐인 썬데이 공지를 혜택 `[]`로 저장하고 웹에 "혜택은 공지 원문에서 확인해 주세요"로 보이는 것이 괜찮은지.
- `maple-sunday`용 Claude 모델(현재 sonnet, `src/config/claude.json`의 `tasks.maple-sunday.model`).

## Claude Code에 맡길 수 있는 것

- `dev`를 origin에 push.
- `main` 병합(8번).
- 넥슨 키 발급 뒤 실제 응답으로 픽스처·필드 확인(2번).
- 운영 맥이 Intel(x64)이면 x64 이미지 확인: arm64에서만 검증했습니다. 비대화형 세션에서 x64 빌드를 시도했을 때 Docker Desktop 키체인 접근이 막혀 못 했으니, 필요하면 대화형 터미널에서 `docker buildx build --platform linux/amd64 .`를 실행해 보세요(첫 빌드에서 `claude --version`도 확인).

## 확인된 것

- 2026-12-02: 2026 시즌 첫 패치 26.1(`patch-26-1-notes`, 챔피언 34명·변경 103줄)을 파서·방향 규칙으로 통과(파서 변경 없음). 목록 필터가 26.x·25.x는 잡고 `2025.S1.x`는 건너뜀. 26.24는 아직 목록에 없음(나오면 목록 맨 앞에서 잡힘).
- 2026-12-01: 실제 Riot ko-kr 패치 목록·26.23 글을 Claude 없이 파싱해 통과(챔피언 13명, 변경 줄 25개, 규칙으로 판정 못 한 줄 4개).
- arm64 이미지 빌드, 컨테이너 안 `claude` CLI 2.1.330 실행, 웹 컨테이너 healthy.
