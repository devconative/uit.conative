export interface Env {
    server: { nodeEnv: string; port: number };
    paths: { data: string; public: string; prompts: string };
    ai: { claudeBin: string; timeoutMs: number };
    logging: { level: string; access: boolean };
    /** corsOrigins: 브라우저에서 이 API를 다른 출처로 읽어도 되는 출처(정확히 일치). 빈 배열이면 CORS 헤더 없음 */
    api: { cacheMaxAgeSec: number; corsOrigins: string[] };
    http: { timeoutMs: number; userAgent: string };
    tokens: { claudeCodeOauthToken: string | null };
    nexon: { apiKey: string | null };
    /** 던전앤파이터(네오플) Open API 키. 비밀 파일이 없거나 비면 null(던파 API만 503). */
    neople: { apiKey: string | null };
    /** FCM 서비스 계정 값. 비밀 파일이 없으면 null(알림만 꺼짐). */
    push: PushSecret | null;
}

export interface PushSecret {
    projectId: string;
    clientEmail: string;
    privateKey: string;
}

export interface LoadEnvOptions {
    runtime?: string;
    runtimeBase?: string;
}

export type DataName = 'lol-patch' | 'lol-patch-previous' | 'lol-patch-attempts' | 'maple-sunday' | 'maple-sunday-attempts' | 'maple-sunday-push' | 'status';

export interface JobStatus {
    lastRunAt: string;
    lastSuccessAt: string | null;
    lastErrorAt: string | null;
    lastError: string | null;
}

export interface StatusData {
    jobs: Record<string, JobStatus>;
}

export type JobModuleName = 'lol-patch' | 'maple-sunday';

export interface JobDef {
    name: string;
    module: string;
    intervalMin: number;
}

export interface ScheduleConfig {
    timeZone: string;
    lock: { retryMs: number; maxWaitMs: number; heartbeatMs: number; staleMs: number };
    jobs: JobDef[];
}

export interface ClaudeConfig {
    /** 공통 인자 */
    args: string[];
    /** 텍스트 입력(stdin은 프롬프트 문자열, 출력은 JSON 하나) */
    textArgs: string[];
    /** 이미지 입력(stdin은 stream-json user 메시지, 출력은 stream-json) */
    imageArgs: string[];
    logChars: { stderr: number; cliError: number };
    tasks: Record<JobModuleName, { model: string }>;
}

/** `config/lol.json`. 라벨(첫 `:` 앞)에 이 문구가 들어 있으면 값이 줄어드는 것이 상향이다. */
export interface LolRules {
    lowerIsBetter: string[];
    /** 라벨·값에 이 말이 들어 있으면(`50% 감소 ⇒ 45% 감소` 등) 숫자 비교로 방향을 정할 수 없어 null */
    ambiguousWords: string[];
}

export type LineDirection = 'up' | 'down' | 'mixed';
export type ChampionVerdict = 'buff' | 'nerf';

export interface PatchListItem {
    title: string;
    url: string;
    publishedAt: string;
}

export interface RawChampion {
    name: string;
    context: string;
    changes: string[];
}

export interface PatchArticle {
    version: string;
    title: string;
    publishedAt: string;
    champions: RawChampion[];
    /** `#patch-items` 절의 아이템별 변경(챔피언과 같은 모양). 절이 없으면 빈 배열 */
    items: RawChampion[];
}

/** `config/lol.json` 전체. 방향 규칙(LolRules)에 수집 설정이 더해진다. */
export interface LolConfig extends LolRules {
    /** 공식 한국어 패치노트 목록 페이지 */
    patchListUrl: string;
    /** 목록 항목 중 롤 패치 글의 URL 경로에 맞는 정규식(문자열). 최신순 첫 항목을 고른다 */
    patchUrlPattern: string;
    /** Data Dragon 기준 URL(끝 `/` 없음) */
    ddragonBaseUrl: string;
    /** Data Dragon `item.json`의 `maps` 키 중 소환사의 협곡 번호. 같은 이름의 아이템이 여러 id(아레나 등)로 있어 이 맵에서 쓰이는 것만 아이콘으로 맞춘다 */
    ddragonItemMapId: string;
    /** 같은 패치 버전에서 Claude를 부를 수 있는 최대 횟수(검증·CLI 실패 포함). 넘으면 수동 재처리 전까지 부르지 않는다 */
    maxClaudeAttemptsPerVersion: number;
}

export type ChampionChange = ChampionVerdict | 'adjust';

/** `data/lol-patch.json`의 챔피언·아이템 한 항목. 앱이 읽는 API 계약이라 필드는 더하기만 한다. */
export interface LolChangeEntry {
    name: string;
    /** Data Dragon id(챔피언은 챔피언 id, 아이템은 아이템 번호 문자열. 아이콘 URL용). 못 맞추면 null */
    key: string | null;
    change: ChampionChange;
    decidedBy: 'rule' | 'llm';
    summary: string;
    context: string;
    changes: { text: string; direction: LineDirection | null }[];
}

export type LolChampion = LolChangeEntry;
export type LolItem = LolChangeEntry;

/** `data/lol-patch-attempts.json`. 패치 버전별 Claude 호출 시도 횟수 */
export interface LolPatchAttempts {
    version: string;
    attempts: number;
}

/** `data/lol-patch.json` */
export interface LolPatchData {
    updatedAt: string;
    patch: {
        version: string;
        title: string;
        url: string;
        publishedAt: string;
        champions: LolChampion[];
        /** 아이템별 변경. 아이템 지원 전에 저장된 파일에는 없고, 새로 저장하면 항상 있다(아이템이 없으면 `[]`) */
        items?: LolItem[];
    };
}

/** `config/maple.json` */
export interface MapleConfig {
    apiBaseUrl: string;
    keyword: string;
    /** 공지 이미지를 받아도 되는 호스트(정확히 일치) */
    imageHosts: string[];
    /** 이미지 한 장의 크기 상한(바이트) */
    maxImageBytes: number;
    /** Claude에 넘기는 이미지 수 상한(앞에서부터) */
    maxImagesPerNotice: number;
    /** 공지(+넘기는 이미지 목록) 하나당 Claude 호출 시도 상한 */
    maxClaudeAttemptsPerNotice: number;
    /** Claude 응답 검증: 혜택 줄 수 상한 */
    maxBenefitLines: number;
    /** Claude 응답 검증: 혜택 한 줄의 글자 수 상한 */
    maxBenefitChars: number;
    /** 새 공지 알림(FCM 주제 전송) 설정 */
    push: MaplePushConfig;
}

export interface MaplePushConfig {
    /** FCM 주제 이름(앱이 구독하는 값과 같아야 함) */
    topic: string;
    title: string;
    /** 혜택이 비었을 때 본문의 혜택 자리에 쓰는 문구 */
    fallbackBody: string;
}

/** `data/maple-sunday-push.json`: 알림을 이미 처리한(보냈거나 첫 실행에서 표시만 한) 마지막 공지. 이 URL이 아닌 새 공지가 나오면 한 번 보낸다. */
export interface MapleSundayPush {
    updatedAt: string;
    lastUrl: string | null;
}

/** `data/maple-sunday-attempts.json`(비공개). `key`는 공지 url + Claude에 넘길 이미지 URL 목록의 JSON */
export interface MapleSundayAttempts {
    key: string;
    attempts: number;
    done: boolean;
}

/** 넥슨 Open API `notice-event` 목록의 항목(문서 기준 필드. 실제 응답으로 아직 확인하지 못함). */
export interface NoticeEvent {
    title: string;
    url: string;
    notice_id: number;
    date: string;
    date_event_start: string;
    date_event_end: string;
}

/** `notice-event/detail` 응답. `contents`는 공지 본문 HTML. */
export interface NoticeEventDetail extends NoticeEvent {
    contents: string;
}

export interface MapleSundayEvent {
    title: string;
    url: string;
    startsAt: string;
    endsAt: string;
    benefits: string[];
    /** 공지 본문의 이미지(https 절대 URL, 문서 순서). 나중에 더한 필드라 옛 저장본에는 없다. */
    images?: string[];
}

/** `GET /api/maple/sunday`가 돌려주는 이벤트: 저장본과 같되 `images`는 항상 있다(옛 저장본은 `[]`). */
export interface MapleSundayEventResponse extends MapleSundayEvent {
    images: string[];
}

/** `data/maple-sunday.json`. 앱이 읽는 API 계약이라 필드는 더하기만 한다. `lastEvent`는 나중에 더한 필드라 옛 파일에는 없다(없으면 null로 본다). */
export interface MapleSundayData {
    updatedAt: string;
    event: MapleSundayEvent | null;
    lastEvent?: MapleSundayEvent | null;
}

/** `GET /api/maple/sunday` 응답. `event`는 진행 중인 이번 주 이벤트, `lastEvent`는 이미 끝난 가장 최근 이벤트(`event`와 같은 것이 아님). */
export interface MapleSundayResponse {
    updatedAt: string | null;
    event: MapleSundayEventResponse | null;
    lastEvent: MapleSundayEventResponse | null;
}

export * from './dnf';
