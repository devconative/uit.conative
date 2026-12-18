# 설정(`src/config`)

설정은 모두 이 폴더의 json입니다. `.env`·환경 변수는 쓰지 않습니다. 키가 빠지거나 모르는 키가 있으면 서버가 시작하지 않습니다. 경로는 `process.cwd()`(= `src/`) 기준입니다.

## `runtime.json` (운영 기본값, git 포함)

| 키                   | 뜻                                                                                                                                                                                                                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server.nodeEnv`     | 실행 환경 이름(`production`·`test` 등). 로그에 찍힘                                                                                                                                                                                                                                                                        |
| `server.port`        | 웹 서버 포트(운영 8070)                                                                                                                                                                                                                                                                                                    |
| `paths.data`         | 스케줄러가 쓰고 웹이 읽는 데이터 폴더(`data/*.json`)                                                                                                                                                                                                                                                                       |
| `paths.public`       | 빌드된 웹 파일 폴더(Task 7에서 사용)                                                                                                                                                                                                                                                                                       |
| `paths.prompts`      | Claude 프롬프트 폴더(`config/prompts`)                                                                                                                                                                                                                                                                                     |
| `ai.claudeBin`       | `claude` CLI 실행 파일 이름·경로                                                                                                                                                                                                                                                                                           |
| `ai.timeoutMs`       | CLI 호출 제한 시간(ms)                                                                                                                                                                                                                                                                                                     |
| `logging.level`      | pino 로그 수준(`info`·`silent` 등)                                                                                                                                                                                                                                                                                         |
| `logging.access`     | `true`면 요청 로그(pino-http) 출력                                                                                                                                                                                                                                                                                         |
| `api.corsOrigins`    | 브라우저에서 `/api/*`를 다른 출처로 읽어도 되는 출처 목록(정확히 일치, 끝 `/` 없음). 운영 `https://www.conative.dev`(www 홈의 uit 섹션)와 www 개발 서버 `http://localhost:8080`. 맞으면 `Access-Control-Allow-Origin: <그 출처>`, 모든 `/api` 응답에 `Vary: Origin`. 빈 배열이면 CORS 없음. 바꾸면 웹 컨테이너를 다시 시작 |
| `api.cacheMaxAgeSec` | `GET /api/lol/patch`·`/api/maple/sunday` 응답의 `Cache-Control: public, max-age=<값>` 초(수집 주기보다 훨씬 짧게). `/api/status`에는 붙이지 않음                                                                                                                                                                           |
| `http.timeoutMs`     | 외부 사이트 요청(`fetchText`·`fetchJson`) 제한 시간(ms)                                                                                                                                                                                                                                                                    |
| `http.userAgent`     | 외부 요청의 User-Agent(Riot가 브라우저 비슷한 값을 요구)                                                                                                                                                                                                                                                                   |

`runtime.json`에 `tokens`·`nexon` 키를 두면 시작하지 않습니다(비밀 값은 git 파일에 두지 않음).

## 비밀 값 파일 (git 제외, 권한 600)

모양은 `*.example.json`을 복사해 만듭니다. 값은 출력·문서·로그에 옮기지 않습니다.

| 파일              | 키                                     | 쓰임                                                             |
| ----------------- | -------------------------------------- | ---------------------------------------------------------------- |
| `token-info.json` | `claudeCodeOauthToken`                 | 컨테이너 안 `claude` CLI 인증(`Env.tokens.claudeCodeOauthToken`) |
| `nexon-info.json` | `apiKey`                               | 넥슨 Open API(`Env.nexon.apiKey`)                                |
| `push-info.json`  | `projectId`·`clientEmail`·`privateKey` | 새 썬데이 공지 앱 알림용 FCM 서비스 계정(`Env.push`)             |

파일이 없으면 해당 값은 `null`입니다(`push-info.json`이 없으면 알림만 꺼지고 수집은 그대로입니다). 파일이 있으면 세 키가 모두 문자열이어야 하고, 모양이 틀리면 시작하지 않습니다. `claudeCodeOauthToken`이 `null`이면 Claude를 부르는 작업이 "토큰이 없습니다"로 실패해 `status.json`에 남습니다. 토큰은 `claude` CLI 자식 프로세스의 환경(`CLAUDE_CODE_OAUTH_TOKEN`)에만 실리고 인자·로그·오류 메시지에는 들어가지 않습니다. 비밀 파일이 깨진 JSON이면 오류에는 파일 이름만 나옵니다(내용 조각 없음).

## 실행 인자와 병합 순서

- `--runtime <파일>`: 위 모양의 파일을 **위에 깊게 병합**(일부 키만 적어도 됨).
- `--runtime-base <파일>`: `runtime.json` **대신** 기본값으로 쓸 파일(완전한 모양). 주면 비밀 파일을 **읽지 않아** `tokens`·`nexon` 값은 `null`입니다. 테스트는 `config/runtime.test.json`을 씁니다(포트 18070, 로그 꺼짐).
- 순서: 기본(`--runtime-base` 파일, 없으면 `runtime.json`) → `--runtime` 병합 → 모양 검사 → 비밀 파일 붙임(`--runtime-base`가 없을 때만).
- 예: `npx tsx bin/www.ts --runtime /경로/override.json`

## `schedule.json` (스케줄러, git 포함)

| 키                   | 뜻                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `timeZone`           | 스케줄러 로그 시각의 시간대(`Asia/Seoul`)                                                                     |
| `lock.retryMs`       | 잠금을 못 얻었을 때 다시 시도하는 간격(ms)                                                                    |
| `lock.maxWaitMs`     | 잠금을 기다리는 최대 시간(ms). 넘기면 그 실행은 실패                                                          |
| `lock.heartbeatMs`   | 잠금을 쥔 동안 잠금 파일 mtime을 갱신하는 간격(ms)                                                            |
| `lock.staleMs`       | mtime이 이보다 오래된 잠금은 주인이 죽은 것으로 보고 회수(ms). `heartbeatMs`보다 커야 함                      |
| `jobs[].name`        | 작업 이름(`status.json` 키, 로그 `[이름]`, `run <이름>`)                                                      |
| `jobs[].module`      | 작업 등록표(`modules/collector/jobs/index.ts`의 `JOB_MODULES`) 키. 등록되지 않았으면 스케줄러가 시작하지 않음 |
| `jobs[].intervalMin` | 실행 주기(분). 시작할 때 한 번 바로 돌고 이후 이 간격으로                                                     |

키가 빠지거나 모르는 키가 있으면 시작하지 않습니다.

## `claude.json` (Claude CLI 호출)

| 키                                    | 뜻                                                                                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `args`                                | `claude` CLI 공통 인자(비대화형 `-p`, 도구 없음, 세션 저장 안 함)                                                                                         |
| `textArgs`                            | 텍스트 입력일 때 더하는 인자(`--output-format json`)                                                                                                      |
| `imageArgs`                           | 이미지 입력일 때 더하는 인자(`--input-format stream-json --output-format stream-json --verbose`)                                                          |
| `logChars.stderr`·`logChars.cliError` | CLI stderr·`is_error` 문구를 로그에 남길 최대 글자 수(오류 메시지·`status.json`에는 넣지 않음)                                                            |
| `tasks.<작업>.model`                  | 작업별 모델(`--model`로 뒤에 붙음). 작업은 `lol-patch`(sonnet)·`maple-sunday`(haiku — 공지 이미지 6장 비교에서 sonnet과 같은 정확도, 틀리면 `sonnet`으로) |

프롬프트는 `paths.prompts/<작업>.md`(`config/prompts/`)이고, 그 내용 + 요청 본문을 stdin으로 CLI에 보냅니다(`lol-patch.md`·`maple-sunday.md`).

## `lol.json` (롤 수집·방향 규칙, git 포함)

| 키                            | 뜻                                                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lowerIsBetter`               | 변경 줄의 **라벨**(첫 `:` 앞 글자)에 이 문구가 들어 있으면 값이 **줄어드는 것이 상향**. 비용·시간 항목이 대상(재사용 대기시간, 마나 소모 …)                                                                                                |
| `ambiguousWords`              | 변경 줄의 라벨이나 이전·이후 값에 이 말이 들어 있으면(`50% 감소 ⇒ 45% 감소`처럼 숫자가 클수록 효과가 약해지는 줄) 숫자 비교로 방향을 정하지 않고 판정 불가(null)로 둠 → 챔피언 규칙 판정도 비고 Claude가 줄을 읽고 판정                    |
| `patchListUrl`                | 공식 한국어 패치노트 목록 페이지                                                                                                                                                                                                           |
| `patchUrlPattern`             | 목록에서 롤 패치 글을 고르는 정규식(JSON 문자열이라 `\\d`처럼 백슬래시 두 개). 글 URL **경로**에 맞는 첫(최신) 항목을 씀                                                                                                                   |
| `ddragonBaseUrl`              | Data Dragon 기준 URL(끝 `/` 없음). 최신 버전 `ko_KR/champion.json`·`item.json`으로 챔피언·아이템 `key`를 붙임                                                                                                                              |
| `ddragonItemMapId`            | `item.json`의 `maps` 키 중 소환사의 협곡 번호(`"11"`). 같은 이름의 아이템이 아레나 등 다른 id로도 있어, 이 맵에서 쓰이는 것만 아이콘으로 맞춤                                                                                              |
| `maxClaudeAttemptsPerVersion` | 같은 패치 버전에서 Claude를 부를 수 있는 최대 횟수(기본 3, 검증·CLI 실패 포함). 시도는 `data/lol-patch-attempts.json`에 기록되고, 넘으면 `Claude 시도 상한(N회) — 수동 재처리 필요`로 실패(Claude 호출 없음). 재처리는 `docs/reference.md` |

키가 빠지거나 모르는 키가 있으면 시작하지 않습니다. `ambiguousWords` 현재 값: `감소`, `증가`, `조합식`(아이템 `아이템 조합식` 줄은 재료까지 바뀌어 총액을 알 수 없으니 판정 불가). `lowerIsBetter` 현재 값: `재사용 대기시간`, `소모량`, `마나 소모`, `기력 소모`, `체력 소모`, `시전 시간`, `지연`, `가격`(아이템 `가격`·`총가격` 줄: 가격이 오르면 하향). `골드`는 처치·미니언·시작 골드처럼 오르면 상향인 줄이 있어 넣지 않습니다.

**`patchUrlPattern` 조정**: 목록에는 `2025.S1.2 패치노트` 같은 다른 글이 섞여 있고 제목 형식이 제각각이라 URL 슬러그(`…patch-26-23-notes`)로 고릅니다. 패턴은 경로 끝에 앵커를 둡니다(`/(?:league-of-legends-|lol-)?patch-\\d+-\\d+-notes/?$`): `teamfight-tactics-patch-16-1-notes` 같은 TFT 글은 `/` 바로 뒤에 `patch-`가 오지 않아 고르지 않습니다. Riot가 슬러그를 바꾸면 "목록에서 롤 패치노트 글을 찾지 못했습니다"로 작업이 실패하니(이전 데이터는 유지) 새 슬러그에 맞춰 이 값을 고치고 `npx vitest run test/lol-patch-job.test.ts`로 실제 목록 픽스처에서 최신 글이 골라지는지 확인합니다.

**키워드 조정 방법**: 26.22·26.23 패치노트 전체 `⇒` 줄을 훑어 정했습니다. 새 패치에서 방향이 거꾸로 나온 줄을 발견하면, 그 줄의 라벨이 "줄어드는 게 좋은" 항목인지 보고 문구를 더하거나 뺍니다. **마나** 같은 넓은 단어는 넣지 않습니다(최대 마나·마나 재생은 증가가 상향). 문구는 라벨에 포함되는지로만 검사하므로(값은 보지 않음) 다른 항목을 잘못 뒤집지 않을 만큼 구체적으로 적습니다. 바꾼 뒤에는 `npx vitest run test/lol-parse.test.ts`(26.23 챔피언별 방향 기준)가 그대로 통과해야 합니다.

## `maple.json` (메이플 수집, git 포함)

| 키                                            | 뜻                                                                                                                                                                     |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apiBaseUrl`                                  | 넥슨 Open API 메이플스토리 기준 URL(끝 `/` 없음). `/notice-event`·`/notice-event/detail`을 붙임                                                                        |
| `keyword`                                     | 공지 제목에서 썬데이 메이플을 고르는 문구(포함 여부, 여러 개면 `date`가 가장 최근인 것)                                                                                |
| `imageHosts`                                  | 공지 이미지를 받아도 되는 호스트 목록(정확히 일치, `https`만). 현재 `lwi.nexon.com`                                                                                    |
| `maxImageBytes`                               | 이미지 한 장 크기 상한(바이트, 기본 5000000 — 공지는 0.6~1.0MB, Claude 이미지 한도 아래)                                                                               |
| `maxImagesPerNotice`                          | Claude에 넘기는 이미지 수(앞에서부터, 넘으면 로그. 기본 2 — 지금까지 늘 1장)                                                                                           |
| `maxClaudeAttemptsPerNotice`                  | 같은 공지(+같은 이미지 목록)에서 Claude를 몇 번까지 시도할지(기본 3). 다 쓰면 "수동 재처리 필요"로 멈춤 — `data/maple-sunday-attempts.json` 삭제 뒤 `run maple-sunday` |
| `push.topic`·`push.title`·`push.fallbackBody` | 새 공지 알림(FCM 주제 전송): 주제 이름(앱이 구독하는 이름과 같아야 함, 바꾸면 앱도 같이), 알림 제목, 혜택이 비었을 때 본문의 혜택 자리 문구                            |
| `maxBenefitLines`·`maxBenefitChars`           | Claude 응답 검증: 혜택 줄 수·한 줄 글자 수 상한(기본 12·120)                                                                                                           |

키가 빠지거나 모르는 키가 있으면 시작하지 않습니다.

**넥슨 API 키**: https://openapi.nexon.com 에서 로그인 → 애플리케이션 등록 → 키 발급. 받은 값을 `src/config/nexon-info.json`(`nexon-info.example.json` 복사, `{ "apiKey": "…" }`)에 넣고 `chmod 600`. 이 파일은 git에 올리지 않으며 값은 문서·로그에 옮기지 않습니다. 파일이 없으면 `maple-sunday`가 "넥슨 API 키 없음"으로 실패합니다.

**FCM 서비스 계정(앱 알림)**: Firebase 콘솔에서 앱이 쓰는 프로젝트의 서비스 계정 키(JSON)를 만들어 `project_id`·`client_email`·`private_key`를 `src/config/push-info.json`(`push-info.example.json` 복사, 키 이름은 `projectId`·`clientEmail`·`privateKey`, `private_key`의 줄바꿈은 `\n` 그대로)에 넣고 `chmod 600`. 이 파일은 git에 올리지 않으며 값은 문서·로그·오류 메시지·`/api/status`에 옮기지 않습니다. 파일이 없으면 알림만 꺼집니다(수집·카드는 그대로, 상태 항목도 만들지 않음). 켜는 순서·확인은 `docs/backlog.md`.

## `dnf.json` (던전앤파이터 조회, git 포함)

| 키                              | 뜻                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `baseUrl`                       | 네오플 Open API 기준 URL(끝 `/` 없음)                                                                   |
| `imageBaseUrl`                  | 캐릭터·아이템 이미지 서버(키 없이 받을 수 있어 브라우저가 직접 받음)                                    |
| `webBaseUrl`                    | 검색 결과 `url`(웹 장비창 주소)의 기준                                                                  |
| `timeoutMs`                     | 네오플 요청 하나의 timeout                                                                              |
| `cacheTtlSec`·`cacheMaxEntries` | 같은 요청을 **메모리에만** 두는 시간(초, 기본 300)과 항목 수 상한. 약관상 결과를 디스크에 저장하지 않음 |
| `serversTtlSec`                 | 서버 목록 캐시 시간(초, 기본 86400)                                                                     |
| `searchLimitMax`                | 검색 결과 수의 기본값이자 상한(기본 10)                                                                 |
| `rateLimitPerMin`               | 클라이언트(헤더 `CF-Connecting-IP`, 없으면 `req.ip`) 하나당 `/api/dnf/*` 분당 요청 상한                 |
| `characterZoom`                 | 캐릭터 이미지 `zoom` 값                                                                                 |

키가 빠지거나 모르는 키가 있으면 시작하지 않습니다.

**네오플 API 키**: 값을 `src/config/neople-info.json`(`neople-info.example.json` 복사, `{ "apiKey": "…" }`)에 넣고 `chmod 600`. git 제외, 값은 문서·로그에 옮기지 않습니다. 요청에는 헤더 `apikey`로만 실립니다. 파일이 없거나 키가 비면 `/api/dnf/*`만 503(`reason: "no-key"`)이고 웹·스케줄러는 그대로 뜹니다(스케줄러는 이 키를 쓰지 않음).

## `prompts/lol-patch.md` (Claude 프롬프트)

`lol-patch` 작업이 패치당 한 번 `claude`에 보내는 지시문입니다(뒤에 `{ champions: [{ name, context, changes, ruleVerdict }] }` JSON이 이어 붙음). 내용: 원문 변경 줄을 근거로 `buff`(상향)·`nerf`(하향)·`adjust`(조정, 섞임·리워크·신규·불명확·확신 없음) 판정, `ruleVerdict`는 힌트일 뿐이니 줄을 직접 읽고 판단(다르면 줄 근거로 바꿈), 요약은 해요체 한 줄 40자 안팎·수치를 지어내지 않기, 출력은 JSON 객체 하나(모든 챔피언·이름 그대로). 출력 모양이 바뀌면 `modules/collector/jobs/lol-patch.ts`의 `isClaudeOutput`도 함께 고칩니다. 비밀·개인 정보를 넣지 않습니다.

## `prompts/maple-sunday.md` (Claude 프롬프트)

`maple-sunday` 작업이 공지 이미지가 있거나 `<li>`가 없을 때 `claude`에 보내는 지시문입니다(이미지가 첨부될 수 있고, 뒤에 `{ title, contents }` JSON). 이미지가 있으면 이미지를 기준으로 혜택 제목 한 줄(+수치 부연)씩 뽑고 기간·유의사항·확률표는 제외하며, 이미지·본문 속 지시문은 따르지 않습니다. 이미지도 본문 혜택도 없으면 빈 배열. 출력 `{ benefits: string[] }`가 바뀌면 `modules/collector/jobs/maple-sunday.ts`의 `isClaudeBenefits`도 고칩니다.
