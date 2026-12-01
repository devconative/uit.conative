# 남은 일

## 구현(계획 Task)

- [x] Task 2: 스케줄러·잠금 파일·작업 상태(`status.json`) 기록·Claude CLI 호출·HTTP 도우미 (작업 등록표 `JOB_MODULES`는 비어 있어 `bin/scheduler.ts`는 Task 4·5에서 작업을 등록할 때까지 시작을 거부함)
- [x] Task 3: LoL 패치노트 파서 + 숫자 방향 규칙(`modules/lol/`, `config/lol.json`; 순수 함수, 수집은 Task 4)
- Task 4: Claude CLI 호출(`execFile`) + 패치당 1회 검사·요약, `GET /api/lol/patch`
- Task 5: 메이플 썬데이(넥슨 Open API `notice-event`), `GET /api/maple/sunday`
- Task 6: 챔피언 아이콘(Data Dragon) 연결
- Task 7: 웹(React + Vite) — 카드 둘, 정적 서빙·SPA, 출처 고지
- Task 8: Dockerfile·compose, 운영 시작

## 운영자 작업

- Cloudflare Tunnel: `uit.conative.dev → http://127.0.0.1:8070`
- 넥슨 Open API 키 발급
- 비밀 파일 배치(`src/config/token-info.json`·`nexon-info.json`, 권한 600; 모양은 `*.example.json`)
