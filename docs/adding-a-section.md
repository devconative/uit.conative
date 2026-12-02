# 새 카드(섹션) 더하기

"잡다한 것" 카드를 하나 더하는 순서입니다. 예시는 `maple-sunday`(넥슨 API → 규칙 추출 → 필요할 때만 Claude → 파일 → GET API → 카드)이고, 롤 패치(`lol-patch`)는 Claude를 늘 쓰는 쪽의 예시입니다. 구조 전반은 `docs/superpowers/specs/2026-12-01-uit-design.md`의 "구조와 규칙", 세부는 `docs/reference.md`를 봅니다.

작업 규칙(CLAUDE.md): 추측성 방어 코드 없이 실제로 일어나는 실패만 처리, 튜닝 값은 코드에 하드코딩하지 않고 `src/config/*.json`, `any` 금지, 새 npm 패키지는 꼭 필요할 때만. 아래 이름은 새 카드 `foo`로 바꿔 읽습니다.

## 1. 수집 작업 (스케줄러가 돌림)

1. **작업 파일** `src/modules/collector/jobs/foo.ts`. `maple-sunday.ts`처럼 두 부분으로 나눕니다.
   - `runFoo(deps: FooDeps): Promise<void>`: 모든 바깥 세계(설정·키·데이터 폴더·`now`·`log`·`fetchJson`·`claude`)를 `deps`로 받는 순수한 흐름. 테스트가 가짜를 꽂습니다.
   - `fooJob()`: 운영 기본값으로 `runFoo`를 한 번 부르는 얇은 함수(`getEnv()`·`loadFooConfig()`·`fetchJson`·`runClaudeJson('foo', …)`).
   - 파싱·판정 같은 순수 로직은 `src/modules/foo/`에 따로 두고 단위 테스트합니다(`modules/maple/sunday.ts`).
2. **등록** `src/modules/collector/jobs/index.ts`의 `JOB_MODULES`에 `'foo': fooJob`, `src/interfaces/index.ts`의 `JobModuleName`에 `'foo'`를 더합니다. 등록 안 된 module이 `schedule.json`에 있으면 스케줄러가 시작을 거부합니다(오타를 시작 때 잡음).
3. **주기** `src/config/schedule.json`의 `jobs`에 `{ "name": "foo", "module": "foo", "intervalMin": 360 }`. 이름은 `/api/status`·화면 신선도 줄의 키이기도 합니다.
4. **설정 파일** 튜닝 값(URL·키워드·한도 등)은 `src/config/foo.json`에 두고, `maple/sunday.ts`처럼 `readJson` + `validate(config, SHAPE, file)`로 읽는 **엄격한 로더**를 만듭니다(키가 빠지거나 모르는 키가 있으면 시작하지 않음). 타입은 `src/interfaces`에 둡니다(`MapleConfig`). 모든 키를 `src/config/README.md`에 적습니다.
5. **비밀 값이 필요하면** `nexon-info.json` 방식: 실제 파일은 git 제외(`.gitignore`)·권한 600, 모양만 `*.example.json`. `src/modules/env`의 비밀 파일 읽기에 한 줄 더하고(`--runtime-base`면 읽지 않아 `null`), 값은 출력·문서·로그·테스트 픽스처에 옮기지 않고 키 이름만 씁니다. 키가 `null`이면 작업이 `"… 키 없음"`으로 던집니다. 401·403 같은 키 문제는 원인을 알 수 있게 바꿔 던지되 키 값은 넣지 않습니다.
6. **실패는 던진다.** 네트워크·timeout·구조 변경·CLI 실패·잘못된 JSON이면 던져 스케줄러가 `status.json`에 기록하게 하고, **데이터 파일은 덮어쓰지 않습니다**(이전 값 유지). 쓰기는 마지막에 `writeData('foo', data, deps.dataDir)`(임시 파일 + rename) 한 번. 오류 메시지는 `/api/status`로 공개되므로 비밀 값·CLI 출력 전문을 넣지 않습니다. 부가 정보(예: Data Dragon 아이콘)의 실패만 로그를 남기고 계속하는 예외이고, 그렇게 할 때는 이유를 문서에 적습니다.
7. **Claude는 꼭 필요할 때만, 정해진 길로만.** `runClaudeJson('foo', 요청 문자열, 검증함수)`만 씁니다(자식 프로세스·구독 토큰 처리는 이 함수가 함). 필요한 것:
   - 프롬프트 `src/config/prompts/foo.md`, 모델 `src/config/claude.json`의 `tasks.foo.model`.
   - **검증함수**(`isClaudeBenefits`, `isClaudeOutput`): 모양·빠짐·중복·빈 문자열을 거부하고, 거부되면 던져서 아무것도 쓰지 않습니다. 같은 입력은 다시 부르지 않게(저장된 값 재사용·시도 상한) 구독 사용량을 지킵니다.
   - 테스트는 `deps.claude`를 가짜로 주고, 실제 `claude` CLI는 절대 부르지 않습니다(`execFile` 모킹).

## 2. 데이터 이름과 모양 (`src/interfaces/index.ts`)

- `DataName` 유니온에 `'foo'`를 더하면 `readData<FooData>('foo', dir)`·`writeData`가 `data/foo.json`을 읽고 씁니다. 파일이 없으면 `readData`는 `null`.
- 응답 모양 `FooData`는 `{ updatedAt: string, … }`로 시작합니다(`updatedAt`은 신선도 줄이 씀). 원문 URL·출처 필드를 꼭 넣습니다(`event.url`).
- 모양은 곧 **API 계약**이라 이후에는 필드를 더하기만 합니다. 옛 저장본에 없을 수 있는 필드는 선택(`?`)으로 두고 문서에 적습니다(`items?`).

## 3. GET 라우트 (`src/routes/foo.ts`)

- `createFooRouter(dataDir, cacheMaxAgeSec)`가 `GET /foo/bar` 하나를 돌려주고 `src/app.ts`에서 `app.use('/api', createFooRouter(env.paths.data, env.api.cacheMaxAgeSec))`로 등록합니다(`/api` 404 처리보다 앞). 웹 서버는 GET 전용이고 `data/*.json`만 읽습니다.
- **데이터가 없을 때의 정확한 응답**을 정해 문서에 적습니다: 필드를 `null`로 채운 같은 모양(`{ updatedAt: null, event: null }`). 오류 코드가 아닙니다.
- 캐시는 `res.set('Cache-Control', `public, max-age=${cacheMaxAgeSec}`)`로, 초는 `runtime.json`의 `api.cacheMaxAgeSec`(하드코딩 금지). CORS는 두지 않습니다.
- 응답 때 가공이 필요하면(썬데이: 끝난 이벤트 숨김) 라우터에서 하고, 저장본은 건드리지 않습니다. `now`는 인자로 주입해 테스트합니다.
- **테스트** `src/test/foo-route.test.ts`: `testEnv()`(`src/test/helpers.ts`, 데이터 폴더는 `mkdtemp` 임시 폴더)로 `createApp`을 만들고 supertest로 (a) 데이터 없음의 정확한 응답, (b) 저장본 그대로, (c) `Cache-Control` 값, (d) POST가 거부되는지 확인합니다. 작업 테스트(`foo-job.test.ts`)는 임시 폴더 + 가짜 `deps`로 성공·각 실패 경로(**실패 시 파일이 그대로**)·재실행을 확인합니다.

## 4. 웹 섹션 (`src/front/`)

1. `src/front/src/api.ts`에 경로 상수와 `export const useFoo = () => useApi<FooData>(FOO_PATH);`.
2. `src/front/src/sections/Foo/index.tsx` + `style.module.css`(CSS Modules). `MapleSunday`를 본뜹니다.
   - 껍데기는 `components/Card`(`title`, `meta`, `freshness`), 메시지는 `CardMessage`.
   - **세 상태 모두**: 불러오는 중("불러오는 중…"), 오류("불러오지 못했어요"), 데이터 없음(빈 응답일 때 한 줄 안내). 빈 카드도 깨지지 않아야 합니다.
   - `<Freshness job="foo" updatedAt={updatedAt} />`를 `freshness`에 넣습니다. `job`은 `schedule.json`의 작업 이름과 같아야 하고, 상태가 있으면 "n분 전 확인", 작업이 실패 중이면 "⚠ 갱신 실패 중"이 자동으로 붙습니다(`lastError` 문구는 화면에 내지 않음).
   - 시간 표기는 `format.ts`(한국 시간)를 씁니다.
   - **색·간격은 토큰만**(`src/front/src/styles`의 CSS 변수). 색 값을 직접 쓰지 않고, 밝은·어두운 두 테마에서 대비를 확인합니다. 방향·상태를 색만으로 전하지 않고 기호·글자를 함께 둡니다.
   - 원문 링크는 `target="_blank" rel="noreferrer"`. 출처가 있는 카드는 하단 고지(`components/Disclaimer`)에 출처를 더합니다.
3. `src/front/src/App.tsx`에 `<Foo />`를 더합니다.
4. **스크린샷으로 직접 봅니다**(CLAUDE.md "검증"): 데스크톱 1440, iPhone 14 WebKit, 두 테마, 가로 넘침 0, 그리고 빈 상태·실패 상태. 샘플 데이터는 저장소 밖 임시 폴더에만 두고 저장소에 넣지 않습니다.

## 5. 문서 (코드와 같은 커밋에)

- `docs/reference.md`: API 표에 새 행(경로 | 응답 모양 | **빈 응답** | 캐시 헤더), 작업 절차·실패 조건·웹 섹션을 적습니다. **API 계약은 더하기만**: 이미 낸 필드는 지우거나 이름을 바꾸지 않습니다(앱이 읽음).
- `src/config/README.md`: 새 설정 파일의 모든 키·비밀 파일·프롬프트 설명.
- `docs/README.md` 결정 이력에 한 줄(날짜 | 결정 | 이유). `CLAUDE.md`는 작업 이름·API 한 줄만 더합니다.
- 앱 홈 섹션은 이 저장소 밖에서 합니다. 이 저장소는 계약만 지킵니다.
- 비공개 저장소·로컬 경로·개인 정보는 쓰지 않습니다(public 저장소).

## 6. 리뷰 체크리스트

- [ ] `JOB_MODULES`·`JobModuleName`·`schedule.json`·`DataName`이 모두 맞다(스케줄러가 시작한다).
- [ ] 설정은 json + 엄격한 로더, 코드에 튜닝 값이 없다. 비밀은 git 제외·`*.example.json`·값을 어디에도 옮기지 않았다.
- [ ] 실패하면 던지고 데이터 파일을 덮어쓰지 않는다(테스트로 확인). 추측성 방어 코드가 없다.
- [ ] Claude는 `runClaudeJson` + 프롬프트 파일 + 검증함수만, 같은 입력은 재호출하지 않는다. 테스트가 실제 CLI를 부르지 않는다.
- [ ] 빈 응답이 정확히 정해져 있고 문서·테스트와 같다. 캐시 초는 설정값이다.
- [ ] 응답 필드는 더하기만(기존 필드 변경 없음), 원문 URL·출처가 있다.
- [ ] 웹: 세 상태, `Freshness`의 `job` 이름 일치, 토큰 색, 두 테마·두 화면 스크린샷 확인.
- [ ] 검증 통과: `cd src && npm run lint && npx vitest run && npx tsc -p . --noEmit`, `cd src/front && npx tsc -b --force`, 두 빌드.
- [ ] 문서(reference·config README·결정 이력)가 같은 커밋에서 최신이다. AI가 만든 문장을 바꿨다면 원문과 대조했다.
