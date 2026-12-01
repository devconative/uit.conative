# 문서

| 문서 | 내용 |
|---|---|
| `../CLAUDE.md` | 매 세션 필요한 핵심 규칙·구조·운영 |
| `superpowers/specs/2026-12-01-uit-design.md` | 설계(왜·목표·비목표·구조와 규칙·방법·결정) |
| `superpowers/plans/2026-12-01-uit.md` | 구현 계획(Task 1~8) |
| `research/2026-12-01-lol-patch-sources.md` | 롤 패치노트 데이터 소스 조사(Riot HTML 구조·Data Dragon·위키 등 비교) |
| `reference.md` | 구현 세부·명령표·API 표 |
| `backlog.md` | 남은 일·운영자 작업 |

## 결정 이력

| 날짜 | 결정 | 이유 |
|---|---|---|
| 12-01 | 서브도메인 `uit.conative.dev`, 별도 public 저장소 | 같은 Cloudflare 영역에 Tunnel 한 줄, 친구들에게 이 저장소를 공개·기여 가능 |
| 12-01 | 보는 곳은 사이트 + conative 앱 홈 섹션, 알림 전달 없음 | 친구들이 직접 들어와서 봄 |
| 12-01 | 사람마다 섹션 켜기·정렬은 앱이 **기기마다 저장**(계정 없음), 앱에서 기본 꺼짐 | 계정·서버 저장 없이, 스토어 공개 앱의 다른 사용자에게 게임 정보가 섞이지 않게 |
| 12-01 | **독립 서비스**: 이 서버가 직접 수집하고 공개 GET API를 앱·웹이 함께 씀 | 장애·배포 분리, 공개 저장소에서 수집 코드까지 볼 수 있게(다른 서비스 스케줄러 경유·대리 API는 기각) |
| 12-01 | 롤 판정 = **코드 파싱 + 숫자 방향 규칙 → Claude Sonnet 전체 검사**, 화면 표기 **상향/하향/조정** | Riot 원문에 방향 표식이 없고 다른 소스는 부적합(조사), 정확도와 구독 사용량 둘 다 |
| 12-01 | Tier 3, 작업(Task)마다 커밋, 문서 충실히, public 문서는 외부 비공개 참조 없이 자체 설명 | 운영자 요청 |
| 12-01 | ESLint는 flat config(`src/eslint.config.js`), 의존성은 정확한 버전 고정 | ESLint 9부터 `.eslintrc`가 기본이 아님 |
| 12-01 | `Env.tokens.claudeCodeOauthToken`·`Env.nexon.apiKey`는 `string \| null`(비밀 파일이 없거나 `--runtime-base`면 `null`) | 테스트·작업 트리에서 비밀 없이 뜨게 하고, 필요한 작업이 건너뛰도록 |
| 12-01 | 설정 병합 순서: 기본(`--runtime-base` 또는 `runtime.json`) → `--runtime` → 모양 검사 → 비밀 파일(`--runtime-base`가 없을 때만) | 비밀이 git 파일·인자 파일로 새지 않게, 테스트가 비밀을 읽지 않게 |
| 12-01 | 개발 실행기는 `ts-node-dev` 대신 `tsx` | Node 26 호환이 불확실하고 유지보수가 느린 `ts-node-dev` 대신 `tsx`(`tsx watch`)를 씀 |
| 12-01 | 설정은 `getEnv()` 지연 읽기, 데이터 폴더는 `createApp(env)`·`readData/writeData`의 `dir` 인자로 주입 | 테스트가 각자 `mkdtemp` 폴더를 쓰게(전역 부작용 없음) |
