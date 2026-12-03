import type { MapleConfig, MapleSundayData, MapleSundayEvent, NoticeEvent, NoticeEventDetail } from '../../../interfaces';
import { getEnv, isObject } from '../../env';
import { extractBenefits, extractImages, findSunday, loadMapleConfig } from '../../maple/sunday';
import { readData, writeData } from '../../store';
import { runClaudeJson } from '../services/claude';
import { fetchJson, HttpError } from '../services/http';

export interface MapleSundayDeps {
    config: MapleConfig;
    apiKey: string | null;
    dataDir: string;
    now: () => Date;
    log: (message: string) => void;
    fetchJson: <T>(url: string, headers: Record<string, string>) => Promise<T>;
    claude: <T>(prompt: string, validate: (value: unknown) => value is T) => Promise<T>;
}

export interface ClaudeBenefits {
    benefits: string[];
}

/** `{ benefits }`가 문자열 배열(비어 있어도 됨: 이미지뿐인 공지)이고 각 줄이 비어 있지 않을 때만 통과. */
export function isClaudeBenefits(value: unknown): value is ClaudeBenefits {
    return isObject(value) && Array.isArray(value.benefits) && value.benefits.every((line) => typeof line === 'string' && line.trim() !== '');
}

/** 401·403은 키 문제라 원인을 알 수 있게 바꿔 던진다(키 값은 넣지 않음). */
async function nexonJson<T>(deps: MapleSundayDeps, apiKey: string, url: string): Promise<T> {
    try {
        return await deps.fetchJson<T>(url, { 'x-nxopen-api-key': apiKey });
    } catch (error) {
        if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
            throw new Error(`넥슨 API 키가 거부됐습니다(HTTP ${error.status}): 키 만료·권한 확인`);
        }
        throw error;
    }
}

export async function runMapleSunday(deps: MapleSundayDeps): Promise<void> {
    if (deps.apiKey === null) throw new Error('넥슨 API 키 없음');
    const base = deps.config.apiBaseUrl;
    const list = await nexonJson<{ event_notice: NoticeEvent[] }>(deps, deps.apiKey, `${base}/notice-event`);
    const notice = findSunday(list.event_notice, deps.config.keyword, deps.now());

    const stored = readData<MapleSundayData>('maple-sunday', deps.dataDir);
    let data: MapleSundayData;
    if (notice === null) {
        // 넥슨 목록에는 진행 중인 이벤트만 있다 — 끝난 이벤트는 우리 저장본에서 지난주로 넘겨 둔다.
        data = { updatedAt: deps.now().toISOString(), event: null, lastEvent: stored?.event ?? stored?.lastEvent ?? null };
    } else {
        const detail = await nexonJson<NoticeEventDetail>(deps, deps.apiKey, `${base}/notice-event/detail?notice_id=${notice.notice_id}`);
        let benefits = extractBenefits(detail.contents);
        if (benefits.length === 0) {
            // 같은 공지를 이미 저장했으면(본문이 이미지뿐이라 규칙이 비는 경우) 혜택이 몇 줄이든(0줄 포함) Claude를 다시 부르지 않는다.
            const previous = stored?.event;
            benefits =
                previous?.url === notice.url
                    ? previous.benefits
                    : (await deps.claude(JSON.stringify({ title: detail.title, contents: detail.contents }), isClaudeBenefits)).benefits.map((line) =>
                          line.trim()
                      );
        }
        const event: MapleSundayEvent = {
            title: notice.title,
            url: notice.url,
            startsAt: notice.date_event_start,
            endsAt: notice.date_event_end,
            benefits,
            images: extractImages(detail.contents)
        };
        // 다른 이벤트가 새로 나오면 저장돼 있던 이벤트가 지난주가 된다. 같은 이벤트를 다시 받으면 지난주는 그대로.
        const lastEvent = stored?.event != null && stored.event.url !== event.url ? stored.event : (stored?.lastEvent ?? null);
        data = { updatedAt: deps.now().toISOString(), event, lastEvent };
    }
    writeData('maple-sunday', data, deps.dataDir);
    deps.log(`[maple-sunday] ${data.event ? `${data.event.title} 저장: 혜택 ${data.event.benefits.length}줄` : '이번 주 썬데이 공지 없음'}`);
}

/** 운영 기본값으로 한 번 실행한다(작업 등록표용). */
export function mapleSundayJob(): Promise<void> {
    const env = getEnv();
    return runMapleSunday({
        config: loadMapleConfig(),
        apiKey: env.nexon.apiKey,
        dataDir: env.paths.data,
        now: () => new Date(),
        log: (message) => console.log(message),
        fetchJson: <T>(url: string, headers: Record<string, string>) => fetchJson<T>(url, headers),
        claude: (prompt, validate) => runClaudeJson('maple-sunday', prompt, validate)
    });
}
