# LoL 패치 챔피언 변경(버프/너프/조정) 자동 분류: 데이터 소스 조사

조사일 2026-12-01, 최신 패치 = 26.23. 모든 항목은 실제 curl/WebFetch/WebSearch로 확인했다. 확인하지 못한 것은 "미확인"으로 적었다.

> 이 조사 뒤 결정: 하이브리드는 유지하되 **Claude Sonnet이 모호한 챔피언만이 아니라 모든 챔피언을 검사**하고(규칙 판정 확인 + 모호한 것 판정 + 한 줄 요약, 패치당 1회), 화면 표기는 **상향 / 하향 / 조정**. 현재 기준은 설계 문서 `docs/superpowers/specs/2026-12-01-uit-design.md`.

## 0. 결론 요약

1. **Riot 한국어 패치 노트 HTML이 이미 구조화돼 있어 스크레이핑 계획 자체는 맞다.** 다만 Claude에게 HTML을 통째로 읽히지 말고, `__NEXT_DATA__` JSON 안의 `patchNotesRichText.richText.body`(서버 렌더 HTML 문자열)를 코드로 파싱하는 편이 낫다. 챔피언 이름, 요약문, 능력 제목, `이전 ⇒ 이후` 줄이 CSS 클래스로 분리돼 있다.
2. **명시적인 버프/너프 표식은 Riot 원문에 없다.** 클래스, 색, alt 텍스트 어디에도 없다. 방향은 숫자 비교(코드)와 요약문(`context`)에서 얻어야 한다.
3. **권장: 하이브리드.** 코드가 파싱과 숫자 방향 판정을 하고, 모호한 챔피언만 LLM이 요약문 + 인용 줄로 판정한다. 인용 줄 원문 대조는 파싱된 `<li>` 텍스트와의 문자열 일치로 사실상 공짜가 된다. 데이터 드래건(Data Dragon)과 CommunityDragon은 주 소스로는 부적합하고, 검증용 보조로만 쓸 만하다. LoL Wiki는 영어이고 라이선스가 걸려 있어 쓰지 않는 것을 권한다.

## 1. Riot 공식 패치 노트 (ko-kr / en-us)

### 1.1 URL 규칙과 목록
- 목록: `https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/` -> HTTP 200, 446KB. 목록 HTML 안의 링크는 `/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes` 형태이고, 최신은 26-23.
- 영어: `https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-23-notes` -> 200. 옛 규칙(`patch-26-23-notes/`)은 404라서, 슬러그가 `league-of-legends-patch-<연>-<번호>-notes`로 바뀐 것이다(검색 결과의 14.x는 `patch-14-15-notes`). 앞으로 슬러그가 또 바뀔 수 있으니 목록 페이지에서 링크를 찾는 방식이 안전하다.
- `robots.txt`: `User-agent: *` / `Allow: /`, sitemap_index.xml 제공.
- 별도 UA 없이 `Mozilla/5.0` UA로 200이 왔다(차단, 챌린지 없음). 정상 UA 외 별도 인증도 필요 없었다.

### 1.2 서버 렌더 + `__NEXT_DATA__` JSON
- 페이지에 `<script id="__NEXT_DATA__">`가 있고(Next.js), `props.pageProps.page.blades[]` 배열에 블레이드가 들어 있다. 26.23 기준 blade type: `riotbar`, `articleMasthead`, `patchNotesRichText`, `articleCardCarousel`.
- 패치 본문은 `patchNotesRichText.richText = {type, body}`이고 `body`는 **HTML 문자열**(42KB)이다. 즉 JSON이지만 필드 단위로 구조화된 것은 아니다. 챔피언별 필드(방향, 능력 배열 등)는 JSON에 없다.
- 그 밖의 `page` 키: `title`("리그 오브 레전드 26.23 패치 노트"), `displayedPublishDate`("2026-11-17T19:00:00.000Z"), `url`, `description`, `metaImage`, `hreflangs`.
- 본문 HTML이 서버에서 이미 렌더돼 내려오므로 헤드리스 브라우저는 필요 없다. 정규식/HTML 파서(cheerio 등) + `JSON.parse`면 된다.

### 1.3 챔피언 블록 구조 (26.23, 실제 HTML)
`<h2 id="patch-champions">챔피언</h2>` 다음에 챔피언 하나당 `patch-change-block` 하나가 나온다. 애니 블록 발췌:

```html
<div class="patch-change-block white-stone accent-before"><div>
  <p><a class="reference-link" href=".../ko-kr/champions/annie/"><img src="...ddragon.leagueoflegends.com/cdn/16.22.1/img/champion/Annie.png"></a></p>
  <h3 class="change-title" id="patch-annie"><a href="...">애니</a></h3>
  <blockquote class="blockquote context"><p>애니는 한동안 평균적인 실력대의 플레이어 사이에서 약간 아쉬운 모습을 보여주었습니다. 따라서 ...</p></blockquote>
  <hr class="divider">
  <h4 class="change-detail-title ability-title"><img src=".../img/spell/AnnieR.png">R - 소환: 티버</h4>
  <ul>
    <li><strong>티버 체력</strong>: 1,150~3,500 (챔피언 레벨에 따라) (+주문력의 50%) ⇒ <strong>1,275~4,000 (챔피언 레벨에 따라) (+주문력의 50%) (+추가 체력의 150%)</strong></li>
    <li><strong>티버 오라 초당 피해량</strong>: 8/12/16 (+주문력의 4%) ⇒ <strong>10/15/20 (+주문력의 4%)</strong></li>
```

- 챔피언 이름: `h3.change-title > a` 텍스트(한국어, 예 "애니", "마스터 이", "크산테"). `h3` id는 영문 슬러그(`patch-masteryi`, `patch-ksante`, `patch-velkoz`)라 데이터 드래건 챔피언 ID(`MasterYi`, `KSante`, `Velkoz`)와 대소문자만 다르게 매핑된다. 이미지 URL의 `.../img/champion/Annie.png`에 정확한 ddragon ID가 있어 더 확실하다.
- 요약: `blockquote.context > p`. Riot 디자이너가 쓴 변경 이유 문단이다.
- 능력: `h4.change-detail-title`(능력이면 `ability-title` 추가, 예 `R - 소환: 티버`, 능력 아이콘 `img/spell/AnnieR.png`) / 기본 능력치는 `h4.change-detail-title` "기본 능력치".
- 변경 줄: `<li><strong>항목</strong>: 이전 ⇒ <strong>이후</strong></li>`. **구분자가 `⇒`(U+21D2) 하나로 일정**하고, 이후 값만 `<strong>`이다. 26.17은 29/29줄, 26.19는 36/36줄, 26.23은 25/25줄이 `⇒`를 갖는다.
- 챔피언 변경이 모두 `patch-change-block` 안에 있으며, 26.23은 챔피언 13개(애니, 아지르, 바드, 이즈리얼, 갈리오, 나르, 크산테, 르블랑, 마스터 이, 멜, 신드라, 벨코즈, 바이)이고 `h3.change-title`은 아이템(벼락폭풍검) 포함 14개다. 아이템도 같은 블록 구조라 `#patch-champions`와 다음 `h2` 사이로 범위를 잘라야 한다.
- 영어판도 동일 구조(`Annie` / `R - Summon: Tibbers` / `1150 - 3500 ... ⇒ 1275 - 4000 ...`). 한국어 이름은 ko 판에서, 영문 ID는 `img/champion/<ID>.png` 또는 영어판에서 얻는다.

### 1.4 명시적 버프/너프 표식 여부: 없음
- 26.23 본문 `class` 전체 집합: `patch-change-block, reference-link, context-designer, divider, change-detail-title (ability-title), skin-box, context-designers, white-stone accent-before, header-primary, blockquote context, change-title, content-border, gs-container default-2-col, skins cboxElement, skin-title`. 방향을 뜻하는 클래스는 없다.
- 인라인 style은 `text-align:left`와 `background-color:#53ad56`(녹색, **"신규"** 배지) 두 종류뿐이다. 녹색 "신규"는 새 효과/새 챔피언 표식이지 버프 표식이 아니다.
- `alt` 속성은 본문 전체에 **0개**다. 패치 하이라이트(`#patch-patch-highlights`)는 이미지 1장 + 스킨 출시 문장 한 줄뿐이고, 챔피언 버프/너프 목록이 아니다(이번 26.23은 "귀염둥이 카페 니코, 조이, DJ 소나 얼티밋 리믹스" 스킨 소개). 하이라이트 이미지에서 방향 정보를 얻을 수 없다.
- 요약문(`context`)에는 "상향/하향"이 자주 나오지만 **항상은 아니다**. 26.23 챔피언 13개 중 상향/하향/조정 단어가 전혀 없는 요약이 5개(애니, 나르, 크산테, 신드라, 벨코즈)였다. 또한 바드는 "하향된 후 ... 상향했습니다"처럼 과거 하향 이력과 이번 상향이 한 문장에 섞여 있고, 마스터 이는 "상향, 조정, 하향"이 모두 과거 패치 이야기로 나온다. **키워드 매칭만으로는 오분류가 난다.**

### 1.5 구조의 한계(LLM이 필요한 경우)
- **라벨 의미**: 같은 수치 증가라도 피해량은 버프, 재사용 대기시간/마나 소모량은 증가가 너프다. 신드라 E의 재사용 대기시간·마나 소모량 증가(너프)가 그 예다.
- **혼합 방향**: 한 챔피언 안에 버프 줄과 너프 줄이 섞이면 "조정"으로 묶어야 한다. 26.23의 크산테(`?`, buff, nerf)가 그렇다.
- **`⇒` 없는 줄**: 26.21에서 56줄 중 8줄, 26.22에서 41줄 중 8줄이 `⇒`가 없다. 버그 수정 줄(`버그 수정: 이제 ...`), 사용 판정, 툴팁, "신규 - ..."(26.22 멜 리워크: 새 능력 설명이 `<li>`로만 나열), "몬스터 대상 피해량: ... 225%의 피해" 같은 서술형이 있다.
- **복잡한 값**: 레벨 구간("1,150~3,500 (챔피언 레벨에 따라)"), 새 계수 추가("+추가 체력의 150%")는 숫자 개수가 달라서 단순 비교가 안 된다(26.23 애니 첫 줄이 모호로 분류됨).
- **리워크/신규 챔피언**: "신규"/"재작업" 블록은 방향 개념이 맞지 않아 "조정" 또는 별도 라벨이 맞다.

## 2. 데이터 기반 비교: Data Dragon / CommunityDragon

### 2.1 Data Dragon
- 버전 목록: `https://ddragon.leagueoflegends.com/api/versions.json` -> `["16.23.1","16.22.1",...]`. 즉 **ddragon 버전은 `16.x`이고 패치 노트 `26.x`와 연도 접두어가 다르다(26.23 <-> 16.23.1)**. 매핑은 "26.NN -> 16.NN.1"로 고정 규칙처럼 보이나, 다음 해 이후 규칙은 미확인.
- 한국어 데이터: `https://ddragon.leagueoflegends.com/cdn/16.23.1/data/ko_KR/championFull.json` -> 200, 2.5MB, 챔피언 173개(한국어 이름, 능력 이름, 툴팁).
- 16.22.1 vs 16.23.1을 직접 diff 했다. 비교 항목은 `stats`, 스펠의 `cooldown`, `cost`, `range`, `effect`, `tooltip`, `description`. **차이가 잡힌 챔피언은 4개뿐**이었다(추가로 tooltip 문구 1건은 챔피언 미확인): Azir(stats, 공격 사거리), KSante(W cost), Syndra(E cooldown + cost), Velkoz(R effect). 패치 노트의 챔피언 13개 중 **9개(애니, 바드, 이즈리얼, 갈리오, 나르, 르블랑, 마스터 이, 멜, 바이)가 ddragon diff에서 전혀 안 보였다**(숫자가 `effect`가 아니라 툴팁 변수/게임 내부 데이터 값에 있기 때문). 예: 애니 R의 `effect`는 전부 `[0,0,0]`이고 툴팁은 `{{ tibbersauradamage }}` 변수 참조뿐이라 실제 수치가 JSON에 없다.
- 노출되는 것: 기본 스탯(`hp`, `armor`, `attackrange`, ...), 스펠의 `cooldown`/`cost`/`range` 배열과 `effect` 일부, 툴팁 텍스트. 노출 안 되는 것: 최신 챔피언의 대부분의 능력 수치와 계수(AP/AD 비율), 아이템 유니크 효과 수치.
- 신선도: `16.23.1/data/ko_KR/championFull.json` 응답의 `Last-Modified: Tue, 17 Nov 2026 21:21:54 GMT`. 패치 노트의 `displayedPublishDate`가 2026-11-17T19:00Z이므로 **노트 공개 약 2시간 20분 뒤**에 올라온 셈이다(패치 당일 늦은 시각). 노트보다 먼저 쓸 수는 없다.
- 라이선스: Riot 개발자 포털에 ddragon 페이지(`developer.riotgames.com/ddragon.html`)가 있으며 개발자 정책 하에서 사용하는 공식 정적 데이터다. 세부 약관은 미확인(상업적 사용 여부).

### 2.2 CommunityDragon
- `https://raw.communitydragon.org/` 홈페이지: "Every League of Legends file from every patch since 2017, unpacked from the game client". 폴더 `16.22/`, `16.23/` 등 패치별로 존재한다.
- 챔피언 바이너리(원시 게임 데이터): `https://raw.communitydragon.org/16.23/game/data/characters/annie/annie.bin.json` -> 200, 57KB. 16.22와 16.23을 평탄화해 diff하면 **40개 키가 다르고 애니 R의 수치 변화가 그대로 잡힌다**: `AnnieR/mSpell/DataValues/1/values/0..6`이 4,8,12,...에서 5,10,15...로, `DataValues/2/values`가 15->10, 45->50, 60->70 등으로 바뀜. 즉 ddragon이 놓친 값도 잡힌다.
- 그러나 **키 이름이 내부 표현**이다(`DataValues/1`, `{d1df3c3f}` 같은 해시 키, `DataValuesModeOverride/cherry`는 아레나 모드 오버라이드가 섞임). 값이 무엇인지(오라 초당 피해? 쿨다운?)를 알려면 같은 파일의 `name` 필드와 스펠 스크립트를 해석해야 하고, 일부는 이름 없는 해시다. 방향 판정(쿨다운 감소 = 버프)도 각 이름을 사람이 매핑해야 한다. 7레벨 배열은 노트의 3레벨(R)과 모양이 다르다.
- 한국어 UI 데이터: `https://raw.communitydragon.org/16.23/plugins/rcp-be-lol-game-data/global/ko_kr/v1/champions/1.json` -> 200, `Last-Modified: Wed, 25 Nov 2026 08:44:49 GMT`(패치 후 8일이므로 이 파일의 신선도는 "그 시점 갱신"이고 패치 당일 생성 여부는 미확인). 한국어 `dynamicDescription`(`@TibbersAuraDamage@` 변수 템플릿)과 이름이 있으나 숫자 값은 따로 `effectAmounts`/`coefficients`에 있고 구조가 복잡하다.
- 평가: 객관적이지만 **"어떤 값이 어떻게 바뀌었는지 사람이 읽을 문장"을 만들기 어렵다**. PBE 폴더(`pbe/`)를 diff하면 패치 전에 변경을 미리 알 수는 있으나(미확인, 이번에는 PBE 접근을 시험하지 않음) 공개 전 정보라 팬 사이트에 쓰기에는 부적절할 수 있다. 구현 비용이 높고 챔피언 이름 매핑, 모드 오버라이드 필터링, 이름 해시 해석이 필요하다.

### 2.3 Riot 개발자 API
- `developer.riotgames.com/apis`의 API 목록: account-v1, champion-mastery-v4, champion-v3, clash-v1, league-exp-v4, league-v4, lol-challenges-v1 등. **패치 노트나 밸런스 변경 엔드포인트는 없다**(champion-v3은 무료 로테이션). WebSearch로도 공식 패치노트 API는 안 나왔다. 확정.

## 3. 서드파티

### 3.1 LoL Wiki (wiki.leagueoflegends.com, Weird Gloop)
- 패치 페이지 `https://wiki.leagueoflegends.com/en-us/V26.23` 존재(200). MediaWiki API 응답: `https://wiki.leagueoflegends.com/en-us/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&titles=V26.23&format=json` -> 200, wikitext 18KB.
- wikitext는 영어이고 **줄마다 방향 동사가 있다**: `Tibbers base health increased to ... from ...`, `Base attack range increased to 550 from 525.`, `Shield amount increased to ...`. 챔피언은 `;{{ci|Annie}}`, 능력은 `{{ai|Summon: Tibbers|Annie}}` 템플릿이다. 즉 "increased/decreased/reduced"로 줄 단위 방향을 결정할 수 있고 LLM 없이도 파싱이 쉽다. (다만 이 방향 표현은 위키 편집자가 쓴 것이라 오타나 누락 가능성은 있다.)
- 신선도: V26.23 문서 첫 리비전 `2026-11-16T19:02:46Z`(노트 공개 전에 선작성됨), 이후 12개 리비전이 11-25까지 이어졌다. 즉 패치 당일에는 초안이고 며칠에 걸쳐 수정된다.
- **한국어 없음**: `/ko-kr/V26.23`, `/ko/V26.23`은 302(리다이렉트)였고 한국어 판이 없는 것으로 보인다(리다이렉트 목적지는 추적하지 않음). 챔피언 이름은 영문뿐이라 ddragon ko_KR로 별도 매핑해야 한다.
- 라이선스: API `siprop=rightsinfo` -> `CC BY-SA 3.0`(`https://creativecommons.org/licenses/by-sa/3.0/`). Weird Gloop 정책 문서(meta.weirdgloop.org/w/Meta:Copyrights)는 위키마다 라이선스가 다르다고 하며, 출처 표기(원문 링크 또는 저자 목록)와 변경물 동일 조건 배포를 요구한다. 자동 접근/API 규칙은 그 페이지에 없었다. `robots.txt`는 `Disallow: /*api.php`(API 경로 크롤러 차단), `Special:`, `Bucket:` 등을 막는다. 즉 API는 동작하지만 robots 상 일반 크롤러에는 허용되지 않으므로 사용하려면 Weird Gloop 정책을 따로 확인해야 한다.
- 평가: 영어 전용 + SA 라이선스(문장을 가져다 쓰면 파생물 라이선스 전염) + API robots 금지 + 선작성 후 수정으로 신뢰도 변동. **권하지 않는다.**

### 3.2 Leaguepedia (lol.fandom.com)
- `api.php?action=query&meta=siteinfo&siprop=rightsinfo` -> 200, `CC BY-SA 3.0`(fandom.com/licensing). 그러나 위키 페이지(`Special:CargoTables`)와 `robots.txt`는 Cloudflare 챌린지("Just a moment...", HTTP 403)로 막혔다. 즉 자동 접근 불안정.
- Leaguepedia는 프로 경기(e스포츠) 데이터베이스가 중심이다. Cargo 테이블 목록 자체를 확인하지 못해 **패치 변경 테이블 존재 여부는 미확인**(WebSearch로도 확인 못함). 따라서 후보에서 제외.

### 3.3 방향을 이미 표시하는 공개 API/피드
- WebSearch 2회(패치 버프/너프 API/피드)로 **공개 API나 JSON 피드는 찾지 못했다**. 검색 결과는 Riot 패치 노트 본문과 u.gg 뉴스 글뿐이다. 존재하는 서드파티(op.gg, u.gg, Mobalytics, metasrc)는 챔피언별 버프/너프 라벨 API를 공개하지 않는 것으로 보인다(공식 문서 미발견, 완전한 부재 증명은 아님).
- robots: u.gg, metasrc는 `Content-Signal: search=yes, ai-train=no, use=reference`와 AI 크롤러 개별 Disallow(Amazonbot, Applebot-Extended 등)를 둔다. 콘텐츠를 가져와 AI 처리하는 용도는 약관/신호상 맞지 않는다. op.gg robots는 요청 실패(HTTP 000, 연결 안 됨), Mobalytics robots는 200이나 내용 미확인.
- 한국어 패치 요약 사이트는 이번에 직접 조사하지 않았다(미확인).

### 3.4 그 밖의 비공식 래퍼
- WebSearch 결과에 "riotgames-news-api"(GitHub soraclee) 같은 비공식 뉴스 API가 있으나 패치 상세 변경이 아니라 뉴스 목록이고, 직접 검증하지 않았다.

## 4. 옵션 비교표

| 옵션 | 분류 신뢰도 | 한국어 | 패치 당일 신선도 | 법적/약관 | 구현 비용 | LLM 필요 |
|---|---|---|---|---|---|---|
| A. Riot ko HTML 파싱 + 숫자 휴리스틱 | 줄 단위 높음(수치 줄 대부분), 모호 줄은 낮음 | 원문 그대로(챔피언·능력 이름 한국어) | 공개 즉시 | 공식 원문, robots 허용. 사이트 이용약관 상세는 미확인 | 낮음(HTML 파서 + 규칙 ~100줄) | 모호 줄/요약만 |
| B. Riot ko HTML + LLM 전량 | 중-높음, 환각 위험 | 한국어 | 즉시 | 같음 | 낮음(현 계획) | 전량(비용↑) |
| C. ddragon diff | 객관적이나 누락 큼(13개 중 9개 못 잡음) | ko_KR 이름 있음 | 노트 후 약 2시간 20분 | 공식 정적 데이터 | 낮음 | 요약문은 필요 |
| D. CommunityDragon bin diff | 값은 정확, 의미 해석 불가(해시 키) | 일부(ko_kr 별도 JSON) | 미확인(폴더는 패치 후 존재) | 커뮤니티 미러, Riot IP | 높음 | 요약에 필요 |
| E. LoL Wiki wikitext | 줄마다 방향 동사 있음(높음) | 없음(영어) | 선작성되나 며칠간 수정 | CC BY-SA 3.0 + API robots 금지 | 중간 | 번역/요약 필요 |
| F. Leaguepedia | 미확인 | 없음 | 미확인 | CC BY-SA, 챌린지 차단 | 높음 | - |
| G. 서드파티 라벨 API | 해당 API 못 찾음 | - | - | u.gg/metasrc는 ai-train=no | - | - |
| H. Riot 개발자 API | 패치 노트 엔드포인트 없음(확정) | - | - | - | - | - |

## 5. 숫자 휴리스틱 프로토타입 결과 (스크래치패드, 리포 코드 아님)
라벨에 `재사용 대기시간/마나/소모/시전 시간/지연`이 있으면 "감소 = 버프"로 뒤집고, 그 외는 "증가 = 버프"로 보는 단순 규칙으로 `⇒` 줄을 판정했다(숫자 개수가 다르거나 증감이 섞이면 모호).

- 26.23: 챔피언 13개, 25줄 중 모호 3줄(12%). 챔피언별 결과는 사람이 읽은 방향과 합치했다: 아지르/바드/이즈리얼/갈리오/멜/바이 = 버프, 르블랑·마스터 이 = 너프(계수 감소), 신드라 = 너프(재사용 대기시간·마나 소모 증가), 크산테 = 혼합(버프+너프 -> 조정), 애니 첫 줄 모호(추가 계수 신설).
- 26.17: 29줄 중 모호 5, 26.19: 36줄 중 3, 26.21: 56줄 중 17, 26.22: 41줄 중 17. **패치마다 모호 비율이 크게 다르다**(리워크/신규 능력 비중이 큰 패치에서 약 30~40%).
- 해석: 일반 패치에서는 대부분 코드로 해결되고, 리워크/신규/버그 수정이 많은 패치만 LLM 비중이 커진다.
- 한계: 정답 레이블이 없어 정확도를 수치로 검증하지 않았다(26.23만 눈으로 확인). 라벨 키워드 목록은 "공격 속도", "치명타 확률" 같은 항목을 고려하지 않았고(증가=버프라 맞음), "최소 피해량 감소" 같은 예외는 없는지 더 봐야 한다. 하드코딩이 아닌 설정 파일로 키워드를 두는 방식이 프로젝트 규칙에 맞다.

## 6. 권장안

**하이브리드(옵션 A + 필요 시 LLM)**

1. **수집**: ko-kr 목록 페이지에서 최신 패치 링크를 찾고(슬러그가 바뀔 수 있어 목록 파싱), `__NEXT_DATA__` -> `patchNotesRichText.richText.body`를 꺼낸다. 헤드리스 브라우저 불필요, UA만 일반 값.
2. **파싱(코드)**: `#patch-champions` ~ 다음 `h2` 사이에서 `patch-change-block`을 순회해 `{ddragonId(이미지 URL), 이름(ko), 요약(context), 능력별 [제목, 줄 목록(label, before, after, 원문 HTML/텍스트)]}`를 만든다. 아이템 블록은 범위 밖이면 자동 제외된다. 이 단계는 LLM이 필요 없고 **줄 원문은 파싱된 텍스트 그대로**라 "인용 줄이 원문에 있는지" 검증이 문자열 포함 검사 하나로 끝난다.
3. **줄 방향(코드)**: 위 5절 규칙으로 줄마다 buff / nerf / 모호를 정한다. 챔피언 단위로 모든 줄이 buff면 버프, 모두 nerf면 너프, 섞이면 조정.
4. **LLM은 예외만**: 모호 줄이 있거나 "신규/재작업/버그 수정" 줄만 있는 챔피언에 한해, `context` 요약 + 해당 줄들을 입력해 방향과 한 줄 요약을 받는다. 출력에는 인용한 줄을 그대로 넣게 하고 코드가 파싱 텍스트와 일치하는지 대조한다(불일치하면 그 챔피언은 "조정" + 요약 없음 등으로 폴백). 요약문 단독 생성은 `context`에 이미 한국어 설명이 있으므로 그것을 그대로 쓰거나 1문장으로 줄이는 용도로 충분하다.
5. **교차 검증(선택)**: ddragon ko_KR(`16.NN.1`)로 챔피언 한국어 이름 정합성, 능력 이름 일치를 확인하는 정도로 쓴다. diff 자체는 누락이 커서 주 판정에 쓰지 않는다.

기대 효과: LLM 호출이 패치당 챔피언 0~수 개로 줄어든다(26.23은 3개 챔피언 정도가 후보). 구독 사용량도 크게 줄고, 환각 위험은 코드 판정 부분에서 사라진다.

## 7. 미확인 / 남은 위험
- Riot 사이트 이용약관상 자동 수집·2차 저작물(요약 노출) 허용 범위는 확인하지 못했다(`robots.txt`는 허용). 원문 링크와 출처를 항상 표시하고, 줄 인용은 최소화하는 편이 안전하다(프로젝트 규칙 "외부 데이터는 원문 URL과 출처 보존"과 일치).
- `__NEXT_DATA__` 구조와 블레이드 이름은 사이트 개편 시 바뀔 수 있다. 파서는 구조가 안 맞으면 실패로 처리하고 이전 데이터를 유지하는 기존 수집 규칙과 맞다.
- 공개 시각: 패치 노트 `displayedPublishDate`는 11-17T19:00Z였으나 LoL Wiki 문서는 그보다 하루 앞서 생성되어 정확한 한국어 노트 공개 시각은 확인하지 못했다.
- 과거 패치(26.17~26.22)에서 챔피언 블록 구조가 같음은 확인했으나, 시즌 이전(14.x 등) 구조는 보지 않았다.
- op.gg robots와 Mobalytics robots 본문, 한국어 서드파티 패치 요약 사이트는 조사하지 못했다.

## 8. 사용한 주요 URL
- https://www.leagueoflegends.com/ko-kr/news/tags/patch-notes/
- https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes
- https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-23-notes
- https://ddragon.leagueoflegends.com/api/versions.json
- https://ddragon.leagueoflegends.com/cdn/16.23.1/data/ko_KR/championFull.json
- https://raw.communitydragon.org/16.23/game/data/characters/annie/annie.bin.json
- https://raw.communitydragon.org/16.23/plugins/rcp-be-lol-game-data/global/ko_kr/v1/champions/1.json
- https://wiki.leagueoflegends.com/en-us/V26.23 (API: /en-us/api.php?action=query&prop=revisions&titles=V26.23)
- https://wiki.leagueoflegends.com/robots.txt
- https://meta.weirdgloop.org/w/Meta:Copyrights
- https://lol.fandom.com/api.php (rightsinfo)
- https://developer.riotgames.com/apis
- https://u.gg/robots.txt, https://www.metasrc.com/robots.txt
