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
- **잠금** `withLock(fn, { dir?, retryMs?, maxWaitMs? })`: `<paths.data>/.scheduler.lock`을 `wx`로 만들어 `{pid, at}`를 적고, 있으면 `retryMs`마다 재시도하다 `maxWaitMs`를 넘기면 던집니다. 잠금의 pid가 죽었으면(`process.kill(pid, 0)` → ESRCH) 지우고 다시 얻습니다. 끝나면 항상 지웁니다. 데이터 폴더가 없으면 만듭니다(`writeData`도 만듭니다).
- **상태** `recordStatus(작업, 오류?)`: 잠금 안에서 `status.json`을 갱신합니다. `lastRunAt`은 항상 갱신, 성공이면 `lastSuccessAt`만 갱신하고 `lastErrorAt`·`lastError`는 **그대로 둡니다**(마지막 실패 기록 보존; 지금 정상인지는 `lastSuccessAt`과 `lastErrorAt` 비교). 실패면 `lastErrorAt`·`lastError`(메시지)를 갱신합니다. `/api/status`로 공개되므로 오류 메시지에 비밀 값·CLI 출력 전문을 넣지 않습니다.
- **HTTP** `fetchText(url, headers?)`·`fetchJson<T>(url, headers?)`: 전역 `fetch` + `http.userAgent` + `AbortSignal.timeout(http.timeoutMs)`. 2xx가 아니면 `HttpError`(`status` 필드; 401/403 구분용)를 던집니다.
- **Claude 호출** `runClaudeJson(작업, 요청, 검증함수)`: 프롬프트 파일 + 요청 본문을 **stdin**으로 보내고(긴 본문이 인자 길이 제한에 걸리지 않게), 인자는 `claude.json`의 `args` + `--model <작업 모델>`. CLI 출력(`--output-format json`)의 `result` 문자열에서 ```json 울타리가 있으면 한 겹 벗기고 JSON으로 읽어 검증함수로 확인합니다. 토큰 없음·CLI 실패/timeout·`is_error`·JSON 아님·검증 실패는 모두 던집니다(작업은 실패로 기록되고 이전 데이터는 유지).
- **테스트**: `node:child_process`의 `execFile`을 모킹하고, 프롬프트는 `test/fixtures/prompts/`를 씁니다. 실제 CLI·실제 데이터 폴더는 건드리지 않습니다.

## API

| 경로              | 응답                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /api/status` | `data/status.json`, 없으면 `{ "jobs": {} }`. `jobs[작업] = { lastRunAt, lastSuccessAt, lastErrorAt, lastError }` |

GET 외 메서드는 404입니다. 정적 파일·SPA는 Task 7에서 붙입니다.
