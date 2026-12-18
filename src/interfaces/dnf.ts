/** `config/dnf.json` */
export interface DnfConfig {
    /** 네오플 Open API 기준 URL(끝 `/` 없음) */
    baseUrl: string;
    /** 캐릭터·아이템 이미지 서버(키 없이 받을 수 있어 브라우저가 직접 받음) */
    imageBaseUrl: string;
    /** 웹 장비창 주소의 기준(검색 결과 `url`) */
    webBaseUrl: string;
    /** 네오플 요청 하나의 timeout(ms) */
    timeoutMs: number;
    /** 같은 요청을 메모리에 두는 시간(초). 디스크에는 저장하지 않음 */
    cacheTtlSec: number;
    /** 메모리 캐시 항목 수 상한 */
    cacheMaxEntries: number;
    /** 서버 목록을 메모리에 두는 시간(초) */
    serversTtlSec: number;
    /** 검색 결과 수의 기본값이자 상한 */
    searchLimitMax: number;
    /** 클라이언트(IP) 하나당 `/api/dnf/*` 분당 요청 상한 */
    rateLimitPerMin: number;
    /** 캐릭터 이미지 `zoom` 값 */
    characterZoom: number;
}

// ---------------------------------------------------------------------------
// 우리 API 응답(`/api/dnf/*`). 웹과 텔레그램 봇이 읽는 계약 — 필드는 더하기만 한다.
// ---------------------------------------------------------------------------

/** 오류 응답: 404 `{ error: 'not found' }`, 400 `{ error: 'bad request', field }`, 429 `{ error: 'rate limited' }`, 503 `{ error: 'unavailable', reason }` */
export type DnfUnavailableReason = 'no-key' | 'maintenance' | 'upstream';

/** `GET /api/dnf/servers` 항목 */
export interface DnfServer {
    serverId: string;
    serverName: string;
}

export interface DnfServersResponse {
    items: DnfServer[];
}

/** `GET /api/dnf/search` 항목(봇도 이 모양을 쓴다) */
export interface DnfSearchItem {
    serverId: string;
    serverName: string;
    characterId: string;
    characterName: string;
    level: number;
    jobName: string;
    jobGrowName: string;
    /** 명성. 검색 결과에 없을 수 있다 */
    fame: number | null;
    /** 모험단. `adventure=1`로 요청했을 때만 채운다(아니면 null) */
    adventureName: string | null;
    /** 웹 장비창 주소 `<webBaseUrl>/dnf/<serverId>/<characterId>` */
    url: string;
}

export interface DnfSearchResponse {
    items: DnfSearchItem[];
}

/** 조율 정보. `level`은 조율 단계, `setPoint`는 그 장비의 세트 pt. API가 안 준 값은 null */
export interface DnfTune {
    level: number | null;
    setPoint: number | null;
}

/** 세트 pt. `adjustedPoint`(보정)는 장비 세트에만 있다 */
export interface DnfSetPoint {
    current: number | null;
    adjustedPoint: number | null;
}

export interface DnfCharacterBasic {
    serverId: string;
    serverName: string;
    characterId: string;
    characterName: string;
    level: number;
    jobName: string;
    jobGrowName: string;
    fame: number | null;
    adventureName: string | null;
    guildName: string | null;
    /** 캐릭터 이미지(네오플 이미지 서버, 키 불필요) */
    imageUrl: string;
}

/** 옵션 한 줄(마법부여·서약 효과). 값은 숫자 또는 "10%" 같은 문자열 */
export interface DnfStat {
    name: string;
    value: string | number;
}

/** 장비 한 칸. `itemRarity`는 네오플 한글 등급 이름(커먼·언커먼·레어·유니크·레전더리·에픽·크로니클·태초 등) 그대로 */
export interface DnfEquipmentItem {
    slotId: string;
    slotName: string;
    itemId: string;
    itemName: string;
    itemRarity: string;
    /** 툴팁용: 종류(예: 판금 상의) */
    itemTypeDetail: string;
    /** 툴팁용: 레벨 제한 */
    itemAvailableLevel: number;
    /** 툴팁용: 등급(상급·최상 등 네오플 표기 그대로). 없으면 null */
    itemGradeName: string | null;
    reinforce: number;
    amplificationName: string | null;
    refine: number;
    setItemName: string | null;
    /** 툴팁용: 마법부여 옵션. 없으면 [] */
    enchant: DnfStat[];
    tune: DnfTune | null;
    imageUrl: string;
}

export interface DnfEquipmentSet {
    setItemName: string;
    setItemRarityName: string;
    setPoint: DnfSetPoint | null;
}

export interface DnfEquipment {
    items: DnfEquipmentItem[];
    sets: DnfEquipmentSet[];
}

export interface DnfOathInfo {
    itemId: string;
    itemName: string;
    itemRarity: string;
    setPoint: number | null;
    /** 툴팁용: 서약 강화 옵션. 없으면 [] */
    status: DnfStat[];
    imageUrl: string;
}

export interface DnfOathCrystal {
    slotNo: number;
    itemId: string;
    itemName: string;
    itemRarity: string;
    tune: DnfTune | null;
    imageUrl: string;
}

export interface DnfOathSet {
    setName: string;
    setOptionName: string;
    setPoint: DnfSetPoint | null;
}

/** 서약. 서약 정보가 없는 캐릭터는 `info`·`setInfo`가 null, `crystals`는 [] */
export interface DnfOath {
    info: DnfOathInfo | null;
    crystals: DnfOathCrystal[];
    setInfo: DnfOathSet | null;
}

export interface DnfCloneItem {
    itemId: string;
    itemName: string;
    imageUrl: string;
}

export interface DnfEmblem {
    slotNo: number;
    slotColor: string;
    itemId: string;
    itemName: string;
    itemRarity: string;
    imageUrl: string;
}

export interface DnfAvatarItem {
    slotId: string;
    slotName: string;
    itemId: string;
    itemName: string;
    itemRarity: string;
    clone: DnfCloneItem | null;
    emblems: DnfEmblem[];
    optionAbility: string | null;
    imageUrl: string;
}

export interface DnfArtifact {
    /** `RED` · `BLUE` · `GREEN` */
    slotColor: string;
    itemId: string;
    itemName: string;
    itemRarity: string;
    imageUrl: string;
}

export interface DnfCreature {
    itemId: string;
    itemName: string;
    itemRarity: string;
    clone: DnfCloneItem | null;
    artifacts: DnfArtifact[];
    imageUrl: string;
}

/** `GET /api/dnf/characters/:serverId/:characterId`. 장착한 크리쳐가 없으면 `creature`는 null */
export interface DnfCharacterResponse {
    basic: DnfCharacterBasic;
    equipment: DnfEquipment;
    oath: DnfOath;
    avatar: DnfAvatarItem[];
    creature: DnfCreature | null;
}

// ---------------------------------------------------------------------------
// 네오플 응답 중 우리가 읽는 필드(나머지는 무시)
// ---------------------------------------------------------------------------

export interface NeopleServers {
    rows: { serverId: string; serverName: string }[];
}

export interface NeopleSearchRow {
    serverId: string;
    characterId: string;
    characterName: string;
    level: number;
    jobName: string;
    jobGrowName: string;
    fame?: number;
}

export interface NeopleSearch {
    rows: NeopleSearchRow[];
}

export interface NeopleBasic extends NeopleSearchRow {
    adventureName: string | null;
    guildName: string | null;
}

export interface NeopleTune {
    level?: number;
    setPoint?: number;
}

export interface NeopleEquipment {
    equipment: {
        slotId: string;
        slotName: string;
        itemId: string;
        itemName: string;
        itemRarity: string;
        itemTypeDetail: string;
        itemAvailableLevel: number;
        itemGradeName: string | null;
        setItemName: string | null;
        enchant?: { status?: { name: string; value: string | number }[] };
        reinforce: number;
        amplificationName: string | null;
        refine: number;
        tune: NeopleTune[] | null;
    }[];
    setItemInfo?: {
        setItemName: string;
        setItemRarityName: string;
        active?: { setPoint?: { current?: number; adjustedPoint?: number } };
    }[];
}

export interface NeopleOath {
    oath: {
        info?: {
            itemId: string;
            itemName: string;
            itemRarity: string;
            setPoint?: number;
            oathUpgrade?: { status?: { key: string; value: string | number }[] };
        };
        crystal?: { slotNo: number; itemId: string; itemName: string; itemRarity: string; tune: NeopleTune | null }[];
        setInfo?: { setName: string; setOptionName: string; active?: { setPoint?: { current?: number } } };
    } | null;
}

export interface NeopleAvatar {
    avatar: {
        slotId: string;
        slotName: string;
        itemId: string;
        itemName: string;
        itemRarity: string;
        clone: { itemId: string; itemName: string } | null;
        // 엠블렘 칸이 없는 슬롯(예: 오라 스킨 아바타)은 null
        emblems: { slotNo: number; slotColor: string; itemId: string; itemName: string; itemRarity: string }[] | null;
        optionAbility: string | null;
    }[];
}

export interface NeopleCreature {
    creature: {
        itemId: string;
        itemName: string;
        itemRarity: string;
        clone: { itemId: string; itemName: string } | null;
        artifact: { slotColor: string; itemId: string; itemName: string; itemRarity: string }[];
    } | null;
}
