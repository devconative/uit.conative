# 던전앤파이터 캐릭터 검색 설계 (2026-12-18)

운영자 요청: uit에 던파 유저 검색. 웹은 게임 장비창처럼 탭 4개(인벤토리·서약·아바타·크리쳐), 텔레그램 봇(bot.conative 봇 `uit`)은 기본 정보만. Tier 3(Opus 리더 + Sonnet 구현·QA), live 병합·배포는 운영자 확인 뒤.

## 정한 것 (운영자 승인 2026-12-18)

- 웹·키·조회 API는 **uit**, 봇 `/df`는 uit API만 부른다(키는 uit 한 곳, bot 규칙 "uit GET API만"과 맞음). uit·bot 두 저장소를 함께 고친다.
- 검색 화면은 **공개**(`https://uit.conative.dev/dnf`).
- 웹 흐름: 서버(기본 "전체") + 이름 검색 → 결과 목록 → 하나를 누르면 장비창(`/dnf/<serverId>/<characterId>`, 링크로 바로 열림).
- 봇: `/df <이름>`은 같은 이름이 여러 서버에 있으면 최대 5명(서버·이름·레벨·직업·모험단·명성) + 각자 웹 링크, `/df <서버> <이름>`은 그 서버 한 명.
- pt 등 수치는 **API에 있는 값만** 보여 준다(없는 값은 지어내지 않음).
- 위 탭 4개만 누를 수 있다. 하위 탭(클론 아바타·아티팩트·소모품)과 엠블렘·프리셋·i 버튼은 넣지 않는다.

## 약관(네오플 Open API 이용약관·정책) 지키는 방법

| 조건 | 방법 |
|---|---|
| 출처 표기(제6조 ③) | 웹 장비창·검색 화면 아래, 봇 메시지 끝에 "데이터 출처: 네오플 오픈 API" |
| API Key 공유·공개 금지(제5조 ①②) | 키는 uit 서버만 씀. 요청에는 **헤더 `apikey`**로 넣어 URL·로그·오류에 키가 남지 않게. 브라우저·봇에 키를 넘기지 않음 |
| 결과 데이터 저장·재배포 제한(제5조 ⑤) | 디스크에 저장하지 않음. 같은 캐릭터 연속 조회용 **메모리 캐시만**(짧은 TTL, 설정값). 데이터를 다른 곳에 재제공하지 않음 |
| 과부하 자동 접속 금지(제5조 ⑧) | 사용자가 검색할 때만 호출, 주기 수집 없음. 공개 페이지라 **IP당 분당 요청 상한**(설정값)으로 키 남용을 막음 |
| 대가 수취 금지(제5조 ③) | 무료, 광고 없음 |
| 브랜드 모방·도용 금지(제5조 ⑥) | 게임 UI 그림(창 틀·버튼 아이콘)은 쓰지 않고 **CSS로 분위기만**(남색 창, 금색 테두리). 그림은 API가 주는 캐릭터·아이템 이미지만 |

## API (네오플, 기본 `https://api.neople.co.kr/df`)

- `/servers`, `/servers/:serverId/characters?characterName=&wordType=match&limit=`(serverId `all` 가능), `/servers/:s/characters/:c`(기본), `/equip/equipment`, `/equip/oath`, `/equip/avatar`, `/equip/creature`.
- 이미지: `https://img-api.neople.co.kr/df/servers/:s/characters/:c?zoom=`, `https://img-api.neople.co.kr/df/items/:itemId`.
- **실제 응답으로 확인한 것(2026-12-18, 픽스처 `src/test/fixtures/dnf/`는 **실제 응답이 아니라 같은 모양의 가짜 값** — 공개 저장소라 실제 데이터를 넣지 않음)**:
  - 키는 헤더 `apikey`로 됨. 에러 본문 `{ "error": { "status", "code", "message" } }`(예: `DNF001`/404, `API003`/401).
  - 이미지 두 주소는 **키 없이** 200 `image/png` → 브라우저가 네오플 이미지 서버에서 바로 받음(프록시 없음).
  - 검색 `rows[]`: serverId·characterId·characterName·level·jobName·jobGrowName·`fame`(없을 수 있음). **모험단은 없음** → 봇용 검색은 결과(최대 5)마다 기본 정보를 한 번 더 받아 `adventureName`을 붙임.
  - 기본: level·jobName·jobGrowName·fame·adventureName·guildName(null 가능).
  - 장비 `equipment[]`: slotName·itemId·itemName·itemRarity·reinforce·amplificationName·refine·setItemName·`tune[]`(`level` = 조율 단계(Ⅲ 표시), **`setPoint` = 장비별 pt**). 세트 `setItemInfo[]`: setItemName·setItemRarityName·`active.setPoint.current`(세트 pt). 스크린샷의 "보정"은 `active.setPoint.adjustedPoint`.
  - 서약 `oath`: `info`(itemName·itemRarity·setPoint), `crystal[]`(slotNo·itemName·itemRarity·`tune.setPoint`·`tune.level`), `setInfo`(setName·setOptionName·`active.setPoint.current`).
  - 아바타 `avatar[]`: slotName·itemId·itemName·itemRarity·`clone.itemName`·`emblems[]`(slotColor·itemName·itemRarity)·optionAbility. **"3·6·8세트" 수치는 API에 없음 → 표시하지 않음**(정한 대로 API 값만).
  - 크리쳐 `creature`: itemId·itemName·itemRarity·`clone.itemName`·`artifact[]`(slotColor RED·BLUE·GREEN, itemId·itemName·itemRarity). **크리쳐 레벨·만복도는 API에 없음 → 표시하지 않음**.

## uit 구성

- 비밀: `src/config/neople-info.json` `{ "apiKey": "" }`(git 제외, 600, 모양 `neople-info.example.json`). `modules/env.ts`가 `nexon-info.json`처럼 읽는다. 없거나 비면 던파 API만 503(다른 기능은 그대로).
- 설정 `src/config/dnf.json`: `baseUrl`, `imageBaseUrl`, `timeoutMs`, `cacheTtlSec`, `cacheMaxEntries`, `searchLimit`, `rateLimitPerMin`, 서버 이름 표(id → 한글).
- `modules/dnf/`: 클라이언트(헤더 `apikey`, timeout, 네오플 에러 코드 → 우리 상태: `DNF001` 404 없음, `DNF980` 503 점검, `API00x` 키 문제 503 + 로그), 메모리 TTL 캐시, IP 상한.
- 라우트 `routes/dnf.ts`:
  - `GET /api/dnf/search?server=all&name=<이름>&limit=` → `{ items: [{ serverId, serverName, characterId, characterName, level, jobName, jobGrowName, adventureName?, fame?, url }] }`(봇도 이것만 씀; `url`은 웹 장비창 주소)
  - `GET /api/dnf/characters/:serverId/:characterId` → `{ basic, equipment, oath, avatar, creature }`(네오플 5번 병렬, 필요한 필드만 추려서)
- 웹(`front/`): 경로가 `/dnf…`면 던파 화면. 검색 폼 → 결과 목록 → 장비창(탭 4개). 장비 이름 색은 등급별(`itemRarity`), 휴대폰 폭에서 아이콘 칸이 줄어들며 깨지지 않게.

## bot.conative 구성

- 소스 `sources/uit.ts`에 `dnfSearch(server, name, limit)`(uit `GET /api/dnf/search`). 응답 타입은 `interfaces/uit.ts`.
- 기능 `features/dnf.ts`: 명령 `/df`. 첫 단어가 설정의 서버 한글 이름이면 서버 지정. 결과 메시지(중립 `Message`) + 캐릭터별 웹 링크 버튼, 끝에 출처. 없음·키 없음·점검·uit 꺼짐 문구는 설정.
- 봇 설정 `bots/uit.json`의 `features`·`dnf` 묶음(`maxResults` 5, 서버 이름 표, 문구), `help`·BotFather 명령 목록에 `/df`.

## 작업 나눔 (Tier 3)

1. 리더: 키가 들어오면 실제 응답 확인 → 픽스처 → 응답 타입 확정(이 문서 갱신).
2. Sonnet A: uit 백엔드(클라이언트·캐시·상한·라우트·테스트).
3. Sonnet B: uit 웹 화면(A의 응답 타입·픽스처 기준, 모바일 확인 스크린샷).
4. Sonnet C: bot `/df`.
5. 리더 리뷰·검증(두 저장소 각각 CLAUDE.md 검증 명령) → 운영자에게 화면 확인 → live 병합·배포 확인.
