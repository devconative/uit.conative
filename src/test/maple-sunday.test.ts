// 픽스처는 넥슨 Open API 문서의 필드 모양에 맞춘 것이다(키가 아직 없어 실제 응답이 아님, 키 발급 뒤 교체).
// 본문 혜택 문구는 공개 사이트 공지를 보고 만들었다: https://maplestory.nexon.com/News/Event/Closed/1421 (썬데이 메이플, 2026-11-29).
// 같은 사이트의 2025-09-14 공지(Event/Closed/1190)는 본문이 이미지뿐이었다(detail-image-only.json이 그 모양).
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MapleSundayAttempts, MapleSundayData, NoticeEvent, NoticeEventDetail } from '../interfaces';
import { HttpError } from '../modules/collector/services/http';
import type { ClaudeImage } from '../modules/collector/services/claude';
import { runMapleSunday, type MapleSundayDeps } from '../modules/collector/jobs/maple-sunday';
import { extractBenefits, extractImages, findSunday, loadMapleConfig } from '../modules/maple/sunday';

const fixture = <T>(name: string): T => JSON.parse(readFileSync(resolve(__dirname, 'fixtures/maple', name), 'utf8')) as T;
const config = loadMapleConfig();
const LIST = fixture<{ event_notice: NoticeEvent[] }>('notice-event.json');
const DETAIL = fixture<NoticeEventDetail>('detail.json');
// 일요일(2026-11-29) 낮 12시 KST: 픽스처 공지(1421)의 이벤트가 진행 중인 때
const NOW = new Date('2026-11-29T03:00:00.000Z');
const KEY = 'test-key-not-real';
const IMAGE_URL = 'https://example.invalid/261129_banner.png';
const withoutImages = (detail: NoticeEventDetail): NoticeEventDetail => ({ ...detail, contents: detail.contents.replace(/<img[^>]*>/g, '') });
const BENEFITS = ['주문의 흔적 강화 비용 50% 할인', '사냥을 통해 획득할 수 있는 솔 에르다 2배 증가'];

describe('extractImages', () => {
    it('img src를 문서 순서대로, 공백을 지우고 중복 없이 뽑는다', () => {
        const html =
            '<p><img src=" https://a.test/1.png "><img src="https://b.test/2.png"></p><img src="https://a.test/1.png"><img src="https://c.test/3.png">';
        expect(extractImages(html)).toEqual(['https://a.test/1.png', 'https://b.test/2.png', 'https://c.test/3.png']);
    });
    it('빈 src·src 없음·https 절대 URL이 아닌 것(상대·프로토콜 상대·http)은 뺀다', () => {
        const html =
            '<img src=""><img src="  "><img><img src="/a.png"><img src="//cdn.test/a.png"><img src="http://a.test/a.png"><img src="https://ok.test/a.png">';
        expect(extractImages(html)).toEqual(['https://ok.test/a.png']);
    });
    it('img가 없으면 []', () => {
        expect(extractImages('<ul><li>혜택</li></ul>')).toEqual([]);
    });
});

describe('extractBenefits·findSunday', () => {
    it('본문 HTML의 li 글을 공백 정리해 순서대로 뽑는다', () => {
        expect(extractBenefits(DETAIL.contents)).toEqual(BENEFITS);
    });
    it('li가 없으면(이미지뿐) 빈 배열', () => {
        expect(extractBenefits(fixture<NoticeEventDetail>('detail-image-only.json').contents)).toEqual([]);
    });
    it('제목에 키워드가 든 공지 중 date가 가장 최근인 것을 고른다', () => {
        expect(findSunday(LIST.event_notice, config.keyword, NOW)?.notice_id).toBe(1421);
    });
    it('키워드 공지가 없으면 null', () => {
        expect(
            findSunday(
                LIST.event_notice.filter((n) => n.notice_id === 1415),
                config.keyword,
                NOW
            )
        ).toBeNull();
    });
    it('이벤트가 이미 끝난 공지는 고르지 않는다(다음 주 공지 전: 화요일이면 null)', () => {
        expect(findSunday(LIST.event_notice, config.keyword, new Date('2026-12-01T03:00:00.000Z'))).toBeNull();
    });
    it('목요일(금요일 공휴일) 저녁에 공개된 이번 주말 공지를 고른다', () => {
        const thursday = LIST.event_notice.map((n) => (n.notice_id === 1421 ? { ...n, date: '2026-11-26T19:00+09:00' } : n));
        expect(findSunday(thursday, config.keyword, new Date('2026-11-26T10:00:00.000Z'))?.notice_id).toBe(1421);
    });
    it('종료 전인 공지가 둘이면 date가 최근인 것을 고른다', () => {
        const older: NoticeEvent = { ...LIST.event_notice[1]!, notice_id: 1, date: '2026-11-20T10:00+09:00' };
        expect(findSunday([older, ...LIST.event_notice], config.keyword, NOW)?.notice_id).toBe(1421);
    });
});

describe('maple-sunday 작업', () => {
    let dir: string;
    let claudeCalls: string[];
    let claudeImages: (ClaudeImage[] | undefined)[];
    let downloads: string[];
    let fetched: { url: string; headers: Record<string, string> }[];

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'maple-sunday-'));
        claudeCalls = [];
        claudeImages = [];
        downloads = [];
        fetched = [];
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    function deps(
        extra: Partial<Omit<MapleSundayDeps, 'claude'>> & { list?: NoticeEvent[]; detail?: NoticeEventDetail; claude?: unknown; claudeFails?: boolean } = {}
    ): MapleSundayDeps {
        const { list, detail, claude = { benefits: BENEFITS }, claudeFails = false, ...rest } = extra;
        return {
            config,
            apiKey: KEY,
            dataDir: dir,
            timeZone: 'Asia/Seoul',
            send: null,
            now: () => NOW,
            log: () => undefined,
            fetchJson: <T>(url: string, headers: Record<string, string>): Promise<T> => {
                fetched.push({ url, headers });
                if (url === `${config.apiBaseUrl}/notice-event`) return Promise.resolve({ event_notice: list ?? LIST.event_notice } as T);
                if (url === `${config.apiBaseUrl}/notice-event/detail?notice_id=1421`) return Promise.resolve((detail ?? DETAIL) as T);
                return Promise.reject(new Error(`예상 밖 URL ${url}`));
            },
            fetchImage: (url: string): Promise<ClaudeImage> => {
                downloads.push(url);
                return Promise.resolve({ mediaType: 'image/png', data: Buffer.from(url) });
            },
            claude: <T>(prompt: string, validate: (value: unknown) => value is T, images?: ClaudeImage[]): Promise<T> => {
                claudeCalls.push(prompt);
                claudeImages.push(images);
                if (claudeFails) return Promise.reject(new Error('claude CLI 실패'));
                if (!validate(claude)) return Promise.reject(new Error('Claude 응답이 검증을 통과하지 못했습니다'));
                return Promise.resolve(claude);
            },
            ...rest
        };
    }

    const file = (): string => join(dir, 'maple-sunday.json');
    const stored = (): MapleSundayData => JSON.parse(readFileSync(file(), 'utf8')) as MapleSundayData;
    const PREVIOUS = '{"previous":true}';
    const attemptsFile = (): string => join(dir, 'maple-sunday-attempts.json');
    const attempts = (): MapleSundayAttempts => JSON.parse(readFileSync(attemptsFile(), 'utf8')) as MapleSundayAttempts;
    const seedAttempts = (record: MapleSundayAttempts): void => writeFileSync(attemptsFile(), JSON.stringify(record));
    const keyOf = (images: string[] = [IMAGE_URL]): string => JSON.stringify({ url: 'https://maplestory.nexon.com/News/Event/1421', images });
    const seedStored = (benefits: string[]): void =>
        writeFileSync(
            file(),
            JSON.stringify({
                updatedAt: 'x',
                event: {
                    title: '썬데이 메이플',
                    url: 'https://maplestory.nexon.com/News/Event/1421',
                    startsAt: '2026-11-29T00:00+09:00',
                    endsAt: '2026-11-29T23:59+09:00',
                    benefits,
                    images: [IMAGE_URL]
                },
                lastEvent: null
            })
        );

    it('이미지 없는 공지에 <li>가 있으면 규칙으로 혜택을 뽑아 저장한다(Claude·기록 없음)', async () => {
        await runMapleSunday(deps({ detail: withoutImages(DETAIL) }));

        expect(stored()).toEqual({
            updatedAt: NOW.toISOString(),
            event: {
                title: '썬데이 메이플',
                url: 'https://maplestory.nexon.com/News/Event/1421',
                startsAt: '2026-11-29T00:00+09:00',
                endsAt: '2026-11-29T23:59+09:00',
                benefits: BENEFITS,
                images: []
            },
            lastEvent: null
        });
        expect(claudeCalls).toHaveLength(0);
        expect(existsSync(attemptsFile())).toBe(false);
        expect(fetched.every((call) => call.headers['x-nxopen-api-key'] === KEY)).toBe(true);
        expect(fetched.map((call) => call.url).join(' ')).not.toContain(KEY);
    });

    it('썬데이 공지가 없으면 event: null로 저장한다(실패 아님)', async () => {
        await runMapleSunday(deps({ list: LIST.event_notice.filter((n) => n.notice_id === 1415) }));
        expect(stored()).toEqual({ updatedAt: NOW.toISOString(), event: null, lastEvent: null });
    });

    it('지난주 공지만 있으면(이번 주 공지 전) event: null로 저장한다', async () => {
        await runMapleSunday(deps({ now: () => new Date('2026-12-01T03:00:00.000Z') }));
        expect(stored()).toEqual({ updatedAt: '2026-12-01T03:00:00.000Z', event: null, lastEvent: null });
    });

    it('키가 없으면 던지고 요청도 쓰기도 하지 않는다', async () => {
        writeFileSync(file(), PREVIOUS);
        await expect(runMapleSunday(deps({ apiKey: null }))).rejects.toThrow('넥슨 API 키 없음');
        expect(fetched).toHaveLength(0);
        expect(readFileSync(file(), 'utf8')).toBe(PREVIOUS);
    });

    it.each([401, 403])('HTTP %i면 키 문제로 던지고 이전 파일을 지키며 키 값을 메시지에 넣지 않는다', async (status) => {
        writeFileSync(file(), PREVIOUS);
        const error = await runMapleSunday(deps({ fetchJson: () => Promise.reject(new HttpError(status, 'https://open.api.nexon.com/x')) })).catch(
            (e: unknown) => e
        );
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain('키');
        expect((error as Error).message).not.toContain(KEY);
        expect(readFileSync(file(), 'utf8')).toBe(PREVIOUS);
    });

    it('그 밖의 HTTP 오류도 던지고 쓰지 않는다', async () => {
        await expect(runMapleSunday(deps({ fetchJson: () => Promise.reject(new HttpError(500, 'u')) }))).rejects.toThrow('HTTP 500');
        expect(existsSync(file())).toBe(false);
    });

    it('이미지 없고 <li>도 없으면 텍스트 모드로 Claude를 부른다(이미지 인자 없음)', async () => {
        await runMapleSunday(deps({ detail: withoutImages(fixture('detail-image-only.json')), claude: { benefits: BENEFITS } }));
        expect(stored().event?.benefits).toEqual(BENEFITS);
        expect(claudeCalls).toHaveLength(1);
        expect(claudeCalls[0]).toContain('썬데이 메이플');
        expect(claudeImages[0]).toBeUndefined();
        expect(downloads).toHaveLength(0);
        expect(attempts()).toEqual({ key: keyOf([]), attempts: 1, done: true });
    });

    it('텍스트 모드에서 Claude가 []로 답하면 정상(done)이고 같은 공지는 다시 부르지 않는다', async () => {
        const text = withoutImages(fixture('detail-image-only.json'));
        await runMapleSunday(deps({ detail: text, claude: { benefits: [] } }));
        expect(stored().event).toMatchObject({ url: 'https://maplestory.nexon.com/News/Event/1421', benefits: [] });
        await runMapleSunday(deps({ detail: text, claude: { benefits: ['다른 것'] } }));
        expect(stored().event?.benefits).toEqual([]);
        expect(claudeCalls).toHaveLength(1);
    });

    it('이미지가 있으면 <li>가 있어도 이미지를 내려받아 Claude(이미지 모드)가 읽는다', async () => {
        await runMapleSunday(deps({ claude: { benefits: ['이미지 혜택'] } }));
        expect(downloads).toEqual([IMAGE_URL]);
        expect(claudeImages[0]).toEqual([{ mediaType: 'image/png', data: Buffer.from(IMAGE_URL) }]);
        expect(stored().event?.benefits).toEqual(['이미지 혜택']);
        expect(stored().event?.images).toEqual([IMAGE_URL]);
    });

    it('Claude 응답의 혜택 줄은 trim해 저장한다', async () => {
        await runMapleSunday(deps({ claude: { benefits: ['  공백 혜택  '] } }));
        expect(stored().event?.benefits).toEqual(['공백 혜택']);
    });

    it.each([{ benefits: [''] }, { benefits: 'x' }, {}])('Claude 응답이 잘못되면 던지고 시도는 소모한다 (%j)', async (claude) => {
        await expect(runMapleSunday(deps({ claude }))).rejects.toThrow('검증');
        expect(attempts()).toEqual({ key: keyOf(), attempts: 1, done: false });
    });

    describe('Claude 시도 상태 규칙', () => {
        it('기록 없음 → 호출, 시도 1·done 기록', async () => {
            await runMapleSunday(deps());
            expect(claudeCalls).toHaveLength(1);
            expect(attempts()).toEqual({ key: keyOf(), attempts: 1, done: true });
        });

        it('기록 key가 다르면(새 공지·이미지 교체) 시도 0에서 다시 시작해 호출', async () => {
            seedAttempts({ key: keyOf(['https://example.invalid/old.png']), attempts: 3, done: false });
            await runMapleSunday(deps());
            expect(claudeCalls).toHaveLength(1);
            expect(attempts()).toEqual({ key: keyOf(), attempts: 1, done: true });
        });

        it('같은 key, done=false, 상한 미만 → 호출하고 시도 +1', async () => {
            seedAttempts({ key: keyOf(), attempts: 2, done: false });
            await runMapleSunday(deps());
            expect(claudeCalls).toHaveLength(1);
            expect(attempts()).toEqual({ key: keyOf(), attempts: 3, done: true });
        });

        it('시도 +1은 호출 직전에 기록한다(호출이 실패해도 남음)', async () => {
            seedAttempts({ key: keyOf(), attempts: 1, done: false });
            await expect(runMapleSunday(deps({ claudeFails: true }))).rejects.toThrow('claude CLI');
            expect(attempts()).toEqual({ key: keyOf(), attempts: 2, done: false });
        });

        it('같은 key, done=false, 상한 이상 → 호출·다운로드 없이 던지고, 저장본이 같은 url이면 그 혜택을 유지해 저장', async () => {
            seedAttempts({ key: keyOf(), attempts: config.maxClaudeAttemptsPerNotice, done: false });
            seedStored(['수동 교정 혜택']);
            await expect(runMapleSunday(deps())).rejects.toThrow(`Claude 시도 상한(${config.maxClaudeAttemptsPerNotice}회) — 수동 재처리 필요`);
            expect(claudeCalls).toHaveLength(0);
            expect(downloads).toHaveLength(0);
            expect(stored().event?.benefits).toEqual(['수동 교정 혜택']);
            expect(attempts().attempts).toBe(config.maxClaudeAttemptsPerNotice);
        });

        it('같은 key, done=false, 상한 이상, 저장본이 없으면 <li> 결과로 이벤트를 저장하고 던진다', async () => {
            seedAttempts({ key: keyOf(), attempts: config.maxClaudeAttemptsPerNotice, done: false });
            await expect(runMapleSunday(deps())).rejects.toThrow('시도 상한');
            expect(claudeCalls).toHaveLength(0);
            expect(stored().event?.benefits).toEqual(BENEFITS);
            expect(stored().event?.images).toEqual([IMAGE_URL]);
        });

        it('같은 key, done=true, 저장본 url이 같으면 저장된 혜택을 재사용(호출·다운로드 없음)', async () => {
            seedAttempts({ key: keyOf(), attempts: 1, done: true });
            seedStored(['저장된 혜택']);
            await runMapleSunday(deps({ claude: { benefits: ['다른 것'] } }));
            expect(claudeCalls).toHaveLength(0);
            expect(downloads).toHaveLength(0);
            expect(stored().event?.benefits).toEqual(['저장된 혜택']);
        });

        it('같은 key, done=true인데 저장본이 없으면(데이터 삭제) 시도 0에서 다시 시작해 호출', async () => {
            seedAttempts({ key: keyOf(), attempts: 3, done: true });
            await runMapleSunday(deps());
            expect(claudeCalls).toHaveLength(1);
            expect(attempts()).toEqual({ key: keyOf(), attempts: 1, done: true });
        });

        it('같은 key, done=true인데 저장본 url이 다르면 다시 시작해 호출', async () => {
            seedAttempts({ key: keyOf(), attempts: 1, done: true });
            writeFileSync(
                file(),
                JSON.stringify({ updatedAt: 'x', event: { title: 't', url: 'https://other.test/1', startsAt: 'a', endsAt: 'b', benefits: ['x'] } })
            );
            await runMapleSunday(deps());
            expect(claudeCalls).toHaveLength(1);
            expect(stored().event?.benefits).toEqual(BENEFITS);
        });

        it('같은 공지를 두 번 받으면 두 번째는 Claude를 부르지 않는다', async () => {
            await runMapleSunday(deps());
            await runMapleSunday(deps({ claude: { benefits: ['다른 것'] } }));
            expect(claudeCalls).toHaveLength(1);
            expect(stored().event?.benefits).toEqual(BENEFITS);
        });
    });

    describe('먼저 저장·실패 처리', () => {
        it('Claude가 실패해도 이벤트(제목·이미지·<li> 혜택)는 저장되고 작업은 던진다', async () => {
            await expect(runMapleSunday(deps({ detail: fixture('detail-image-only.json'), claudeFails: true }))).rejects.toThrow('claude CLI');
            expect(stored().event).toMatchObject({ title: '썬데이 메이플', benefits: [], images: ['https://example.invalid/250914_banner.jpg'] });
            expect(attempts().done).toBe(false);
        });

        it('먼저 저장해도 lastEvent는 지금 규칙대로 회전한다', async () => {
            const old = { title: '지난', url: 'https://maplestory.nexon.com/News/Event/1415', startsAt: 'a', endsAt: 'b', benefits: ['지난 혜택'] };
            writeFileSync(file(), JSON.stringify({ updatedAt: 'x', event: old, lastEvent: null }));
            await expect(runMapleSunday(deps({ claudeFails: true }))).rejects.toThrow();
            expect(stored().lastEvent).toEqual(old);
            expect(stored().event?.url).toBe('https://maplestory.nexon.com/News/Event/1421');
        });

        it('같은 공지의 재시도가 실패해도 저장돼 있던 혜택을 유지한다', async () => {
            seedStored(['저장된 혜택']);
            await expect(runMapleSunday(deps({ claudeFails: true }))).rejects.toThrow();
            expect(stored().event?.benefits).toEqual(['저장된 혜택']);
        });

        it('이미지 모드에서 Claude가 []로 답하면 실패하고 시도를 소모하며 done이 아니다', async () => {
            await expect(runMapleSunday(deps({ claude: { benefits: [] } }))).rejects.toThrow('검증');
            expect(attempts()).toEqual({ key: keyOf(), attempts: 1, done: false });
        });

        it('이미지 다운로드가 실패하면 시도를 소모하지 않는다(이벤트는 먼저 저장)', async () => {
            const error = await runMapleSunday(deps({ fetchImage: () => Promise.reject(new Error('이미지 형식이 아닙니다: lwi.nexon.com')) })).catch(
                (e: unknown) => e
            );
            expect((error as Error).message).toContain('이미지 형식');
            expect(claudeCalls).toHaveLength(0);
            expect(existsSync(attemptsFile())).toBe(false);
            expect(stored().event?.images).toEqual([IMAGE_URL]);
        });

        it('혜택 줄이 상한보다 많으면 실패한다', async () => {
            const many = Array.from({ length: config.maxBenefitLines + 1 }, (_, i) => `혜택 ${i}`);
            await expect(runMapleSunday(deps({ claude: { benefits: many } }))).rejects.toThrow('검증');
            expect(attempts().done).toBe(false);
        });

        it('혜택 한 줄이 글자 수 상한보다 길면 실패하고, 상한 길이는 통과한다', async () => {
            await expect(runMapleSunday(deps({ claude: { benefits: ['가'.repeat(config.maxBenefitChars + 1)] } }))).rejects.toThrow('검증');
            await runMapleSunday(deps({ claude: { benefits: ['가'.repeat(config.maxBenefitChars)] } }));
            expect(stored().event?.benefits[0]).toHaveLength(config.maxBenefitChars);
        });

        it('이미지가 상한보다 많으면 앞에서부터 상한만큼만 내려받아 넘기고 저장 images는 전부다', async () => {
            const extra = ['https://example.invalid/2.png', 'https://example.invalid/3.png'];
            const detail = { ...DETAIL, contents: `${DETAIL.contents}${extra.map((src) => `<img src="${src}">`).join('')}` };
            await runMapleSunday(deps({ detail, config: { ...config, maxImagesPerNotice: 2 } }));
            expect(downloads).toEqual([IMAGE_URL, extra[0]]);
            expect(claudeImages[0]).toHaveLength(2);
            expect(stored().event?.images).toEqual([IMAGE_URL, ...extra]);
            expect(attempts().key).toBe(keyOf([IMAGE_URL, extra[0]!]));
        });
    });

    it('실제 config/maple.json이 loadMapleConfig()를 통과한다', () => {
        expect(loadMapleConfig()).toMatchObject({ imageHosts: ['lwi.nexon.com'], maxClaudeAttemptsPerNotice: 3 });
    });

    describe('지난주(lastEvent) 보존', () => {
        const OLD_EVENT = {
            title: '지난 썬데이 메이플',
            url: 'https://maplestory.nexon.com/News/Event/1415',
            startsAt: '2026-11-22T00:00+09:00',
            endsAt: '2026-11-22T23:59+09:00',
            benefits: ['지난 혜택']
        };
        const NO_SUNDAY = (): NoticeEvent[] => LIST.event_notice.filter((n) => n.notice_id === 1415);
        const seed = (data: object): void => writeFileSync(file(), JSON.stringify(data));

        it('이번 주 공지가 없으면 저장돼 있던 event를 lastEvent로 넘긴다', async () => {
            seed({ updatedAt: 'x', event: OLD_EVENT });
            await runMapleSunday(deps({ list: NO_SUNDAY() }));
            expect(stored()).toEqual({ updatedAt: NOW.toISOString(), event: null, lastEvent: OLD_EVENT });
        });

        it('이번 주 공지가 없고 event도 이미 null이면 저장돼 있던 lastEvent를 유지한다', async () => {
            seed({ updatedAt: 'x', event: null, lastEvent: OLD_EVENT });
            await runMapleSunday(deps({ list: NO_SUNDAY() }));
            expect(stored().lastEvent).toEqual(OLD_EVENT);
        });

        it('다른 이벤트가 새로 나오면 이전 event가 lastEvent가 된다', async () => {
            seed({ updatedAt: 'x', event: OLD_EVENT, lastEvent: { ...OLD_EVENT, title: '더 오래된' } });
            await runMapleSunday(deps());
            expect(stored().event?.url).toBe('https://maplestory.nexon.com/News/Event/1421');
            expect(stored().lastEvent).toEqual(OLD_EVENT);
        });

        it('같은 이벤트를 다시 받으면 lastEvent는 그대로', async () => {
            await runMapleSunday(deps());
            seed({ ...stored(), lastEvent: OLD_EVENT });
            await runMapleSunday(deps());
            expect(stored().lastEvent).toEqual(OLD_EVENT);
        });

        it('lastEvent 필드가 없는 옛 파일도 읽는다', async () => {
            seed({ updatedAt: 'x', event: null });
            await runMapleSunday(deps());
            expect(stored().event?.url).toBe('https://maplestory.nexon.com/News/Event/1421');
            expect(stored().lastEvent).toBeNull();
        });

        it('실패하면 파일을 바꾸지 않는다', async () => {
            const before = JSON.stringify({ updatedAt: 'x', event: OLD_EVENT, lastEvent: null });
            writeFileSync(file(), before);
            await expect(runMapleSunday(deps({ fetchJson: () => Promise.reject(new HttpError(500, 'u')) }))).rejects.toThrow();
            expect(readFileSync(file(), 'utf8')).toBe(before);
        });
    });
});
