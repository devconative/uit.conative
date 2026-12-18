# 구현 참고

## 구조

```
src/
  app.ts            createApp(env?, now?) — Express 앱(/api 라우터 → 정적 → SPA 폴백)
  bin/              www.ts(웹 서버), scheduler.ts(스케줄러·`run <작업>`)
  config/           runtime*.json, schedule/claude/lol/maple.json, *.example.json, prompts/, README.md(키 설명)
  front/            React + Vite 웹(빌드 결과는 public/)
  interfaces/       Env, 데이터·설정 타입(백엔드·프론트 공유)
  modules/
    env.ts, store.ts, logger.ts, access-log.ts, error-handler.ts
    lol/            parse, direction, rules, ddragon (순수 파서·방향 규칙)
    maple/          sunday (공지 선택·혜택 추출)
    collector/      jobs/(lol-patch, maple-sunday, 등록표 index), services/(http, status, claude)
    scheduler/      index(주기 실행), lock, config
  routes/           lol, maple, status
  test/             vitest(fixtures/ 포함)
  dist/             `npm run build` 결과(git 제외)
  public/           `npm run build:front` 결과(git 제외)
```

## 명령(`src/`에서)

| 명령                | 뜻                                                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`       | (개발) tsx watch로 웹 서버                                                                                                              |
| `npm start`         | (운영과 같은) `node dist/bin/www.js` — 먼저 `npm run build`                                                                             |
| `npm run lint`      | ESLint(flat config) + Prettier 검사                                                                                                     |
| `npm run format`    | Prettier 적용                                                                                                                           |
| `npm test`          | vitest                                                                                                                                  |
| `npm run typecheck` | `tsc -p . --noEmit`                                                                                                                     |
| `npm run build`     | 백엔드를 `tsc -p tsconfig.build.json`으로 `dist/`에(테스트 제외). 실행은 `src/`에서 `node dist/bin/www.js`·`node dist/bin/scheduler.js` |

## 설정 로드

- `loadEnv({ runtime?, runtimeBase? })`는 부수 효과 없는 순수 함수입니다. 운영 코드는 `getEnv()`로 프로세스 인자(`--runtime`, `--runtime-base`)를 한 번 읽어 쓰고, 테스트는 `loadEnv`를 직접 부릅니다. 자세한 병합 규칙은 `src/config/README.md`.
- 데이터 폴더 주입: `createApp(env)`는 넘긴 `env.paths.data`를 쓰고, `readData(name, dir?)`·`writeData(name, value, dir?)`의 `dir` 기본값은 `getEnv().paths.data`입니다. 테스트는 `mkdtemp` 폴더를 넘겨 서로·운영 데이터와 섞이지 않습니다.
- `writeData`는 같은 폴더의 임시 파일에 쓰고 `renameSync`로 교체합니다.

## 스케줄러·잠금·상태·Claude 호출

- **실행**: 상시(시작 때 작업마다 1회, 이후 `intervalMin`마다)와 `run <작업>`(1회 실행 뒤 종료, 실패면 종료 코드 1). 로컬 개발(저장소의 `src/`)은 `npx tsx bin/scheduler.ts [run <작업>]`, **컨테이너 안은 `node dist/bin/scheduler.js [run <작업>]`만 됩니다**(운영 의존성에 tsx 없음). 같은 작업이 아직 도는 중이면 그 틱은 건너뛰고, 실패해도 다음 틱은 계속 돕니다.
- **작업 등록표** `JOB_MODULES`(`modules/collector/jobs/index.ts`): `schedule.json`의 `module` 이름 → 함수. `lol-patch`·`maple-sunday` 둘이 등록돼 있습니다. 등록 안 된 module이 `schedule.json`에 있으면 스케줄러가 시작하지 않습니다.
- **잠금** `withLock(fn, { dir?, retryMs?, maxWaitMs?, heartbeatMs?, staleMs? })`: lease 방식입니다. `<paths.data>/.scheduler.lock`을 `wx`로 만들어 `{pid, hostname, at, token}`를 적습니다(정보용 — 판정에는 쓰지 않음). 쥔 쪽은 작업이 도는 동안 `heartbeatMs`마다 파일 mtime을 갱신하고, **mtime이 `staleMs`보다 오래되면** 주인이 죽은 것으로 보고 회수합니다(내용이 깨졌거나 비어 있어도 같음). 못 얻으면 `retryMs`마다 재시도하다 `maxWaitMs`를 넘기면 던집니다. 회수는 파일을 `.stale.*` 이름으로 rename해 치운 뒤 다시 오래됐는지 확인하고 지웁니다(그사이 다른 프로세스가 새로 만든 잠금이었다면 `link`로 되돌림) — 두 대기자가 서로의 새 잠금을 지우지 않게 하려는 것입니다. 끝나면 내 token인 잠금만 지웁니다. 데이터 폴더가 없으면 만듭니다.
  - **pid 확인을 쓰지 않는 이유**: 잠금은 영속 볼륨에 있어 컨테이너가 강제 종료되면 남는데, 새 컨테이너의 프로세스가 같은 pid(보통 1)를 얻어 "살아 있음"으로 오판해 영원히 기다릴 수 있고, 별도 컨테이너에서 도는 1회 실행은 pid 공간이 달라 살아 있는 잠금을 죽은 것으로 오판해 지울 수 있습니다.
  - 스케줄러는 SIGTERM·SIGINT를 받으면 타이머를 멈추고 쥔 잠금을 풀고 종료합니다. 수동 1회 실행은 `docker compose exec scheduler node dist/bin/scheduler.js run <작업>`이든 별도 `run` 컨테이너든 같은 잠금 파일로 직렬화됩니다.
- **상태** `recordStatus(작업, 오류?)`: 잠금 안에서 `status.json`을 갱신합니다. `lastRunAt`은 항상 갱신, 성공이면 `lastSuccessAt`만 갱신하고 `lastErrorAt`·`lastError`는 **그대로 둡니다**(마지막 실패 기록 보존; 지금 정상인지는 `lastSuccessAt`과 `lastErrorAt` 비교). 실패면 `lastErrorAt`·`lastError`(메시지)를 갱신합니다. `/api/status`로 공개되므로 오류 메시지에 비밀 값·CLI 출력 전문을 넣지 않습니다.
- **HTTP** `fetchText(url, headers?)`·`fetchJson<T>(url, headers?)`: 전역 `fetch` + `http.userAgent` + `AbortSignal.timeout(http.timeoutMs)`. 2xx가 아니면 `HttpError`(`status` 필드; 401/403 구분용)를 던집니다. `fetchImage(url, { hosts, maxBytes })`: `https`이고 호스트가 허용 목록에 **정확히** 있어야 하며, `redirect: 'error'`, `content-type`이 png·jpeg·gif·webp, `content-length`와 실제 본문 모두 `maxBytes` 이하여야 `{ mediaType, data }`를 돌려줍니다. 오류 메시지에는 이미지 URL 전체 대신 호스트만 넣습니다(`/api/status`로 공개).
- **Claude 호출** `runClaudeJson(작업, 요청, 검증함수, { images? })`: 입력 방식이 둘입니다. **텍스트**(이미지 없음): 프롬프트 파일 + 요청 본문을 **stdin 문자열**로 보내고(긴 본문이 인자 길이 제한에 걸리지 않게), 인자는 `claude.json`의 `args` + `textArgs`(`--output-format json`) + `--model <작업 모델>`, stdout은 JSON 하나. **이미지**(`images: { mediaType, data }[]`): 인자는 `args` + `imageArgs`(`--input-format stream-json --output-format stream-json --verbose`) + `--model`, stdin은 한 줄 `{ type: 'user', message: { role: 'user', content: [image 블록들(base64), text 블록(프롬프트 파일 + 요청 본문)] } }`, stdout은 줄마다 JSON이라 **마지막 `type: "result"` 줄**을 읽습니다(없으면 던짐). 도구는 두 방식 모두 0개(`--tools ""`)입니다 — 파일 읽기 도구는 이미지 속 지시문으로 설정 폴더를 읽힐 위험이 있어 쓰지 않습니다. 텍스트 인자는 이 변경 전 lol-patch 인자와 원소가 같음(테스트로 고정). 이후 공통: `result` 문자열에서 ```json 울타리가 있으면 한 겹 벗기고 JSON으로 읽어 검증함수로 확인합니다. 토큰 없음·CLI 실패/timeout·`is_error`·JSON 아님·검증 실패는 모두 던집니다(`is_error`의 CLI 문구는 `/api/status`로 공개되므로 오류 메시지에 넣지 않고 stderr 로그에만 남김; 로그 길이 상한은 `claude.json` `logChars`)(작업은 실패로 기록되고 이전 데이터는 유지).
- **Claude 표준 로그 줄**(모니터가 읽음): CLI 호출이 JSON을 돌려주면(성공·`is_error`·종료 코드 1 모두) stdout에 `[claude:usage] model=<모델> cost=<total_cost_usd> usage=<JSON>` 한 줄을 남깁니다(실패한 호출도 비용이 들어서 `is_error` 검사 전에 기록; `total_cost_usd`가 없으면 생략). 구독 한도에 걸려 `is_error`의 `result`가 `/hit your .*limit/i`에 맞으면(종료 코드 0·1 모두, 종료 1이면 `execFile` 콜백의 stdout을 읽음) stderr에 `[claude:limit] uit <result 문구>` 한 줄을 감지할 때마다 남기며, 중복 알림은 운영 모니터(12시간 쿨다운)가 거릅니다. 구현은 `services/claude.ts`의 `logOutcome`.
- **테스트**: `node:child_process`의 `execFile`을 모킹하고, 프롬프트는 `test/fixtures/prompts/`를 씁니다. 실제 CLI·실제 데이터 폴더는 건드리지 않습니다.

## LoL 패치노트 파서·방향 규칙 (`modules/lol/`)

`parse.ts`·`direction.ts`·`rules.ts`는 순수 함수만 있습니다(네트워크·파일 쓰기 없음). 수집·Claude 검사는 아래 "`lol-patch` 수집 작업".

- **`parsePatchList(html)`**: 목록 페이지(`/ko-kr/news/tags/patch-notes/`)의 `__NEXT_DATA__` → `props.pageProps.page.blades[type=articleCardGrid].items`에서 `{ title, url, publishedAt }`를 페이지 순서(최신 먼저) 그대로 돌려줍니다. **`url`은 절대 URL**(`https://www.leagueoflegends.com/ko-kr/news/game-updates/…`; 카드의 상대 경로에 사이트 주소를 붙임). 카드가 모두 패치노트인지는 보장되지 않아(`2025.S1.2 패치노트` 등) 필터는 수집 작업의 `pickLatestPatch`가 합니다.
- **`parsePatchArticle(html)`**: 본문 페이지의 `__NEXT_DATA__` → `patchNotesRichText` 블레이드의 `richText.body`(HTML 문자열)를 `node-html-parser`로 읽습니다. `version`은 제목(`리그 오브 레전드 26.23 패치 노트` → `26.23`), `publishedAt`은 `displayedPublishDate`. 챔피언은 문서 순서로 훑다가 `h2#patch-champions`를 만난 뒤 다음 `h2` 전까지의 `.patch-change-block`만 모읍니다(아이템 절도 같은 블록 구조라서). 블록마다 `name`(`.change-title`), `context`(`blockquote.context`), `changes`(아래 "아이템" 항목의 공통 규칙: `li` + 목록·인용문 밖 `⇒` 단락 `<p>`, 문서 순서, 공백 정리, `⇒` 유지).
- **실패 처리**: `__NEXT_DATA__`·`patchNotesRichText`·제목의 버전이 없으면 **던집니다**(페이지 구조 변경 = 실제 실패, 이전 데이터 유지). 챔피언 절이 없으면 **던지지 않고 `champions: []`**를 돌려주며, 수집 작업이 0명을 실패로 처리합니다.
- **`lineDirection(줄, rules)`**: `⇒` 앞·뒤에서 숫자를 뽑아(천 단위 쉼표 `1,150`, 소수, `%`, 범위 `1,150~3,500`는 숫자 둘, 목록 `60/90/120`는 숫자 셋) 같은 자리끼리 비교합니다. 라벨(첫 `:` 앞)에 `lol.json`의 `lowerIsBetter` 문구가 있으면 부호를 뒤집습니다. **애매어**: 라벨이나 이전·이후 값에 `lol.json`의 `ambiguousWords`(`감소`·`증가`)가 있으면 바로 `null`(예 `미니언 대상 첫 중첩 피해량: 50% 감소 ⇒ 45% 감소`는 숫자가 줄었어도 상향이고, `재사용 대기시간 감소: 10% ⇒ 15%`는 `lowerIsBetter`로 뒤집으면 틀림). 결과: 모두 같거나 오른 것만 있으면 `up`(상향), 내린 것만 있으면 `down`(하향), 오른 것과 내린 것이 섞이면 `mixed`. **`null`(코드로 판정 못 함)**: `⇒`가 없음, 이전·이후 숫자 개수가 다름(계수 신설·값 하나로 통일 등), 숫자가 모두 같음.
- **`championVerdict(줄 방향 목록)`**: **모든 줄이 같은 방향**일 때만 판정합니다. 모두 `up`이면 `buff`, 모두 `down`이면 `nerf`. 줄이 없거나 섞였거나(`mixed` 포함) 판정 못 한 줄(`null`)이 하나라도 있으면 `null`이며, 이때는 부분 힌트 없이 Claude가 판정합니다.
- **정확도 기준**: `test/lol-parse.test.ts`가 26.23(챔피언 13명, 25줄, 코드가 판정 못 한 줄 4개)의 챔피언별 결과를 고정합니다. 방향 규칙을 바꾸면 이 테스트가 먼저 깨집니다. (26.23의 코드 판정 불가 줄은 `감소·증가` 애매어 규칙 이후 4줄.)
- **아이템**: `parsePatchArticle`은 `items`(챔피언과 같은 `{name, context, changes}`)도 돌려줍니다. `h2#patch-items`부터 다음 `h2` 전까지의 블록을 읽되, **한 블록에 아이템이 여럿**일 수 있어(26.22: 도란의 활·지배자의 피갑옷) `.change-title`마다 나눕니다. 변경 줄(챔피언·아이템 공통 규칙)은 `li`에 더해 `⇒`가 든 본문 단락(`<p>응징: … ⇒ …</p>`처럼 목록 밖에 적힌 줄, 인용문 안은 제외)도 문서 순서로 모읍니다. 26.22 챔피언 3줄(코르키·로크·럼블)이 해당합니다. `#patch-items`가 없으면 `items: []`(정상) — **26.1 같은 시즌 첫 패치는 신규·복귀·변경 아이템 절(`patch-new-items` 등)이 블록 없이 `h4`로 나뉜 다른 구조라 아직 읽지 않습니다**. 아이템 가격 줄(`가격`·`총가격`)은 `lowerIsBetter`라 오르면 하향, `아이템 조합식` 줄은 `ambiguousWords`라 판정 불가입니다. 가격 키워드는 `가격`(`총가격`·`조합 가격` 포함)만 넣었습니다: 26.1·26.22·26.23 픽스처에 `비용`이 든 `⇒` 줄은 없고, `골드`가 든 줄은 처치·미니언·시작 골드처럼 오르면 상향인 값이라 넣지 않았습니다(`조합 비용: … ⇒ …골드` 같은 줄이 실제로 나오면 그때 `lowerIsBetter`에 추가). 아이템이 0개이면 작업이 `[lol-patch] 26.x 아이템 0개 — …` 경고를 한 줄 남기고 챔피언만 정상 저장합니다.
- **확인한 패치(손으로 원문과 대조)**: 26.23(챔피언 13명·25줄), 26.22(챔피언 14명·45줄, 목록 밖 ⇒ 단락 3줄 포함), **26.1(2026 시즌 첫 패치, 2026-01-07: 챔피언 34명·103줄, 규칙 판정은 유나라·코르키·가렌 하향 3명뿐, 나머지 31명은 Claude 몫)**. 구조(`h2#patch-champions`, `.patch-change-block`, `__NEXT_DATA__` 경로)는 26.1에서도 같아 파서 변경 없음. 알아 둘 점: 26.1 본문 페이지의 `title`은 영어(`Patch 26.1 Notes`)이고 목록 카드는 한국어(`26.1 패치 노트`)라 API의 `patch.title`이 영어로 나갑니다. 목록 주소는 `patch-26-1-notes`·`patch-26-3-notes` 형태와 `league-of-legends-patch-26-4-notes` 형태가 섞여 있고 둘 다 `patchUrlPattern`에 맞습니다. 2025 시즌 첫 글(`2025.S1.x`, 주소 `patch-2025-s1-3-notes`·`patch-25-s1-2-notes`)과 `13.1B`·`10.17`(`patch-10-16b-notes`) 같은 비정형 글은 패턴에 맞지 않아 건너뜁니다(`B` 패치가 다시 나오면 건너뛰므로 그 패치는 수집되지 않음). 26.24는 2026-12-02 기준 목록에 없어(주소 404) 픽스처가 없습니다. 나오면 목록 맨 앞에서 잡히는지만 확인하면 됩니다.
- **픽스처 갱신** `src/test/fixtures/lol/{list,patch-26-23,patch-26-22,patch-26-1}.html`은 실제 페이지를 **수정 없이** 저장한 것입니다(Prettier 제외). 구조가 바뀌었는지 볼 때만 다시 받습니다(받으면 테스트의 기대값도 새 페이지에 맞춰 손으로 확인하고 고쳐야 함):

  ```sh
  cd src/test/fixtures/lol
  UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
  curl -sL -A "$UA" https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/ -o list.html
  curl -sL -A "$UA" https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes -o patch-26-23.html
  curl -sL -A "$UA" https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-22-notes -o patch-26-22.html
  ```

## `lol-patch` 수집 작업 (`modules/collector/jobs/lol-patch.ts`)

`runLolPatch(deps)`가 본체이고(설정·데이터 폴더·시계·로그·`fetchText`·`fetchJson`·`claude`를 주입), 작업 등록표에는 운영 기본값을 넣은 `lolPatchJob()`이 등록됩니다. 작업은 **실패하면 던지기만** 합니다. 잠금·상태(`status.json`) 기록은 `bin/scheduler.ts`의 `runJob`이 합니다.

1. 목록(`lol.json` `patchListUrl`)을 받아 `parsePatchList` → **`pickLatestPatch`**: URL 경로가 `patchUrlPattern`(정규식, 기본 `/(?:league-of-legends-|lol-)?patch-\d+-\d+-notes/?$`)에 맞는 첫 항목. 제목은 `26.21 패치 노트`·`[#1] 14.20 패치노트(수정)`처럼 제각각이고 `2025.S1.2` 같은 다른 글이 섞여 있어, 슬러그 쪽이 더 안정적이라 이를 씁니다. 맞는 글이 없으면 던짐.
2. 본문을 받아 `parsePatchArticle`(챔피언과 `items`). **저장된 `lol-patch.json`의 `patch.version`과 같으면 Claude도 쓰기도 없이 끝**(구독 사용량 보호). 챔피언 0명이면 던짐(페이지 구조 변경).
3. 챔피언·아이템마다 `lineDirection`·`championVerdict`로 `ruleVerdict`를 구한 뒤, **시도 상한을 확인하고**(`data/lol-patch-attempts.json`의 `{ version, attempts }`, 버전이 바뀌면 0부터) 횟수를 **먼저 1 올려 저장한 다음** Claude를 부릅니다(호출 중 프로세스가 죽어도 센다). `attempts`가 `lol.json`의 `maxClaudeAttemptsPerVersion`에 이미 닿았으면 Claude를 부르지 않고 `Claude 시도 상한(N회) — 수동 재처리 필요`로 던집니다(`/api/status`에 남음). 성공하면 `lol-patch.json`이 저장돼 같은 버전은 2단계에서 일찍 끝나므로 attempts 파일은 그대로 둡니다.
4. Data Dragon `ddragonKeys`(`versions.json` 한 번, 최신 버전 `ko_KR/champion.json`의 한국어 `name` → `id`, 아이템이 있으면 `ko_KR/item.json`의 `name` → 아이템 번호)로 `key`를 붙입니다. 이름이 **정확히 같을 때만** 맞추고 못 맞춘 이름은 `key: null`. 같은 이름의 아이템이 여러 id로 있어(예: 지배자의 피갑옷 `2501`과 아레나용 `447111`, 벼락폭풍검 `6699`와 `226699`) `lol.json`의 `ddragonItemMapId`(소환사의 협곡 `"11"`) 맵에서 쓰이는 것만 보고, 그래도 여럿이면 `item.json`에서 먼저 나온 것을 씁니다. 26.22·26.23 픽스처의 아이템 이름 3개(벼락폭풍검·도란의 활·지배자의 피갑옷)는 실제 `item.json`(16.23.1)에서 모두 맞았습니다. **Data Dragon 실패는 작업 실패가 아닙니다.** `versions.json`(한 번)이 실패하면 챔피언·아이템 모든 `key`가 `null`이고, `champion.json`·`item.json`은 따로 받아 하나가 실패해도 다른 쪽 키는 남습니다(실패한 쪽만 `null`, 로그만 남김, 아이콘 없이 이름만).
5. 쓰기 직전(Claude 검증·Data Dragon까지 끝난 뒤)에 기존 `lol-patch.json`이 있으면(버전은 위에서 이미 다름을 확인) 그것을 **`data/lol-patch-previous.json`으로 먼저 저장**하고, 이어서 새 `data/lol-patch.json`을 씁니다(둘 다 임시 파일 + rename). 현재 파일이 없으면(재처리) 이전 파일은 건드리지 않습니다. 앞 단계가 실패하면 두 파일 모두 그대로입니다. 두 쓰기 사이에 죽으면 이전=현재=옛 패치가 되지만 현재 파일의 버전이 옛 것이라 다음 실행이 같은 처리를 다시 해 바로잡습니다. `updatedAt`은 실행 시각, `patch.url`은 목록의 글 URL, `title`·`publishedAt`·`version`은 본문에서.

- **Claude 계약(호출은 여전히 패치당 1회)**: 입력은 `{ champions: [{ name, context, changes: string[], ruleVerdict: 'buff'|'nerf'|null }], items: [같은 모양] }`(모든 챔피언·아이템, 아이템이 없으면 `items: []`), 출력은 `{ champions: [{ name, change: 'buff'|'nerf'|'adjust', summary }], items: [{ name, change, summary }] }`. 아이템은 가격이 오르면 하향이라고 프롬프트에 적혀 있고(`ruleVerdict`는 힌트, 확신 없으면 `adjust`), 아이템 방향 규칙은 챔피언과 같은 `lowerIsBetter`("가격" 포함)·`ambiguousWords`입니다. 프롬프트는 `config/prompts/lol-patch.md`. 검증기 `isClaudeOutput`이 객체 아님·챔피언 **또는 아이템** 이름 빠짐/모름/중복·**`items` 키 없음**(아이템이 0개인 패치도 `items: []`를 요구)·`change` 허용 밖·빈 요약 또는 문자열 아님을 거부하고, 거부되면 던져서 **아무것도 쓰지 않습니다**(이전 파일 유지).
- **`decidedBy`**: `ruleVerdict`가 있고 Claude의 `change`와 같을 때만 `'rule'`, 그 외(규칙 `null`이거나 Claude가 다르게 판정)는 `'llm'`. 규칙이 있는데 다르면 `[lol-patch] 규칙 buff ≠ Claude adjust: 이름`을 로그에 남깁니다. 아이템은 접두어가 붙어 `[lol-patch] 아이템 규칙 buff ≠ Claude adjust: 이름`. 최종 `change`는 항상 Claude 값(챔피언·아이템 공통).
- **`changes`**: `[{ text, direction }]` — `text`는 원문 줄 그대로, `direction`은 `lineDirection` 결과(`up|down|mixed|null`). `context`는 파서가 뽑은 원문 설명.
- **실패 조건 요약**(모두 던짐, 쓰지 않음): 목록에 패치 글 없음·페이지 구조 변경(`__NEXT_DATA__`·본문 없음)·챔피언 0명·Claude 토큰 없음/CLI 실패/깨진 JSON/검증 실패. HTTP 실패도 마찬가지(Data Dragon만 예외).
- **Claude 사용량**: 새 패치 1개당 1회. 같은 버전은 주기마다(`schedule.json`의 `intervalMin`) 돌아도 목록·본문 요청만 하고 Claude는 부르지 않습니다. 스케줄러가 다시 뜰 때도 저장된 버전이 같으면 부르지 않습니다. 단, 검증·CLI 실패로 저장되지 못한 패치는 다음 주기에 다시 부르되 **버전당 최대 `maxClaudeAttemptsPerVersion`회(기본 3)**까지이며, 넘으면 수동 재처리 전까지 부르지 않습니다.
- **판정이 틀렸을 때 다시 처리하기**: 같은 버전은 다시 처리하지 않으므로, 운영 데이터 볼륨의 `data/lol-patch.json`과 `data/lol-patch-attempts.json`을 둘 다 지우고(상한에 닿아 멈춘 경우에도 같은 절차, 상한을 올리려면 `lol.json`의 `maxClaudeAttemptsPerVersion`을 고쳐 배포) `docker compose exec scheduler node dist/bin/scheduler.js run lol-patch`를 실행합니다(Claude를 한 번 부름). 그때까지 카드는 "아직 패치 정보가 없어요" 안내로 보입니다. **`data/lol-patch-previous.json`은 지우지 않습니다**(현재 파일이 없으면 작업이 이전 파일을 건드리지 않아 "이전 패치" 버튼이 그대로 유지되고, 웹은 현재가 비어 있어도 안내 문구 아래에 그 버튼을 보여 줍니다). 재처리로 현재 파일을 지운 사이에 더 새 패치가 올라오면 재처리하려던 버전은 건너뛰고(새 버전이 현재가 되고) 이전 파일은 그대로입니다 — 이전은 하나만 보관하는 설계입니다. 프롬프트·규칙을 고쳤다면 먼저 배포한 뒤에 합니다.
- **테스트** `test/lol-patch-job.test.ts`: 26.23 픽스처, 가짜 `fetchText`·`fetchJson`·`claude`(가짜 Claude는 받은 검증기를 자기 응답에 실제로 돌림). 실제 CLI·네트워크는 부르지 않습니다.

## `maple-sunday` 수집 작업 (`modules/collector/jobs/maple-sunday.ts`, 순수 추출 `modules/maple/sunday.ts`)

흐름: 키 확인 → `GET {apiBaseUrl}/notice-event`(헤더 `x-nxopen-api-key`) → `findSunday`(제목에 `maple.json` `keyword`가 있고 **이벤트가 아직 끝나지 않은**(`date_event_end` ≥ 지금) 공지 중 `date`가 가장 최근) → 없으면 `{ updatedAt, event: null, lastEvent }` 저장(실패 아님) → 있으면 `notice-event/detail?notice_id=` → `extractBenefits`(본문 HTML의 `li` 글, 공백 정리·중복 제거) → `extractImages`(본문 HTML의 `<img src>`, 문서 순서·공백 정리·중복 제외, **`https://` 절대 URL만** — `//host/…` 같은 상대 URL은 변환하지 않고 뺌) → `{ title, url, startsAt, endsAt, benefits, images }`를 `event`로 저장(`startsAt/endsAt`은 `date_event_start/end` 값 그대로).

지난주 보존(`lastEvent`): 넥슨 목록에는 **진행 중인 이벤트만** 있어서 끝난 이벤트는 우리 저장본에서 넘겨 둡니다. 공지가 없으면 저장돼 있던 `event`(없으면 `lastEvent`)를 `lastEvent`로 옮겨 쓰고, 다른 `url`의 새 이벤트가 나오면 저장돼 있던 `event`가 `lastEvent`가 되며, 같은 이벤트를 다시 받으면 `lastEvent`는 그대로입니다. `lastEvent`가 없는 옛 파일은 `null`로 읽습니다. 실패하면 파일을 덮어쓰지 않는 규칙은 그대로입니다. "끝났는지"는 `hasEnded(endsAt, now)`(`modules/maple/sunday.ts`) 한 곳에서 판단하고 `findSunday`와 라우터가 함께 씁니다.

- 선택 규칙: 종료 전인 공지만 "이번 주"로 봅니다. 월~목 이번 주 공지가 나오기 전에는 지난주 공지가 이미 끝났으므로 `event: null`입니다. 공지는 보통 금요일에 공개되고 금요일이 공휴일이면 목요일에 공개되는데, 요일을 코드에 박지 않고 종료 시각만 보므로 두 경우 모두 공개되는 즉시 잡힙니다.
- **혜택 읽기(2026-12-05)**: 공지 본문은 2026-08 이후 세로로 긴 PNG 한 장이고 `li`가 없으며, 숨김 검색용 글(`p.b_srch`)은 혜택 일부만 담습니다(조사: `docs/research/2026-12-05-maple-sunday-images.md`). 그래서 **이미지가 있으면(앞에서 `maxImagesPerNotice`장) 항상** 내려받아(`fetchImage`, `imageHosts`·`maxImageBytes`) Claude(haiku, 이미지 모드)가 읽습니다. 본문 글(`<li>` 결과 포함)은 `{ title, contents }`로 참고만 합니다. 이미지가 없으면 `<li>`가 있을 때 규칙 결과로 끝, 없으면 텍스트 모드 Claude. 저장하는 `images`는 이미지 전부이고 Claude에 넘기는 것만 상한만큼입니다.
- **먼저 저장**: Claude가 필요하면 호출 전에 이벤트(제목·기간·이미지, 혜택은 저장본이 같은 url이면 그 혜택, 아니면 `<li>` 결과 — 보통 `[]`)를 저장합니다. Claude가 실패해도 카드에는 이번 주 공지·이미지가 보이고("혜택은 공지 원문에서 확인해 주세요"), 작업은 실패로 기록됩니다(⚠). `lastEvent` 회전은 기존 규칙 그대로.
- **공지당 시도 상한**(`maxClaudeAttemptsPerNotice`): 비공개 `data/maple-sunday-attempts.json` = `{ key, attempts, done }`, `key = JSON.stringify({ url, images(Claude에 넘길 URL 목록) })`. 규칙: 기록 없음·key 다름 → 시도 0에서 호출 / 같은 key·`done=false`·상한 미만 → 호출(시도 +1을 **호출 직전**에 기록) / 같은 key·`done=false`·상한 이상 → 호출 없이 이벤트만 저장하고 `Claude 시도 상한(N회) — 수동 재처리 필요`를 던짐 / 같은 key·`done=true`·저장본 url이 같음 → 저장된 혜택 재사용(호출 없음) / `done=true`인데 저장본이 없거나 url이 다름 → 시도 0에서 다시 호출. 성공하면 `done: true`. 이미지 다운로드 실패는 시도를 소모하지 않고(다운로드 → 기록 +1 → 호출 순서), 이미지 모드에서 `benefits: []`는 **실패**(시도 소모)이며 텍스트 모드에서 `[]`는 정상입니다.
- **응답 검증**: `isClaudeBenefits` + 줄 수 ≤ `maxBenefitLines`, 줄 길이 ≤ `maxBenefitChars`(이미지 속 글이 긴 문장을 끼워 넣는 것 방지), 이미지 모드는 1줄 이상. 실패하면 던집니다.
- **재처리 방법**: 운영 데이터 폴더의 `maple-sunday-attempts.json`을 지우고(저장된 이벤트의 혜택까지 다시 읽으려면 `maple-sunday.json`도) `docker compose exec scheduler node dist/bin/scheduler.js run maple-sunday`. 단 시도 기록만 지우면 `done` 재사용이 없어져 Claude를 다시 부릅니다.
- `images`(2026-12-03): 혜택 재사용 분기에서도 이번 detail에서 새로 뽑고(Claude 재호출 없음) 새로 만드는 event에는 항상 넣습니다. 옛 저장본에는 없어서 라우터가 `event`·`lastEvent` 응답에 `images ?? []`를 채웁니다(`MapleSundayResponse`는 `images: string[]` 필수). 이미지 URL은 넥슨 이미지 서버(`lwi.nexon.com`)이며 웹·앱이 직접 요청하고 이 서버는 저장·중계하지 않습니다.
- **새 공지 알림**(`notifyNewNotice`, `modules/maple/push.ts`·`modules/collector/services/fcm.ts`): 이번 주 공지를 저장한 **뒤에** 보냅니다. 비공개 `data/maple-sunday-push.json` = `{ updatedAt, lastUrl }`(`lastUrl` = 알림을 처리한 마지막 공지 `url`, 공지가 없었으면 `null`). 규칙: 기록 파일이 없는 **첫 실행은 보내지 않고** 지금 공지(없으면 `null`)를 `lastUrl`로 표시만 합니다(배포·키 추가 직후 이미 올라온 공지로 알림이 가지 않게) / 공지 `url`이 `lastUrl`과 같거나 공지가 없으면 보내지 않음 / 다른 공지면 한 번 보내고 **보낸 뒤에만** `lastUrl`을 갱신. 전송 실패는 던지지 않고(수집 결과는 이미 저장됨) 상태 항목 `maple-sunday-push`(수집 작업 `maple-sunday`와 별개 — 알림 실패가 카드의 "갱신 실패" 표시를 켜지 않게)에 고정 문구(`FCM 토큰 교환 실패 (HTTP n)`·`FCM 전송 실패 (HTTP n)`·`FCM 서명 실패(privateKey 형식 확인)`·`… 실패(네트워크·timeout)`·`FCM 토큰 응답 형식 오류`)만 남기고 `lastUrl`을 그대로 둬 다음 실행(60분 뒤)이 다시 시도합니다. `push-info.json`이 없으면(`Env.push === null`) 이 단계를 통째로 건너뜁니다(기록·상태 없음). 혜택이 아직 안 정해졌으면(이미지 읽기 중이거나 실패해 위 단계에서 던짐) 이 단계에 닿지 않으므로 **혜택이 정해진 뒤 다음 실행에서** 보내고, 이미지에서 혜택을 못 읽어 `benefits: []`로 정상 저장된 경우(텍스트 모드)에는 설정 `push.fallbackBody`로 보냅니다. 메시지: 제목 `push.title`, 본문 `기간 · 혜택 첫 줄`(기간은 웹 카드 머리와 같은 표기, 시간대는 `schedule.json`의 `timeZone`), `data` = `{ kind: "maple-sunday", url: <공지 원문 URL> }`. FCM 전송은 HTTP v1이고 새 패키지 없이 `node:crypto`·`fetch`로 합니다: 서비스 계정 JWT(RS256) → `oauth2.googleapis.com/token`에서 액세스 토큰 교환 → `fcm.googleapis.com/v1/projects/<projectId>/messages:send`에 주제 전송. **전송은 재시도하지 않습니다**(응답을 못 받은 채 다시 보내면 같은 알림이 두 번 갈 수 있음). 오류에는 키·projectId(전송 URL에 들어 있음)·응답 본문을 싣지 않습니다(`FcmError` 고정 문구). 알림이 가려면 앱이 같은 주제를 구독해야 하며 기기 정보는 이 서버로 오지 않습니다. 한계: 전송 직후·기록 전에 프로세스가 죽으면 같은 알림이 한 번 더 갈 수 있습니다.
- 실패(모두 던져 `status.json`에 남고 이전 파일은 그대로): 키 없음(`넥슨 API 키 없음`, 요청 없음), 401·403(`키가 거부됐습니다` — 만료·권한), 그 밖의 HTTP·네트워크 오류, Claude 실패. 키는 헤더에만 실리고 로그·오류·상태 문구에 들어가지 않습니다.
- 확인한 API 모양: **문서 페이지가 JS 렌더링이라 자동으로 읽지 못했고 키도 없어 실제 응답을 보지 못했습니다.** 코드는 `event_notice[]`(항목 `title`·`url`·`notice_id`·`date`·`date_event_start`·`date_event_end`)와 상세 `contents`(HTML)를 가정합니다(`interfaces/index.ts`의 `NoticeEvent`·`NoticeEventDetail`). 키가 생기면 실제 응답으로 검증합니다.
- 실제 공지 모양(공개 사이트 확인): 2026-11 공지는 본문에 혜택이 글로 있음(예 2026-11-29 "주문의 흔적 강화 비용 50% 할인", "사냥을 통해 획득할 수 있는 솔 에르다 2배 증가"). 그러나 2026-08 이후는 본문이 이미지 한 장뿐이라 위처럼 이미지를 읽습니다(2025-09-14 공지도 이미지 한 장).

## API

앱과 웹이 읽는 **계약**입니다. **필드는 더하기만** 하고 지우거나 이름을 바꾸지 않습니다. 시각은 ISO 8601 문자열입니다.

| 경로                          | 응답(저장 파일이 있을 때. maple은 아래 끝난 이벤트 규칙 외에는 그대로)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 파일 없을 때                                        | 캐시                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------- |
| `GET /api/lol/patch`          | `data/lol-patch.json`: `{ updatedAt: string, patch: { version: string, title: string, url: string, publishedAt: string, champions: [{ name: string, key: string \| null, change: "buff" \| "nerf" \| "adjust", decidedBy: "rule" \| "llm", summary: string, context: string, changes: [{ text: string, direction: "up" \| "down" \| "mixed" \| null }] }], items?: [champions와 같은 모양, key는 아이템 번호 문자열] } }`(`items`는 2단계에서 더한 선택 필드: **옛 저장본에는 없음**, 새로 저장하면 항상 있음(아이템이 없으면 `[]`))                                                                                                                                                                                                                                                  | `{ updatedAt: null, patch: null }`                  | `Cache-Control: public, max-age=<api.cacheMaxAgeSec>` |
| `GET /api/lol/patch/previous` | `data/lol-patch-previous.json`: 위와 같은 모양(직전에 보이던 패치 하나. 새 패치가 저장될 때 그때까지의 현재 파일이 옮겨 옴)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `{ updatedAt: null, patch: null }`                  | 위와 같음                                             |
| `GET /api/maple/sunday`       | `data/maple-sunday.json`: `{ updatedAt: string, event: { title, url, startsAt, endsAt, benefits: string[] } \| null, lastEvent: (event와 같은 모양) \| null }`. `event`는 **진행 중인 이번 주 이벤트**이고 해당 공지가 없거나 저장된 이벤트의 `endsAt`이 지금보다 이전이면(끝난 이벤트) `null`입니다(이때 `updatedAt`은 저장된 값 그대로. 수집은 몇 시간 간격(`schedule.json`의 `intervalMin`)이라 저장본에는 지난 공지가 남기 때문에 라우터가 응답 때 가립니다). `lastEvent`(2026-12-02 추가)는 **이미 끝난 가장 최근 썬데이 이벤트**로, 진행 중인 것이나 `event`와 같은 것은 절대 담지 않으며 없으면 `null`입니다. 저장된 `event`가 끝났으면 그것이, 아니면 저장된 `lastEvent`(끝난 것만)가 쓰입니다. 앱은 `event`가 `null`일 때만 `lastEvent`를 "지난주 · 종료"로 표시하면 됩니다. | `{ updatedAt: null, event: null, lastEvent: null }` | `{ updatedAt: null, event: null }`                    | 위와 같음 |
| `GET /api/status`             | `data/status.json`: `{ jobs: { [작업]: { lastRunAt, lastSuccessAt, lastErrorAt, lastError } } }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `{ jobs: {} }`                                      | 없음                                                  |

`key`는 Data Dragon 챔피언 id(아이콘 URL용)이고 못 맞추면 `null`입니다. 수집이 실패하면 이전 파일이 그대로라 응답도 이전 값입니다(`updatedAt`으로 신선도 확인). 응답에 쓰는 캐시 초는 `src/config/runtime.json`의 `api.cacheMaxAgeSec`. CORS: `runtime.json`의 `api.corsOrigins`에 있는 출처(운영 `https://www.conative.dev`, www 개발 `http://localhost:8080`)에만 `Access-Control-Allow-Origin`을 돌려줍니다(`src/modules/cors.ts`, `/api`만, `Vary: Origin`). 쿠키·인증이 없는 단순 GET이라 preflight는 없습니다. 네이티브 앱에는 필요 없습니다.

### 던파 웹 화면 (`src/front/src/sections/Dnf/`)

경로는 `location.pathname`으로 직접 갈라 씁니다(라우터 라이브러리 없음, `route.ts`). `/dnf` = 검색, `/dnf/<serverId>/<characterId>` = 장비창(공유 링크, 봇이 이 주소를 보냄), 그 밖은 홈 그대로. 서버가 모든 경로에 `index.html`을 돌려줍니다. 장비창은 폭 380px 좁은 창 하나(휴대폰은 화면 폭)에 인벤토리·서약·아바타·크리쳐 4탭이고, 칸 배치는 게임 장비창을 CSS로 흉내 냅니다(아래 목록은 `장착 장비 정보|서약 정보` 탭). 아이템에 마우스를 올리면(휴대폰은 누르면) 툴팁이 뜨며(`Tooltip.tsx`·`tips.tsx`, 바깥을 누르면 닫힘) **이미 받아 오는 필드만** 보여 주고 아이템별 상세 API는 부르지 않습니다(그래서 모험가 명성·설명 문구 등 상세 API에만 있는 줄은 없음). 이미지는 API의 `imageUrl`만 쓰며(게임 UI 그림 없음) 못 받으면 중립 상자로 대신합니다. 등급 색은 `styles/tokens.css`의 `--rarity-*`, 문구는 `sections/Dnf/texts.ts`. 모든 던파 화면 아래에 "데이터 출처: 네오플 오픈 API"(약관).

### 던파 API (`/api/dnf/*`, `routes/dnf.ts`, `modules/dnf/`)

네오플 Open API를 **사용자가 검색할 때만** 부르는 조회 API입니다(저장 파일·수집 작업 없음). 키는 서버만 갖고 헤더 `apikey`로만 보내며(URL·로그·오류에 없음), 결과는 **메모리 TTL 캐시**에만 둡니다(디스크 저장 금지, 약관). 응답 타입은 `interfaces/dnf.ts`(`DnfSearchItem`·`DnfCharacterResponse` 등, 봇과 웹이 읽는 계약 — 필드는 더하기만). 설정은 `src/config/dnf.json`(`src/config/README.md`).

| 경로                                                                           | 응답                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/dnf/servers`                                                         | `{ items: [{ serverId, serverName }] }`(24시간 캐시)                                                                                                                                                                                                                                                      |
| `GET /api/dnf/search?name=<이름>&server=<serverId\|all>&limit=<n>&adventure=1` | `{ items: DnfSearchItem[] }`. `server` 기본 `all`, `limit` 기본·상한 `searchLimitMax`, 네오플 `wordType=match`. `adventure=1`이면 결과마다 기본 정보를 병렬로 더 받아 `adventureName`을 채움(아니면 null). `url` = `<webBaseUrl>/dnf/<serverId>/<characterId>`                                            |
| `GET /api/dnf/characters/:serverId/:characterId`                               | `{ basic, equipment: { items, sets }, oath: { info, crystals, setInfo }, avatar, creature }`(네오플 5번 병렬, 필요한 필드만. 툴팁용으로 장비의 `itemTypeDetail`·`itemAvailableLevel`·`itemGradeName`·`enchant`, 서약의 `info.status`를 더함). 캐릭터·아이템마다 `imageUrl`(네오플 이미지 서버, 키 불필요) |

오류: 400 `{ error: 'bad request', field }`(이름 비었음·모르는 서버·`limit`·`characterId`는 32자리 hex 아님), 404 `{ error: 'not found' }`(네오플 `DNF001`), 429 `{ error: 'rate limited' }`, 503 `{ error: 'unavailable', reason }` — `no-key`(키 없음) · `maintenance`(`DNF980`) · `upstream`(키 문제 `API00x`·네트워크·timeout·그 밖의 네오플 오류. `API00x`는 서버 로그에 코드·HTTP 상태만 남김). 성공 응답에는 `Cache-Control: public, max-age=<api.cacheMaxAgeSec>`. IP 상한은 Cloudflare Tunnel 뒤라 `req.ip`가 모두 같으므로 `CF-Connecting-IP`로 가릅니다(고정 1분 창).

GET 외 메서드는 404입니다. `/api` 아래 없는 경로는 404 JSON(`{ "error": "not found" }`), `/api` 밖 GET은 `paths.public`(`src/public`)의 정적 파일, 없으면 `index.html`(SPA)입니다.

## 웹 (`src/front`, Task 7)

- 별도 `package.json`(React 19.3.1, Vite 8.4.0, `@vitejs/plugin-react` 6.3.0, TypeScript 5.9.3, 모두 정확한 버전 고정). 구조: `src/{main,App,api,format}.ts(x)`, `src/styles/{tokens,global}.css`, `src/sections/{LolPatch,MapleSunday}/`, `src/components/{Card,Disclaimer}`.
- 타입은 `@interfaces` 별칭(`../interfaces/index.ts`, vite alias + tsconfig paths)으로 백엔드와 공유합니다.
- 명령: `npm run build:front`(= `front`에서 `tsc -b --force && vite build`, 결과는 git 제외 `src/public/`), `npm run dev:front`(Vite 개발 서버, `/api`는 `config/runtime.json`의 포트로 프록시하므로 웹 서버를 먼저 띄움). 프론트 검사는 `cd src/front && npx tsc -b --force`(ESLint는 백엔드만, Prettier는 둘 다).
- 테마: `styles/tokens.css`의 CSS 변수만 씁니다. 어두운 값이 기본, `@media (prefers-color-scheme: light)`가 덮어씁니다(수동 전환 없음). 상향 `--color-buff`·하향 `--color-nerf`·조정 `--color-adjust` + 각 `-bg`. 작은 글자 대비는 모두 4.5:1 이상(밝은 테마 최저: 상향 글자/칩 배경 4.78).
- 칩은 `<button aria-expanded>`, 기호(▲▼●)와 글자 라벨을 함께 씁니다. 한 번에 한 챔피언만 펼쳐 요약 + 원문 변경 줄(`changes[].text`)을 보여 줍니다.
- 아이템(2단계 Task 4): 챔피언 묶음 아래 "아이템" 소제목과 같은 상향/하향/조정 묶음·칩(같은 `ChangeGroups` 컴포넌트, 챔피언·아이템이 각각 따로 펼침 상태). 아이콘은 `cdn/<최신>/img/item/<key>.png`. `items`가 없거나 비어 있으면 소제목째 생략.
- 아이콘: API에 Data Dragon 버전이 없어 브라우저가 `https://ddragon.leagueoflegends.com/api/versions.json`(CORS 허용)을 페이지당 한 번 받아 `cdn/<최신>/img/champion/<key>.png`를 만듭니다. `key`가 `null`이거나 버전·이미지 요청이 실패하면 이름만 보입니다. 버전 없는 CDN 경로는 정사각 아이콘에는 없음(타일은 접속 불가, 로딩 이미지만 200).
- 신선도(2단계 Task 2, 문구는 Task 6에서 변경): 웹이 `/api/status`를 페이지당 한 번 받아(`api.ts`의 `useJobStatus`) 카드 머리 아래 한 줄을 보입니다(브라우저가 그릴 때 한 번 계산, 실시간 갱신 없음, 한 시간·하루 미만은 내림). 해당 작업 상태에 `lastSuccessAt`이 있으면 그 시각 기준 "방금 확인 / n분 / n시간 / n일 전 확인"(`formatChecked`), 없으면 데이터 `updatedAt` 기준 "방금 갱신 / n… 전 갱신"(`formatUpdated`)입니다. LoL의 `updatedAt`은 새 패치가 나올 때만 바뀌어 "7일 전 갱신"처럼 오해를 주기 때문에 "확인"을 앞세웁니다. 카드→작업 이름은 각 섹션의 상수(`lol-patch`, `maple-sunday`). 해당 작업의 `lastErrorAt`이 `lastSuccessAt`보다 늦거나 성공 없이 실패만 있으면 "⚠ 갱신 실패 중"(`--color-warn`: 어두운 테마 `#fbbf24`/surface 10.3:1, 밝은 테마 `#8a5300`/흰색 6.3:1)을 덧붙이고, 데이터 `updatedAt`이 `null`인 빈 카드에서도 보입니다. `lastError` 문구는 화면에 내지 않습니다. 상태를 못 받았고 `updatedAt`도 `null`이면 줄 전체를 생략합니다. 썬데이는 행사가 끝나 `event`가 `null`이어도 신선도를 보입니다.
- 썬데이 카드: `event`가 있으면 그것을, `event`가 `null`이고 `lastEvent`가 있으면 위에 "이번 주 공지가 아직 없어요" 한 줄과 "지난주 · 종료" 배지(글자 + 점선 테두리·흐린 배경이라 색에만 의존하지 않음)를 붙여 `lastEvent`를 같은 모양(혜택 목록·원문 링크)으로 보입니다. 둘 다 `null`이면 기존 빈 문구.
- 썬데이 이미지(2026-12-03): `images`가 있으면 제목 아래에 첫 이미지를 작은 썸네일(`<button>` 안 `<img alt="썬데이 메이플 공지 이미지" loading="lazy" referrerPolicy="no-referrer">`)로 보이고, 누르면 `<dialog>`(`showModal`, `ImageViewer.tsx`)로 모든 이미지를 세로로 이어 화면 폭(최대 900px)에 맞춰 보입니다. 닫기 버튼·Esc·이미지 바깥 클릭으로 닫히고 열린 동안 `body` 스크롤을 잠그며, 닫히면 포커스가 썸네일 버튼(`aria-label="공지 이미지 확대"`, 약 160x120px)으로 돌아갑니다. 지난주(`lastEvent`)도 같습니다.
- 날짜는 `Asia/Seoul`로 표시(`M.DD`, 썬데이는 `M.DD(요일)`, 시작·끝이 같은 날이면 하루만).

## 접근 로그 (`modules/access-log.ts`)

`runtime.json`의 `logging.access`가 true일 때만 `pino-http`로 요청마다 한 줄(JSON, 수준 항상 info)을 남깁니다. **남기는 필드**: 요청 `req.id`(요청마다 `randomUUID()`), `req.method`, `req.url`(**경로만, `?` 뒤 쿼리 제외**), `res.statusCode`, 응답 시간(`responseTime`), 시각·`level`. **남기지 않는 것**: 접속자 IP(`remoteAddress`·`remotePort`)와 요청·응답 헤더 전체(User-Agent·쿠키 등). pino-http 기본 직렬화는 이것들을 남기므로 `serializers`로 `req`·`res`를 직접 줄입니다(운영자 쪽에 사용자 식별 데이터를 남기지 않는 결정, `README.md` 결정 이력). 컨테이너 헬스체크는 30초마다 `GET /api/status`를 부르는데 compose 헬스체크 명령이 헤더 `x-health-check: 1`을 붙이고, 이 헤더가 있는 요청은 `autoLogging.ignore`로 access 로그에서만 뺍니다(응답은 그대로). 헤더 없는 일반 `/api/status` 요청(앱 등)은 계속 기록됩니다. `x-health-check` 헤더는 누구나 보낼 수 있고, 그런 요청은 access 로그에서만 빠질 뿐 응답은 정상입니다. 테스트 `test/access-log.test.ts`.

## Docker (`Dockerfile`, `compose.yaml`, Task 8)

이미지 3단계. 실행 시 경로는 모두 `process.cwd()`(`/app/src`) 기준이라 `dist/`가 아니라 `config/`·`data/`·`public/`·`config/prompts`를 cwd에서 읽는다.

1. `cli`: `node:26.4.0-slim`에서 `claude` CLI 바이너리를 `https://downloads.claude.ai/claude-code-releases/<버전>/<플랫폼>/claude`로 받고, 같은 위치의 `manifest.json`(`platforms["<플랫폼>"].checksum`)의 SHA256과 `sha256sum -c`로 맞춘다. 플랫폼은 `dpkg --print-architecture`로 `linux-x64`(amd64)·`linux-arm64`(arm64)를 고른다(BuildKit·구형 빌더 모두 동작). 고정 버전 `CLAUDE_VERSION=2.1.330`(2026-12-01 기준 `stable` 채널).
2. `build`: `src`·`src/front`에서 `npm ci` → `npm run build:front`(→ `public/`) → `npm run build`(→ `dist/`) → `npm prune --omit=dev`. 새 패키지 없음.
3. 실행: `node:26.4.0-slim` + CLI(`/usr/local/bin/claude`) + `package.json`·`node_modules`(운영 의존성)·`dist`·`public`. 비root `node`(uid 1000), `NODE_ENV=production`, `data/`는 `node` 소유로 미리 만들어 둔다. `src/config`·비밀 파일은 넣지 않는다(`.dockerignore`도 제외). 기본 CMD는 web.

**Claude CLI 버전 올리기**: `curl -s https://downloads.claude.ai/claude-code-releases/stable`로 버전을 확인하고, `Dockerfile`의 `ARG CLAUDE_VERSION`만 바꾼 뒤 다시 빌드한다(체크섬은 빌드 중 manifest에서 가져와 검증하므로 따로 적지 않는다). 빌드가 끝나면 `docker run --rm <이미지> claude --version`으로 확인한다. 새 CLI가 `src/config/claude.json`의 인자를 받는지는 다음 수집에서 확인한다.

**compose** (`compose.yaml`, 운영 스크립트가 변수를 넘긴다):

| 변수              | 기본값         | 뜻                                                          |
| ----------------- | -------------- | ----------------------------------------------------------- |
| `UIT_PORT`        | `8070`         | 호스트 쪽 웹 포트(`127.0.0.1`에만 연다, 컨테이너 안은 8070) |
| `UIT_CONFIG_DIR`  | `./src/config` | `/app/src/config`에 읽기 전용으로 마운트(비밀 파일 포함)    |
| `UIT_DATA_VOLUME` | `uit-data`     | `/app/src/data`(수집 결과·잠금 파일). 이름 또는 호스트 경로 |
| `UIT_USER`        | `node`         | 컨테이너 실행 사용자(`uid:gid`도 가능)                      |
| `IMAGE_TAG`       | `current`      | 이미지 `conative-uit:<태그>`                                |

- 프로젝트 이름은 `conative-uit`(compose `name:`), 컨테이너 이름은 `conative-uit-web`·`conative-uit-scheduler`로 고정이라 저장소에서 바로 `docker compose …`를 해도 운영 스크립트와 같은 프로젝트를 다룬다. 배포 스크립트는 커밋 해시를 `IMAGE_TAG`로 빌드한 뒤 `current` 태그를 붙이는 방식을 가정한다(되돌리기는 이전 해시 태그로). 로그는 json-file 10MB × 5.
- **컨테이너 사용자**: 기본은 이미지의 `node`(uid 1000). `UIT_CONFIG_DIR`의 비밀 파일(`token-info.json`·`nexon-info.json`·`push-info.json`)은 이 사용자가 읽을 수 있어야 하므로, 리눅스 호스트에서 권한 600이면 소유자가 uid 1000이어야 한다. 아니면 `UIT_USER="<호스트 uid>:<gid>"`로 맞춘다. `UIT_DATA_VOLUME`을 호스트 경로로 두면 그 폴더도 실행 사용자가 쓸 수 있어야 한다(이름 있는 볼륨은 이미지에서 `node` 소유로 초기화되므로 `UIT_USER`를 바꿨다면 호스트 경로를 쓰고 권한을 맞춘다). Docker Desktop for Mac은 바인드 마운트가 소유자를 가려 보통 문제없지만 미검증이다.
- `web`: `127.0.0.1:${UIT_PORT}:8070`, 헬스체크는 node 한 줄로 `GET /api/status`. `scheduler`: 같은 이미지, 명령 `node dist/bin/scheduler.js`, 포트 없음. 둘 다 `init: true`(신호 전달), `restart: unless-stopped`. 토큰은 compose·Dockerfile에 없고 `config/token-info.json`을 코드가 읽어 `claude` 자식 프로세스에만 `CLAUDE_CODE_OAUTH_TOKEN`으로 넘긴다. CLI의 `HOME`은 `/home/node`(쓰기 가능, 컨테이너 안). **주의**: `UIT_USER`를 이미지 `/etc/passwd`에 없는 uid로 두면 `HOME`이 `/`로 잡혀 쓰기 불가일 수 있고 `claude` CLI가 설정 폴더를 못 만들 수 있다. 이 경우 compose 서비스의 `environment`에 `HOME=/tmp`를 더하면 되지만, 지금 설정에서는 검증하지 못해 문서로만 남긴다(기본 uid 1000에서는 해당 없음).
- 빌드·기동: `docker compose build`, `docker compose up -d web`(확인 후) `docker compose up -d scheduler`. 스케줄러는 뜰 때 작업이 한 번 돌아 Claude를 부를 수 있다.
- 수동 1회 실행: `docker compose exec scheduler node dist/bin/scheduler.js run lol-patch` (**실제로 Claude를 부를 수 있음**, 같은 패치는 다시 처리하지 않음).
- 웹은 `public/index.html`이 없으면(프론트 미빌드) 시작하지 않고 메시지를 낸다(`bin/www.ts`).
- 검증된 것: arm64 맥에서 빌드·`claude --version`(2.1.330)·웹 컨테이너 `/api/status` 200 `{"jobs":{}}`·`/` index.html·헬스체크 healthy·`dist/bin/scheduler.js` 로딩. **x64 이미지는 빌드해 보지 않음**(manifest에 `linux-x64` 항목은 있음).
