# 설정(`src/config`)

설정은 모두 이 폴더의 json입니다. `.env`·환경 변수는 쓰지 않습니다. 키가 빠지거나 모르는 키가 있으면 서버가 시작하지 않습니다. 경로는 `process.cwd()`(= `src/`) 기준입니다.

## `runtime.json` (운영 기본값, git 포함)

| 키 | 뜻 |
|---|---|
| `server.nodeEnv` | 실행 환경 이름(`production`·`test` 등). 로그에 찍힘 |
| `server.port` | 웹 서버 포트(운영 8070) |
| `paths.data` | 스케줄러가 쓰고 웹이 읽는 데이터 폴더(`data/*.json`) |
| `paths.public` | 빌드된 웹 파일 폴더(Task 7에서 사용) |
| `paths.prompts` | Claude 프롬프트 폴더(`config/prompts`) |
| `ai.claudeBin` | `claude` CLI 실행 파일 이름·경로 |
| `ai.timeoutMs` | CLI 호출 제한 시간(ms) |
| `logging.level` | pino 로그 수준(`info`·`silent` 등) |
| `logging.access` | `true`면 요청 로그(pino-http) 출력 |

`runtime.json`에 `tokens`·`nexon` 키를 두면 시작하지 않습니다(비밀 값은 git 파일에 두지 않음).

## 비밀 값 파일 (git 제외, 권한 600)

모양은 `*.example.json`을 복사해 만듭니다. 값은 출력·문서·로그에 옮기지 않습니다.

| 파일 | 키 | 쓰임 |
|---|---|---|
| `token-info.json` | `claudeCodeOauthToken` | 컨테이너 안 `claude` CLI 인증(`Env.tokens.claudeCodeOauthToken`) |
| `nexon-info.json` | `apiKey` | 넥슨 Open API(`Env.nexon.apiKey`) |

파일이 없으면 해당 값은 `null`이고, 그 값이 필요한 작업은 건너뛰어 상태에 남깁니다(Task 2 이후).

## 실행 인자와 병합 순서

- `--runtime <파일>`: 위 모양의 파일을 **위에 깊게 병합**(일부 키만 적어도 됨).
- `--runtime-base <파일>`: `runtime.json` **대신** 기본값으로 쓸 파일(완전한 모양). 주면 비밀 파일을 **읽지 않아** `tokens`·`nexon` 값은 `null`입니다. 테스트는 `config/runtime.test.json`을 씁니다(포트 18070, 로그 꺼짐).
- 순서: 기본(`--runtime-base` 파일, 없으면 `runtime.json`) → `--runtime` 병합 → 모양 검사 → 비밀 파일 붙임(`--runtime-base`가 없을 때만).
- 예: `npx tsx bin/www.ts --runtime /경로/override.json`
