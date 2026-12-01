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

(이후 Task에서 `bin/scheduler.ts`, `front/` 등이 추가됩니다.)

## 명령(`src/`에서)

| 명령 | 뜻 |
|---|---|
| `npm run dev` | tsx watch로 웹 서버 |
| `npm start` | 웹 서버 |
| `npm run lint` | ESLint(flat config) + Prettier 검사 |
| `npm run format` | Prettier 적용 |
| `npm test` | vitest |
| `npm run typecheck` | `tsc -p . --noEmit` |

## 설정 로드

- `loadEnv({ runtime?, runtimeBase? })`는 부수 효과 없는 순수 함수입니다. 운영 코드는 `getEnv()`로 프로세스 인자(`--runtime`, `--runtime-base`)를 한 번 읽어 쓰고, 테스트는 `loadEnv`를 직접 부릅니다. 자세한 병합 규칙은 `src/config/README.md`.
- 데이터 폴더 주입: `createApp(env)`는 넘긴 `env.paths.data`를 쓰고, `readData(name, dir?)`·`writeData(name, value, dir?)`의 `dir` 기본값은 `getEnv().paths.data`입니다. 테스트는 `mkdtemp` 폴더를 넘겨 서로·운영 데이터와 섞이지 않습니다.
- `writeData`는 같은 폴더의 임시 파일에 쓰고 `renameSync`로 교체합니다.

## API

| 경로 | 응답 |
|---|---|
| `GET /api/status` | `data/status.json`, 없으면 `{ "jobs": {} }`. `jobs[작업] = { lastRunAt, lastSuccessAt, lastErrorAt, lastError }` |

GET 외 메서드는 404입니다. 정적 파일·SPA는 Task 7에서 붙입니다.
