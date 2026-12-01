export interface Env {
    server: { nodeEnv: string; port: number };
    paths: { data: string; public: string; prompts: string };
    ai: { claudeBin: string; timeoutMs: number };
    logging: { level: string; access: boolean };
    api: { cacheMaxAgeSec: number };
    http: { timeoutMs: number; userAgent: string };
    tokens: { claudeCodeOauthToken: string | null };
    nexon: { apiKey: string | null };
}

export interface LoadEnvOptions {
    runtime?: string;
    runtimeBase?: string;
}

export type DataName = 'lol-patch' | 'maple-sunday' | 'status';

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
    args: string[];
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
}

/** `config/lol.json` 전체. 방향 규칙(LolRules)에 수집 설정이 더해진다. */
export interface LolConfig extends LolRules {
    /** 공식 한국어 패치노트 목록 페이지 */
    patchListUrl: string;
    /** 목록 항목 중 롤 패치 글의 URL 경로에 맞는 정규식(문자열). 최신순 첫 항목을 고른다 */
    patchUrlPattern: string;
    /** Data Dragon 기준 URL(끝 `/` 없음) */
    ddragonBaseUrl: string;
}

export type ChampionChange = ChampionVerdict | 'adjust';

/** `data/lol-patch.json`의 챔피언 한 명. 앱이 읽는 API 계약이라 필드는 더하기만 한다. */
export interface LolChampion {
    name: string;
    /** Data Dragon 챔피언 id(아이콘 URL용). 못 맞추면 null */
    key: string | null;
    change: ChampionChange;
    decidedBy: 'rule' | 'llm';
    summary: string;
    context: string;
    changes: { text: string; direction: LineDirection | null }[];
}

/** `data/lol-patch.json` */
export interface LolPatchData {
    updatedAt: string;
    patch: { version: string; title: string; url: string; publishedAt: string; champions: LolChampion[] };
}

/** `config/maple.json` */
export interface MapleConfig {
    apiBaseUrl: string;
    keyword: string;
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

/** `data/maple-sunday.json`. 앱이 읽는 API 계약이라 필드는 더하기만 한다. */
export interface MapleSundayData {
    updatedAt: string;
    event: { title: string; url: string; startsAt: string; endsAt: string; benefits: string[] } | null;
}
