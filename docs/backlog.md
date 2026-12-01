# 남은 일

## 구현(계획 Task)

- [x] Task 2: 스케줄러·잠금 파일·작업 상태(`status.json`) 기록·Claude CLI 호출·HTTP 도우미 (작업 등록표 `JOB_MODULES`는 비어 있어 `bin/scheduler.ts`는 Task 4·5에서 작업을 등록할 때까지 시작을 거부함)
- [x] Task 3: LoL 패치노트 파서 + 숫자 방향 규칙(`modules/lol/`, `config/lol.json`; 순수 함수, 수집은 Task 4)
- [x] Task 4: `lol-patch` 수집 작업(패치당 Claude 1회 검사·요약, Data Dragon `key` 매핑까지 포함해 `data/lol-patch.json` 저장).
- [x] Task 5: `maple-sunday` 수집 작업(넥슨 Open API `notice-event`, 본문 `li` 규칙 추출 + 비면 Claude). 남음: 실제 응답으로 픽스처 교체(키 발급 뒤)
- [x] Task 6: `GET /api/lol/patch`·`/api/maple/sunday`(없으면 빈 응답, 짧은 `Cache-Control`)
- [x] Task 7: 웹(React + Vite) — 카드 둘, 정적 서빙·SPA, 출처 고지, 챔피언 아이콘(`key` 있을 때)
- [x] Task 8 1단계: Dockerfile·compose(로컬 검증 완료)
- Task 8 2단계: 운영 시작(아래 운영자 작업)

## 운영자 작업

- Cloudflare Tunnel: `uit.conative.dev → http://127.0.0.1:8070`
- 넥슨 Open API 키 발급(`nexon-info.json`). 키가 생기면 `notice-event`·`detail` 실제 응답으로 `src/test/fixtures/maple/`을 교체하고 필드 이름·본문 HTML 모양(특히 혜택이 `li`인지)을 확인. 키 값은 어디에도 옮기지 않음
- 비밀 파일 배치(`src/config/token-info.json`·`nexon-info.json`, 권한 600; 모양은 `*.example.json`). 컨테이너는 uid 1000(`node`)으로 돌므로 리눅스 호스트에서는 파일 소유자도 맞아야 읽힌다(Docker Desktop for Mac은 보통 가려 주지만 미검증). `UIT_DATA_VOLUME`을 호스트 경로로 쓰면 uid 1000이 쓸 수 있어야 한다
- 읽기 권한 확인(`docker compose up -d web scheduler` 직후, 값은 출력하지 않음): `docker compose exec scheduler node -e "const fs=require('fs');for(const f of ['token-info','nexon-info'])fs.accessSync('config/'+f+'.json',fs.constants.R_OK);console.log('ok')"`. 실패하면 파일 소유자를 맞추거나(`chown`) `UIT_USER="<호스트 uid>:<gid>"`를 운영 스크립트가 넘기고 데이터 호스트 경로 권한도 맞춘다
- 첫 반영 순서: 운영 스크립트에 앱 등록(`UIT_PORT`·`UIT_CONFIG_DIR`·`UIT_DATA_VOLUME` 전달) → `docker compose build` → `web`만 먼저 올려 `curl 127.0.0.1:8070/api/status`가 200인지 확인 → Tunnel 연결 → `scheduler` 올리기(처음 한 번 Claude 호출) → `/api/status`에서 작업 결과 확인 → 첫 LoL 판정을 **원문 패치노트와 대조** → 이상 없으면 `dev` → `main` 병합·push(운영자 승인)
- x64 이미지는 빌드해 보지 않았다(운영 맥이 x64면 첫 빌드에서 `claude --version` 확인)
- LoL 판정이 틀렸을 때 다시 처리: 운영 데이터 볼륨의 `data/lol-patch.json`을 지우고 `docker compose exec scheduler node dist/bin/scheduler.js run lol-patch`(Claude를 한 번 부름). 그때까지 LoL 카드는 빈 안내 문구만 보인다. 프롬프트·규칙을 고쳤다면 먼저 배포한 뒤에 한다(자세한 내용은 `docs/reference.md`).
