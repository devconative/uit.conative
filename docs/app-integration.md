# 앱 연동 안내 (uit API)

conative 모바일 앱이 `https://uit.conative.dev`의 GET API를 직접 읽어 홈 섹션(LoL 패치·썬데이 메이플)으로 보일 때 필요한 것을 모았습니다. 앱 작업은 이 저장소 밖에서 하므로, 여기서는 **API 계약과 웹이 쓰는 표시 규칙**만 설명합니다. 웹(`src/front`)과 같은 규칙을 따르면 두 화면이 같은 내용을 같은 뜻으로 보입니다.

## 계약

- 모두 `GET`, 인증 없음, JSON. 응답에 `Cache-Control: public, max-age=60`(`runtime.json` `api.cacheMaxAgeSec`).
- **필드는 더하기만** 합니다. 지우거나 이름·뜻을 바꾸지 않습니다. 앱은 모르는 필드를 무시하고, 아래에서 "선택"이라고 적은 필드는 없을 수 있다고 보고 읽어야 합니다.
- 데이터가 아직 없으면 404가 아니라 `200` + `{ updatedAt: null, … : null }`입니다.
- CORS: `https://www.conative.dev`(www 홈에서 uit 섹션을 브라우저로 직접 읽음)와 www 개발 서버 `http://localhost:8080`만 허용합니다(`src/config/runtime.json`의 `api.corsOrigins`). 네이티브 앱은 필요 없습니다. 다른 출처(예: 앱 웹 미리보기의 다른 포트)가 필요하면 이 목록에 더하거나 대리 요청을 씁니다. 요청에 쿠키·커스텀 헤더를 붙이지 마세요(preflight가 생기는데 서버는 OPTIONS를 따로 처리하지 않음).
- 시각은 ISO 8601(우리가 만드는 값은 UTC, 넥슨 값은 `+09:00` 그대로). 날짜 표시는 한국 시간(`Asia/Seoul`)으로 바꿔 씁니다.

| 경로                          | 용도                                            |
| ----------------------------- | ----------------------------------------------- |
| `GET /api/lol/patch`          | 최신 LoL 패치 요약                              |
| `GET /api/lol/patch/previous` | 직전 패치 하나(같은 모양)                       |
| `GET /api/maple/sunday`       | 이번 주 썬데이 메이플(+ 이미 끝난 가장 최근 것) |
| `GET /api/status`             | 수집 작업 상태(신선도·실패 표시용)              |

## `GET /api/lol/patch`

```json
{
  "updatedAt": "2026-12-02T02:59:28.368Z",
  "patch": {
    "version": "26.23",
    "title": "리그 오브 레전드 26.23 패치 노트",
    "url": "https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes",
    "publishedAt": "2026-11-17T19:00:00.000Z",
    "champions": [
      {
        "name": "르블랑",
        "key": "Leblanc",
        "change": "nerf",
        "decidedBy": "rule",
        "summary": "Q 주문력 계수가 40%에서 35%로 줄었어요",
        "context": "르블랑의 피해량은 다소 높습니다. … 계수를 하향했습니다.",
        "changes": [
          {
            "text": "주문력 계수(최초 및 표식 피해량): 주문력의 40% ⇒ 주문력의 35%",
            "direction": "down"
          }
        ]
      }
    ],
    "items": [
      {
        "name": "벼락폭풍검",
        "key": "6699",
        "change": "nerf",
        "decidedBy": "rule",
        "summary": "발동 시 현재 체력 비례 추가 피해가 줄었어요",
        "context": "벼락폭풍검은 … 발동 피해량을 하향했습니다.",
        "changes": [
          {
            "text": "추가 피해량: 대상 현재 체력의 [9% || 7%] ⇒ 대상 현재 체력의 [8% || 6%]",
            "direction": "down"
          }
        ]
      }
    ]
  }
}
```

(값은 설명용으로 줄였습니다.)

- `change`: `buff`(상향) / `nerf`(하향) / `adjust`(조정, 상향·하향이 섞였거나 판단하기 어려움). 웹은 상향 ▲ 초록, 하향 ▼ 빨강, 조정 ● 중립으로, **기호 + 색**(색만으로 구분하지 않음).
- `summary`: 한 줄 요약(해요체). `context`: 원문의 개발자 설명 문단(길 수 있음, 웹은 칩을 펼쳤을 때만). `changes[].text`: 원문 변경 줄 그대로. `direction`은 숫자 방향(`up`/`down`/`mixed`/`null`)이며 화면에 쓸 필요는 없습니다(아이템 가격처럼 낮을수록 좋은 값이 있어 `up`이 곧 상향은 아님 — 판정은 `change`만 쓰세요).
- `decidedBy`: `rule`(숫자 규칙) / `llm`(Claude 판정). 표시용이 아니라 참고용.
- `key`: 아이콘용 Data Dragon id. 못 맞추면 `null`(아이콘 없이 이름만).
  - 챔피언: `https://ddragon.leagueoflegends.com/cdn/<버전>/img/champion/<key>.png`
  - 아이템: `https://ddragon.leagueoflegends.com/cdn/<버전>/img/item/<key>.png`
  - `<버전>`은 `https://ddragon.leagueoflegends.com/api/versions.json`의 첫 값(패치 `version`과 형식이 다름, 예: `15.23.1`).
- `items`는 **선택**: 아이템 지원 전에 저장된 데이터에는 없습니다. 없거나 `[]`이면 아이템 묶음을 생략합니다. 시즌 첫 패치는 구조가 달라 `[]`일 수 있습니다.
- `title`은 영어(`Patch 26.1 Notes`)일 때가 있어 웹은 쓰지 않고 카드 제목을 "LoL 26.23 · 11.18"(`version` · `publishedAt`의 한국 날짜)처럼 만듭니다. 앱도 `version`을 권합니다.
- `url`: 원문 링크("원문 보기"). Riot 비공식 고지 문구("League of Legends 관련 내용은 Riot Games의 공식 콘텐츠가 아니며 Riot Games의 승인을 받지 않았습니다.")를 함께 보이는 것을 권합니다.
- 데이터 없음: `{ "updatedAt": null, "patch": null }` → "아직 패치 정보가 없어요".

## `GET /api/lol/patch/previous`

`/api/lol/patch`와 같은 모양으로 직전 패치 **하나**. 새 패치가 저장될 때 그 전 것이 여기로 옮겨집니다. 운영을 시작한 뒤 첫 새 패치가 나오기 전까지는 `{ "updatedAt": null, "patch": null }`이고, 그때는 "이전 패치" 전환을 숨깁니다. 웹은 카드에 "이전 패치(26.xx)" 버튼을 두고 누르면 같은 카드 안에서 바꿔 보입니다(이전 패치를 보는 동안 신선도 줄은 숨김).

## `GET /api/maple/sunday`

```json
{
  "updatedAt": "2026-12-02T03:02:56.574Z",
  "event": null,
  "lastEvent": {
    "title": "썬데이 메이플",
    "url": "https://maplestory.nexon.com/News/Event/…",
    "startsAt": "2026-11-29T00:00+09:00",
    "endsAt": "2026-11-29T23:59+09:00",
    "benefits": ["…", "…"],
    "images": ["https://lwi.nexon.com/maplestory/…/….png"]
  }
}
```

- `event`: **진행 중인 이번 주 이벤트**만. 끝나면 `null`(수집 주기와 관계없이 서버가 종료 시각으로 거릅니다).
- `lastEvent`(**선택**, 2026-12-02 추가): 이미 끝난 가장 최근 이벤트. 진행 중인 이벤트이거나 `event`와 같은 것은 오지 않습니다. 옛 서버 응답에는 없을 수 있습니다.
- `images`(2026-12-03 추가): 공지 본문의 이미지 URL(`https://` 절대 URL만, 문서 순서). **`event`·`lastEvent`에 항상 있고**, 없으면 `[]`입니다(옛 저장본도 `[]`로 채워 응답). 혜택 요약은 항목을 빠뜨릴 수 있고 이미지가 원문 그대로라 함께 보입니다.
- **이미지 URL은 넥슨 도메인(현재 `lwi.nexon.com`)이며 웹·앱이 그 URL을 직접 요청한다(핫링크, 우리 서버는 이미지를 저장·중계하지 않음). 호스트가 바뀌면 이 문서에 적는다.**
- 표시 규칙(웹과 같게):
  - `event`가 있으면 그것만. 카드 머리에 기간(`11.29(일)`, 하루면 하루만).
  - `event`가 `null`이고 `lastEvent`가 있으면 "이번 주 공지가 아직 없어요" 한 줄 + 흐린 상자에 **"지난주 · 종료 · 11.29(일)" 배지**와 `lastEvent`. 이때 **카드 머리에는 날짜를 두지 않습니다**("이번 주" 제목 옆 날짜는 이번 주로 읽힘).
  - 둘 다 `null`이면 "이번 주 썬데이 메이플 공지가 아직 없어요".
  - `images`가 있으면(`event`·`lastEvent` 공통) 제목 아래에 **첫 이미지를 작은 썸네일**로 보이고(대체 글 "썬데이 메이플 공지 이미지", 지연 로딩, Referer 없이 요청), 누르면 **전체 화면으로 확대**합니다: 모든 이미지를 세로로 이어 화면 폭에 맞추고 세로 스크롤, 닫기 버튼·Esc·배경 탭으로 닫기, 열린 동안 뒤 화면 스크롤 잠금. 혜택 목록과 원문 링크는 그대로 둡니다.
- `benefits`는 공지 이미지를 AI가 읽어 뽑으므로(2026-12-05~) **새 공지가 올라온 직후 잠깐 `[]`일 수 있고**(저장 뒤 채움), 읽기에 실패하면 계속 `[]`입니다. `[]`이면 "혜택은 공지 원문에서 확인해 주세요". 필드 모양은 그대로입니다. `url`은 "공지 원문 보기".
- 썬데이 공지는 보통 금요일(금요일이 공휴일이면 목요일)에 올라옵니다.
- 출처 표시: "메이플스토리 데이터 출처: NEXON Open API"(https://openapi.nexon.com).

## `GET /api/status` (신선도)

```json
{
  "jobs": {
    "lol-patch": {
      "lastRunAt": "…",
      "lastSuccessAt": "…",
      "lastErrorAt": null,
      "lastError": null
    },
    "maple-sunday": {
      "lastRunAt": "…",
      "lastSuccessAt": "…",
      "lastErrorAt": "…",
      "lastError": "…"
    }
  }
}
```

카드 머리 아래 한 줄(웹 `Freshness`):

- `lastSuccessAt`이 있으면 "n분/시간/일 전 확인"(마지막으로 수집에 성공한 때), 없으면 데이터 `updatedAt` 기준 "n… 전 갱신". 1분 미만은 "방금", 시간·일은 내림.
- `lastErrorAt`이 있고 `lastSuccessAt`이 없거나 그보다 나중이면 "⚠ 갱신 실패 중"(데이터가 비어 있어도).
- **`lastError` 문구는 보이지 않습니다**(내부 메시지).
- 상태를 못 받았으면 이 줄만 생략하고 카드는 그대로.
- 작업 이름: LoL 카드 `lol-patch`, 메이플 카드 `maple-sunday`.

## 알림 (FCM 주제 `maple-sunday`)

새 썬데이 메이플 공지가 올라와 저장되면 서버가 FCM **주제**로 알림을 한 번 보냅니다. 앱은 주제를 구독만 하고(기기 토큰을 이 서버로 보내지 않음, API는 계속 GET 전용), 알림을 켜는 사람만 구독합니다.

- **주제 이름**: `maple-sunday`. 서버는 `src/config/maple.json`의 `push.topic`, 앱은 자기 설정에 같은 값을 둡니다(두 곳이 어긋나면 알림이 가지 않으니 바꿀 때 같이).
- **메시지**: `notification.title` = "이번 주 썬데이 메이플"(`push.title`), `notification.body` = `기간 · 혜택 첫 줄`(예 `12.13(일) · 주문의 흔적 강화 비용 50% 할인`, 기간은 웹 카드 머리와 같은 표기이고 혜택이 비면 "혜택은 공지에서 확인해 주세요"), `data` = `{ "kind": "maple-sunday", "url": "<공지 원문 URL>" }`(FCM `data` 값은 문자열).
- **보내는 때**: 새 공지(마지막으로 알린 공지와 다른 `url`)를 저장한 뒤 한 번. 같은 공지는 다시 보내지 않고, 서버가 알림을 처음 켠 실행에서는 이미 올라와 있던 공지를 보내지 않습니다. 혜택은 읽힌 뒤에 보내므로 공지가 올라온 시각보다 늦을 수 있습니다(수집 주기 `schedule.json` 60분 + 이미지 읽기).
- **앱이 할 일**: 알림을 누르면 `data.kind === "maple-sunday"`로 썬데이 메이플을 보여 주는 화면으로 열고, 원문은 `data.url`(또는 API의 `event.url`)입니다. 같은 내용은 `GET /api/maple/sunday`로도 읽을 수 있습니다.
- 서버 쪽 전송 실패는 `GET /api/status`의 `maple-sunday-push`에만 남고(카드 신선도 줄과 무관, `lastError` 문구는 보이지 않음) 카드·`maple-sunday` 상태에는 영향이 없습니다.

## 바뀌면

이 문서와 `docs/reference.md` API 표를 같이 고치고, `docs/README.md` 결정 이력에 남깁니다. 앱 쪽 타입 사본(앱은 이 저장소의 `src/interfaces/index.ts`를 import할 수 없음)은 이 문서를 기준으로 맞춥니다.
