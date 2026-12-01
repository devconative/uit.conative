# 남은 일

## 구현(계획 Task)

- [x] Task 2: 스케줄러·잠금 파일·작업 상태(`status.json`) 기록·Claude CLI 호출·HTTP 도우미 (작업 등록표 `JOB_MODULES`는 비어 있어 `bin/scheduler.ts`는 Task 4·5에서 작업을 등록할 때까지 시작을 거부함)
- [x] Task 3: LoL 패치노트 파서 + 숫자 방향 규칙(`modules/lol/`, `config/lol.json`; 순수 함수, 수집은 Task 4)
- [x] Task 4: `lol-patch` 수집 작업(패치당 Claude 1회 검사·요약, Data Dragon `key` 매핑까지 포함해 `data/lol-patch.json` 저장).
- [x] Task 5: `maple-sunday` 수집 작업(넥슨 Open API `notice-event`, 본문 `li` 규칙 추출 + 비면 Claude). 남음: 실제 응답으로 픽스처 교체(키 발급 뒤)
- [x] Task 6: `GET /api/lol/patch`·`/api/maple/sunday`(없으면 빈 응답, 짧은 `Cache-Control`)
- 나중에: 챔피언 아이콘 표시(`key` 매핑은 Task 4에서 이미 저장됨, 웹 Task 7에서)
- Task 7: 웹(React + Vite) — 카드 둘, 정적 서빙·SPA, 출처 고지
- Task 8: Dockerfile·compose, 운영 시작

## 운영자 작업

- Cloudflare Tunnel: `uit.conative.dev → http://127.0.0.1:8070`
- 넥슨 Open API 키 발급(`nexon-info.json`). 키가 생기면 `notice-event`·`detail` 실제 응답으로 `src/test/fixtures/maple/`을 교체하고 필드 이름·본문 HTML 모양(특히 혜택이 `li`인지)을 확인. 키 값은 어디에도 옮기지 않음
- 비밀 파일 배치(`src/config/token-info.json`·`nexon-info.json`, 권한 600; 모양은 `*.example.json`)
