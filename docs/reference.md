# 구현 참고

## 구조

```
src/
  app.ts            createApp(env?) — Express 앱(GET /api/status)
  bin/www.ts        웹 서버 진입점
  config/           runtime*.json, *.example.json, README.md(키 설명)
  interfaces/       Env, DataName, StatusData 등 공통 타입
  modules/          env(설정 로더), store(읽기·쓰기), logger, access-log, error-handler
  routes/           status
  test/             vitest
```

Task 2에서 추가: `bin/scheduler.ts`, `modules/scheduler/{index,lock,config}.ts`, `modules/collector/{jobs/index,services/http,services/status,services/claude}.ts`, `config/{schedule,claude}.json`. (이후 Task에서 `front/` 등이 추가됩니다.)

## 명령(`src/`에서)

| 명령                | 뜻                                  |
| ------------------- | ----------------------------------- |
| `npm run dev`       | tsx watch로 웹 서버                 |
| `npm start`         | 웹 서버                             |
| `npm run lint`      | ESLint(flat config) + Prettier 검사 |
| `npm run format`    | Prettier 적용                       |
| `npm test`          | vitest                              |
| `npm run typecheck` | `tsc -p . --noEmit`                 |

## 설정 로드

- `loadEnv({ runtime?, runtimeBase? })`는 부수 효과 없는 순수 함수입니다. 운영 코드는 `getEnv()`로 프로세스 인자(`--runtime`, `--runtime-base`)를 한 번 읽어 쓰고, 테스트는 `loadEnv`를 직접 부릅니다. 자세한 병합 규칙은 `src/config/README.md`.
- 데이터 폴더 주입: `createApp(env)`는 넘긴 `env.paths.data`를 쓰고, `readData(name, dir?)`·`writeData(name, value, dir?)`의 `dir` 기본값은 `getEnv().paths.data`입니다. 테스트는 `mkdtemp` 폴더를 넘겨 서로·운영 데이터와 섞이지 않습니다.
- `writeData`는 같은 폴더의 임시 파일에 쓰고 `renameSync`로 교체합니다.

## 스케줄러·잠금·상태·Claude 호출

- **실행**: `npx tsx bin/scheduler.ts`(상시: 시작 때 작업마다 1회, 이후 `intervalMin`마다), `npx tsx bin/scheduler.ts run <작업>`(1회 실행 뒤 종료, 실패면 종료 코드 1). 같은 작업이 아직 도는 중이면 그 틱은 건너뛰고, 실패해도 다음 틱은 계속 돕니다.
- **작업 등록표** `JOB_MODULES`(`modules/collector/jobs/index.ts`): `schedule.json`의 `module` 이름 → 함수. Task 4(`lol-patch`)·Task 5(`maple-sunday`)가 등록합니다. 등록 안 된 module이 있으면 스케줄러가 시작하지 않으므로 **Task 5까지는 `bin/scheduler.ts`가 시작을 거부하는 것이 정상**입니다.
- **잠금** `withLock(fn, { dir?, retryMs?, maxWaitMs?, heartbeatMs?, staleMs? })`: lease 방식입니다. `<paths.data>/.scheduler.lock`을 `wx`로 만들어 `{pid, hostname, at, token}`를 적습니다(정보용 — 판정에는 쓰지 않음). 쥔 쪽은 작업이 도는 동안 `heartbeatMs`마다 파일 mtime을 갱신하고, **mtime이 `staleMs`보다 오래되면** 주인이 죽은 것으로 보고 회수합니다(내용이 깨졌거나 비어 있어도 같음). 못 얻으면 `retryMs`마다 재시도하다 `maxWaitMs`를 넘기면 던집니다. 회수는 파일을 `.stale.*` 이름으로 rename해 치운 뒤 다시 오래됐는지 확인하고 지웁니다(그사이 다른 프로세스가 새로 만든 잠금이었다면 `link`로 되돌림) — 두 대기자가 서로의 새 잠금을 지우지 않게 하려는 것입니다. 끝나면 내 token인 잠금만 지웁니다. 데이터 폴더가 없으면 만듭니다.
  - **pid 확인을 쓰지 않는 이유**: 잠금은 영속 볼륨에 있어 컨테이너가 강제 종료되면 남는데, 새 컨테이너의 프로세스가 같은 pid(보통 1)를 얻어 "살아 있음"으로 오판해 영원히 기다릴 수 있고, 별도 컨테이너에서 도는 1회 실행은 pid 공간이 달라 살아 있는 잠금을 죽은 것으로 오판해 지울 수 있습니다.
  - 스케줄러는 SIGTERM·SIGINT를 받으면 타이머를 멈추고 쥔 잠금을 풀고 종료합니다. 수동 1회 실행은 `docker compose exec scheduler npx tsx bin/scheduler.ts run <작업>`이든 별도 `run` 컨테이너든 같은 잠금 파일로 직렬화됩니다.
- **상태** `recordStatus(작업, 오류?)`: 잠금 안에서 `status.json`을 갱신합니다. `lastRunAt`은 항상 갱신, 성공이면 `lastSuccessAt`만 갱신하고 `lastErrorAt`·`lastError`는 **그대로 둡니다**(마지막 실패 기록 보존; 지금 정상인지는 `lastSuccessAt`과 `lastErrorAt` 비교). 실패면 `lastErrorAt`·`lastError`(메시지)를 갱신합니다. `/api/status`로 공개되므로 오류 메시지에 비밀 값·CLI 출력 전문을 넣지 않습니다.
- **HTTP** `fetchText(url, headers?)`·`fetchJson<T>(url, headers?)`: 전역 `fetch` + `http.userAgent` + `AbortSignal.timeout(http.timeoutMs)`. 2xx가 아니면 `HttpError`(`status` 필드; 401/403 구분용)를 던집니다.
- **Claude 호출** `runClaudeJson(작업, 요청, 검증함수)`: 프롬프트 파일 + 요청 본문을 **stdin**으로 보내고(긴 본문이 인자 길이 제한에 걸리지 않게), 인자는 `claude.json`의 `args` + `--model <작업 모델>`. CLI 출력(`--output-format json`)의 `result` 문자열에서 ```json 울타리가 있으면 한 겹 벗기고 JSON으로 읽어 검증함수로 확인합니다. 토큰 없음·CLI 실패/timeout·`is_error`·JSON 아님·검증 실패는 모두 던집니다(`is_error`의 CLI 문구는 `/api/status`로 공개되므로 오류 메시지에 넣지 않고 stderr 로그에만 남김; 로그 길이 상한은 `claude.json` `logChars`)(작업은 실패로 기록되고 이전 데이터는 유지).
- **테스트**: `node:child_process`의 `execFile`을 모킹하고, 프롬프트는 `test/fixtures/prompts/`를 씁니다. 실제 CLI·실제 데이터 폴더는 건드리지 않습니다.

## LoL 패치노트 파서·방향 규칙 (`modules/lol/`)

순수 함수만 있습니다(네트워크·파일 쓰기 없음). 수집·Claude 검사는 Task 4.

- **`parsePatchList(html)`**: 목록 페이지(`/ko-kr/news/tags/patch-notes/`)의 `__NEXT_DATA__` → `props.pageProps.page.blades[type=articleCardGrid].items`에서 `{ title, url, publishedAt }`를 페이지 순서(최신 먼저) 그대로 돌려줍니다. **`url`은 절대 URL**(`https://www.leagueoflegends.com/ko-kr/news/game-updates/…`; 카드의 상대 경로에 사이트 주소를 붙임). 카드가 모두 패치노트인지는 보장되지 않으니 필터(제목·버전)는 Task 4가 합니다.
- **`parsePatchArticle(html)`**: 본문 페이지의 `__NEXT_DATA__` → `patchNotesRichText` 블레이드의 `richText.body`(HTML 문자열)를 `node-html-parser`로 읽습니다. `version`은 제목(`리그 오브 레전드 26.23 패치 노트` → `26.23`), `publishedAt`은 `displayedPublishDate`. 챔피언은 문서 순서로 훑다가 `h2#patch-champions`를 만난 뒤 다음 `h2` 전까지의 `.patch-change-block`만 모읍니다(아이템 절도 같은 블록 구조라서). 블록마다 `name`(`.change-title`), `context`(`blockquote.context`), `changes`(`<li>` 텍스트, 공백 정리, `⇒` 유지).
- **실패 처리**: `__NEXT_DATA__`·`patchNotesRichText`·제목의 버전이 없으면 **던집니다**(페이지 구조 변경 = 실제 실패, 이전 데이터 유지). 챔피언 절이 없으면 **던지지 않고 `champions: []`**를 돌려주므로 Task 4가 0명을 실패로 처리해야 합니다.
- **`lineDirection(줄, rules)`**: `⇒` 앞·뒤에서 숫자를 뽑아(천 단위 쉼표 `1,150`, 소수, `%`, 범위 `1,150~3,500`는 숫자 둘, 목록 `60/90/120`는 숫자 셋) 같은 자리끼리 비교합니다. 라벨(첫 `:` 앞)에 `lol.json`의 `lowerIsBetter` 문구가 있으면 부호를 뒤집습니다. 결과: 모두 같거나 오른 것만 있으면 `up`(상향), 내린 것만 있으면 `down`(하향), 오른 것과 내린 것이 섞이면 `mixed`. **`null`(코드로 판정 못 함)**: `⇒`가 없음, 이전·이후 숫자 개수가 다름(계수 신설·값 하나로 통일 등), 숫자가 모두 같음.
- **`championVerdict(줄 방향 목록)`**: **모든 줄이 같은 방향**일 때만 판정합니다. 모두 `up`이면 `buff`, 모두 `down`이면 `nerf`. 줄이 없거나 섞였거나(`mixed` 포함) 판정 못 한 줄(`null`)이 하나라도 있으면 `null`이며, 이때는 부분 힌트 없이 Claude가 판정합니다.
- **정확도 기준**: `test/lol-parse.test.ts`가 26.23(챔피언 13명, 25줄, 코드가 판정 못 한 줄 3개)의 챔피언별 결과를 고정합니다. 방향 규칙을 바꾸면 이 테스트가 먼저 깨집니다.
- **픽스처 갱신** `src/test/fixtures/lol/{list,patch-26-23,patch-26-22}.html`은 실제 페이지를 **수정 없이** 저장한 것입니다(Prettier 제외). 구조가 바뀌었는지 볼 때만 다시 받습니다(받으면 테스트의 기대값도 새 페이지에 맞춰 손으로 확인하고 고쳐야 함):

  ```sh
  cd src/test/fixtures/lol
  UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
  curl -sL -A "$UA" https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/ -o list.html
  curl -sL -A "$UA" https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes -o patch-26-23.html
  curl -sL -A "$UA" https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-22-notes -o patch-26-22.html
  ```

## API

| 경로              | 응답                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /api/status` | `data/status.json`, 없으면 `{ "jobs": {} }`. `jobs[작업] = { lastRunAt, lastSuccessAt, lastErrorAt, lastError }` |

GET 외 메서드는 404입니다. 정적 파일·SPA는 Task 7에서 붙입니다.
