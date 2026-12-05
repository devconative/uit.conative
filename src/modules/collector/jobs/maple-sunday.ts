import type { MapleConfig, MapleSundayAttempts, MapleSundayData, MapleSundayEvent, NoticeEvent, NoticeEventDetail } from '../../../interfaces';
import { getEnv, isObject } from '../../env';
import { extractBenefits, extractImages, findSunday, loadMapleConfig } from '../../maple/sunday';
import { readData, writeData } from '../../store';
import { runClaudeJson, type ClaudeImage } from '../services/claude';
import { fetchImage, fetchJson, HttpError } from '../services/http';

export interface MapleSundayDeps {
    config: MapleConfig;
    apiKey: string | null;
    dataDir: string;
    now: () => Date;
    log: (message: string) => void;
    fetchJson: <T>(url: string, headers: Record<string, string>) => Promise<T>;
    fetchImage: (url: string) => Promise<ClaudeImage>;
    claude: <T>(prompt: string, validate: (value: unknown) => value is T, images?: ClaudeImage[]) => Promise<T>;
}

export interface ClaudeBenefits {
    benefits: string[];
}

/** `{ benefits }`가 문자열 배열(비어 있어도 됨: 이미지뿐인 공지)이고 각 줄이 비어 있지 않을 때만 통과. */
export function isClaudeBenefits(value: unknown): value is ClaudeBenefits {
    return isObject(value) && Array.isArray(value.benefits) && value.benefits.every((line) => typeof line === 'string' && line.trim() !== '');
}

/** 응답 검증: `isClaudeBenefits` + 줄 수·줄 길이 상한. 이미지 모드는 1줄 이상(이미지가 있는데 혜택이 없다는 답은 실패로 본다). */
function benefitsValidator(config: MapleConfig, imageMode: boolean): (value: unknown) => value is ClaudeBenefits {
    return (value): value is ClaudeBenefits =>
        isClaudeBenefits(value) &&
        value.benefits.length <= config.maxBenefitLines &&
        value.benefits.every((line) => line.trim().length <= config.maxBenefitChars) &&
        (!imageMode || value.benefits.length > 0);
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
        const liBenefits = extractBenefits(detail.contents);
        const allImages = extractImages(detail.contents);
        const images = allImages.slice(0, deps.config.maxImagesPerNotice);
        if (images.length < allImages.length) deps.log(`[maple-sunday] 이미지 ${allImages.length}장 중 앞 ${images.length}장만 Claude에 넘김`);
        const previous = stored?.event?.url === notice.url ? stored.event : null;
        const buildEvent = (benefits: string[]): MapleSundayEvent => ({
            title: notice.title,
            url: notice.url,
            startsAt: notice.date_event_start,
            endsAt: notice.date_event_end,
            benefits,
            images: allImages
        });
        // 다른 이벤트가 새로 나오면 저장돼 있던 이벤트가 지난주가 된다. 같은 이벤트를 다시 받으면 지난주는 그대로.
        const lastEvent = stored?.event != null && stored.event.url !== notice.url ? stored.event : (stored?.lastEvent ?? null);
        const save = (event: MapleSundayEvent): void =>
            writeData<MapleSundayData>('maple-sunday', { updatedAt: deps.now().toISOString(), event, lastEvent }, deps.dataDir);

        let benefits = liBenefits;
        // 이미지가 있거나 <li>가 없으면 Claude가 읽는다(이미지 모드·텍스트 모드).
        if (images.length > 0 || liBenefits.length === 0) {
            const key = JSON.stringify({ url: notice.url, images });
            const record = readData<MapleSundayAttempts>('maple-sunday-attempts', deps.dataDir);
            const sameKey = record?.key === key;
            if (sameKey && record.done && previous !== null) {
                benefits = previous.benefits;
            } else {
                // 같은 공지를 이미 처리했는데 저장본이 사라졌으면(done인데 저장본 없음) 처음부터 다시 시작한다.
                const attempts = sameKey && !record.done ? record.attempts : 0;
                // 먼저 저장: Claude가 실패해도 이번 주 공지·이미지는 카드에 보이게 한다.
                save(buildEvent(previous?.benefits ?? liBenefits));
                if (attempts >= deps.config.maxClaudeAttemptsPerNotice) {
                    throw new Error(`Claude 시도 상한(${deps.config.maxClaudeAttemptsPerNotice}회) — 수동 재처리 필요`);
                }
                const downloaded = await Promise.all(images.map((url) => deps.fetchImage(url)));
                writeData<MapleSundayAttempts>('maple-sunday-attempts', { key, attempts: attempts + 1, done: false }, deps.dataDir);
                const output = await deps.claude(
                    JSON.stringify({ title: detail.title, contents: detail.contents }),
                    benefitsValidator(deps.config, images.length > 0),
                    downloaded.length > 0 ? downloaded : undefined
                );
                benefits = output.benefits.map((line) => line.trim());
                // 혜택을 먼저 저장한 뒤 done을 기록한다(그 사이에 멈추면 done 없이 다시 읽게 — 옛 혜택을 done으로 재사용하지 않도록).
                save(buildEvent(benefits));
                writeData<MapleSundayAttempts>('maple-sunday-attempts', { key, attempts: attempts + 1, done: true }, deps.dataDir);
            }
        }
        data = { updatedAt: deps.now().toISOString(), event: buildEvent(benefits), lastEvent };
    }
    writeData('maple-sunday', data, deps.dataDir);
    deps.log(`[maple-sunday] ${data.event ? `${data.event.title} 저장: 혜택 ${data.event.benefits.length}줄` : '이번 주 썬데이 공지 없음'}`);
}

/** 운영 기본값으로 한 번 실행한다(작업 등록표용). */
export function mapleSundayJob(): Promise<void> {
    const env = getEnv();
    const config = loadMapleConfig();
    return runMapleSunday({
        config,
        apiKey: env.nexon.apiKey,
        dataDir: env.paths.data,
        now: () => new Date(),
        log: (message) => console.log(message),
        fetchJson: <T>(url: string, headers: Record<string, string>) => fetchJson<T>(url, headers),
        fetchImage: (url) => fetchImage(url, { hosts: config.imageHosts, maxBytes: config.maxImageBytes }),
        claude: (prompt, validate, images) => runClaudeJson('maple-sunday', prompt, validate, { images })
    });
}
