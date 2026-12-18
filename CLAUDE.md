# uit.conative — 연구실 친구들용 잡다한 정보 모음

대학 UIT 연구실 친구들이 요청한 정보를 모아 보여 주는 사이트입니다. 처음 둘은 **롤 패치노트 요약**(챔피언별 상향·하향·조정)과 **이번 주 썬데이 메이플**. 서비스 `https://uit.conative.dev`(2026-12-02 운영 시작, Cloudflare Tunnel → 운영자 맥의 `http://127.0.0.1:8070`, Docker 컨테이너). 원격 `https://github.com/devconative/uit.conative`(**public**).

- 같은 내용을 **conative 모바일 앱**이 이 서버의 GET API로 직접 읽어 홈 섹션(기본 꺼짐, 앱 더보기에서 켬)으로 보입니다. 앱 작업은 이 저장소 밖에서 하고, 이 저장소가 지킬 것은 **API 계약**(필드는 더하기만, 지우거나 이름을 바꾸지 않음)입니다.
- **독립 서비스**입니다. 다른 서비스의 코드·스케줄러·API에 기대지 않고, 필요한 뼈대는 이 저장소에 직접 둡니다.
- 시작 문서(먼저 읽기):
  - 설계 `docs/superpowers/specs/2026-12-01-uit-design.md`(구조와 규칙 절이 이 프로젝트의 작업 방식)
  - 구현 계획 `docs/superpowers/plans/2026-12-01-uit.md`(Task 1~8)
  - 2단계 계획 `docs/superpowers/plans/2026-12-02-uit-phase2.md`(Task 1~7)
  - 새 카드 더하기 `docs/adding-a-section.md`(수집 작업·API·웹·문서 순서와 체크리스트)
  - 앱 연동 안내 `docs/app-integration.md`(API 응답 예시와 웹 표시 규칙 — 앱 작업 세션에 넘기는 문서)
  - 롤 데이터 소스 조사 `docs/research/2026-12-01-lol-patch-sources.md`
  - 문서 목록·결정 이력 `docs/README.md`
- 지금 상태(2026-12-02): 1·2단계 완료·`main` 병합(12-10부터 `live`), **운영 중**(컨테이너 `conative-uit-web`·`conative-uit-scheduler`, 첫 LoL 수집 26.23 판정 대조 완료). 넥슨 Open API 키도 넣어 `maple-sunday`가 정상 수집합니다(개발 단계 키). 남은 일은 넥슨 실제 응답으로 테스트 픽스처 확인(`docs/backlog.md`). 이후 수정은 작업 트리(예: `.claude/worktrees/phase2`)에서.

## 작업 규칙

- 답변은 **한국어**. 작업마다 **Tier(1~3)를 선언**합니다. 이 프로젝트 구현은 **Tier 3**(opus 설계·검토 + sonnet 구현·QA, 서브에이전트 — 운영자 승인 2026-12-01).
- **작업(계획의 Task)마다 커밋**합니다. 커밋 메시지에 `Co-Authored-By`를 넣지 않습니다.
- **문서를 충실히** 씁니다: 코드·설정이 바뀐 작업마다 이 파일·`docs/`·`src/config/README.md`를 최신으로. 이 파일에는 매 세션 필요한 핵심만, 구현 세부는 `docs/reference.md`, 남은 일·운영자 작업은 `docs/backlog.md`, 결정은 `docs/README.md` 결정 이력.
- **public 저장소 문서 원칙**: 다른 비공개 저장소·로컬 경로·개인 정보를 참조하지 않고, 방식은 이 저장소 문서 안에서 직접 설명합니다.
- 작업이 끝나면 변경 내용·이유·파일·검증 결과·다음 할 일을 짧게 보고하고, 판단이 필요한 부분(새 문구·추측한 값·기본값)을 짚습니다.
- 추측성 방어 코드를 넣지 않습니다(실제로 일어나는 실패만 처리: 네트워크·timeout·페이지 구조 변경·CLI 실패·잘못된 JSON). 튜닝 값은 코드에 하드코딩하지 않고 `src/config/*.json`. `any` 금지. 새 npm 패키지는 꼭 필요할 때만(운영자에게 알림, 버전 고정).

## 브랜치와 커밋

- 전역 Git Branch Rules를 따릅니다. 이 저장소의 세부:
  - **개발은 `dev`, 운영은 `live`**, `dev` → `live` 한 방향. `live`에 직접 커밋하지 않습니다.
  - 메인 체크아웃은 컨테이너가 설정을 마운트하고 이미지를 빌드하는 곳이라 **`live`에 두고**, 파일 수정은 작업 트리(`git worktree add .claude/worktrees/<이름> -b worktree-<이름> dev`)에서 합니다.
  - 흐름: 커밋 → 작업 트리에서 `git rebase dev` → `git push . HEAD:dev` → `git push -u origin dev`. 끝나면 "라이브로 병합·푸시할까요?"라고 묻습니다.
  - `live` 병합은 메인 체크아웃에서 `git merge --ff-only dev` → `git push origin live`. 배포(`docker compose build`, 컨테이너 다시 만들기)는 따로 묻습니다.
- **비밀 값 파일은 git 제외**(`src/config/token-info.json`·`nexon-info.json`·`neople-info.json`·`push-info.json`, 모양만 `*.example.json`). 값은 출력·문서·로그·테스트 픽스처에 옮기지 않습니다(키 이름만).

## 구조 (Task 1에서 만듦)

- 패키지 루트 `src/`: `app.ts`, `bin/`(웹 `www.ts`, 스케줄러 `scheduler.ts`), `config/`(json), `front/`(React + Vite + CSS Modules), `interfaces/`, `modules/`, `routes/`, `test/`(vitest). npm 스크립트·컨테이너 `WORKDIR`은 `src/`, 경로는 `process.cwd()` 기준.
- 설정은 모두 `src/config/*.json` + 실행 인자 `--runtime`/`--runtime-base`(`.env`·환경 변수 없음). 키가 빠지거나 모르는 키가 있으면 시작하지 않습니다.
- 웹 서버는 **GET 전용**이고 `src/data/*.json`만 읽습니다. 스케줄러가 수집해 파일로만 씁니다(임시 파일 + rename, 프로세스 간 잠금 `src/data/.scheduler.lock`). **수집에 실패하면 덮어쓰지 않습니다.** 원문 URL·출처를 보존합니다.
- 작업: `lol-patch`(Riot 한국어 패치노트의 챔피언·아이템 변경 → 코드 파싱 + 숫자 방향 규칙(가격은 오르면 하향) → Claude Sonnet이 전체 검사·애매한 판정·한 줄 요약, 패치당 1회; 새 패치를 저장할 때 직전 패치를 `lol-patch-previous.json`에 하나만 보관), `maple-sunday`(넥슨 Open API `notice-event`, 키 필요; 공지 이미지가 있으면 **항상 Claude haiku가 이미지를 읽어** 혜택을 뽑음 — 공지당 시도 상한 3회, 새 공지는 Claude 전에 먼저 저장해 실패해도 이번 주 공지·이미지는 보임). **새 공지를 저장한 뒤 앱 알림(FCM 주제 `maple-sunday`)을 한 번 보냅니다**(첫 실행·이미 처리한 공지는 안 보냄, 실패해도 수집은 그대로, `push-info.json`이 없으면 알림만 꺼짐 — 주제·메시지 계약은 `docs/app-integration.md` "알림").
- API: `GET /api/dnf/servers`·`/search`·`/characters/:serverId/:characterId`(던파 캐릭터 조회, 네오플 키 `neople-info.json`, 없으면 이 경로만 503, 결과는 메모리 캐시만·IP 상한, `docs/reference.md`), `GET /api/lol/patch`, `GET /api/lol/patch/previous`(직전 패치 하나), `GET /api/maple/sunday`, `GET /api/status`.
- 웹: 카드 둘(LoL — 상향 ▲ 초록 / 하향 ▼ 빨강 / 조정 ● 중립, 칩을 누르면 요약 + 원문 변경 줄, 챔피언 아래 아이템 묶음, 이전 패치 하나 전환 버튼; 메이플 — 혜택 목록 + 공지 이미지 썸네일(누르면 전체 화면 확대)), 카드 머리에 신선도 줄("n 전 확인" / 없으면 "n 전 갱신", 실패 중이면 "⚠ 갱신 실패 중"), 하단 Riot 비공식 고지·넥슨 데이터 출처.

## Claude 구독 사용량

- 요약은 운영자의 Claude 구독으로 `claude` CLI를 부릅니다(모델·인자 `src/config/claude.json`, 프롬프트 `src/config/prompts/*.md`). **실제 CLI를 수동으로 부르지 않고 테스트는 `execFile` 모킹**. 같은 패치는 다시 처리하지 않습니다. 호출마다 stdout에 `[claude:usage] … cost=…` 줄, 구독 한도에 걸리면 stderr에 `[claude:limit] uit <문구>` 줄(감지할 때마다 한 줄, 중복 알림은 운영 모니터가 거름)을 남깁니다(상세 `docs/reference.md`).

## 운영 (Docker) — Task 8

- 이미지 하나(`Dockerfile`, 3단계: `claude` CLI를 고정 버전·SHA256 검증으로 받기 → 빌드 → `node:26.4.0-slim` 실행 이미지, 비root `node`, `WORKDIR /app/src`)를 `compose.yaml`의 `web`(기본 CMD `node dist/bin/www.js`)과 `scheduler`(`node dist/bin/scheduler.js`)가 씁니다. `src/config`는 이미지에 넣지 않고 읽기 전용으로 마운트합니다(비밀 파일 포함). 자세한 것은 `docs/reference.md` "Docker".
- 컨테이너 `web`(`127.0.0.1:8070`)·`scheduler`. 기동·배포는 운영자 맥의 운영 스크립트가 합니다(저장소 밖). 반영은 `live` 병합 뒤 웹·스케줄러를 각각 다시 만듭니다. 스케줄러는 다시 뜰 때 작업이 한 번 돌고 Claude를 부를 수 있습니다.
- 운영자 작업: `docs/backlog.md`의 "운영자가 할 일 (순서대로)" 참고.

## 검증 (완료라고 말하기 전에)

1. `cd src && npm run lint && npx vitest run && npx tsc -p . --noEmit`, 프론트 `cd src/front && npx tsc -b --force`.
2. 화면은 스크린샷으로 직접 봅니다(데스크톱 1440, iPhone 14 WebKit, 두 테마, 가로 넘침 0).
3. AI가 만든 문장(요약·판정)을 바꿨으면 원문과 대조합니다.
