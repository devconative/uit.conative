// 픽스처는 넥슨 Open API 문서의 필드 모양에 맞춘 것이다(키가 아직 없어 실제 응답이 아님, 키 발급 뒤 교체).
// 본문 혜택 문구는 공개 사이트 공지를 보고 만들었다: https://maplestory.nexon.com/News/Event/Closed/1421 (썬데이 메이플, 2026-11-29).
// 같은 사이트의 2025-09-14 공지(Event/Closed/1190)는 본문이 이미지뿐이었다(detail-image-only.json이 그 모양).
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MapleSundayData, NoticeEvent, NoticeEventDetail } from '../interfaces';
import { HttpError } from '../modules/collector/services/http';
import { runMapleSunday, type MapleSundayDeps } from '../modules/collector/jobs/maple-sunday';
import { extractBenefits, extractImages, findSunday, loadMapleConfig } from '../modules/maple/sunday';

const fixture = <T>(name: string): T => JSON.parse(readFileSync(resolve(__dirname, 'fixtures/maple', name), 'utf8')) as T;
const config = loadMapleConfig();
const LIST = fixture<{ event_notice: NoticeEvent[] }>('notice-event.json');
const DETAIL = fixture<NoticeEventDetail>('detail.json');
// 일요일(2026-11-29) 낮 12시 KST: 픽스처 공지(1421)의 이벤트가 진행 중인 때
const NOW = new Date('2026-11-29T03:00:00.000Z');
const KEY = 'test-key-not-real';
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
    let fetched: { url: string; headers: Record<string, string> }[];

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'maple-sunday-'));
        claudeCalls = [];
        fetched = [];
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    function deps(
        extra: Partial<Omit<MapleSundayDeps, 'claude'>> & { list?: NoticeEvent[]; detail?: NoticeEventDetail; claude?: unknown } = {}
    ): MapleSundayDeps {
        const { list, detail, claude, ...rest } = extra;
        return {
            config,
            apiKey: KEY,
            dataDir: dir,
            now: () => NOW,
            log: () => undefined,
            fetchJson: <T>(url: string, headers: Record<string, string>): Promise<T> => {
                fetched.push({ url, headers });
                if (url === `${config.apiBaseUrl}/notice-event`) return Promise.resolve({ event_notice: list ?? LIST.event_notice } as T);
                if (url === `${config.apiBaseUrl}/notice-event/detail?notice_id=1421`) return Promise.resolve((detail ?? DETAIL) as T);
                return Promise.reject(new Error(`예상 밖 URL ${url}`));
            },
            claude: <T>(prompt: string, validate: (value: unknown) => value is T): Promise<T> => {
                claudeCalls.push(prompt);
                if (!validate(claude)) return Promise.reject(new Error('Claude 응답이 검증을 통과하지 못했습니다'));
                return Promise.resolve(claude);
            },
            ...rest
        };
    }

    const file = (): string => join(dir, 'maple-sunday.json');
    const stored = (): MapleSundayData => JSON.parse(readFileSync(file(), 'utf8')) as MapleSundayData;
    const PREVIOUS = '{"previous":true}';

    it('썬데이 공지가 있으면 규칙으로 혜택을 뽑아 저장한다(Claude 호출 없음)', async () => {
        await runMapleSunday(deps());

        expect(stored()).toEqual({
            updatedAt: NOW.toISOString(),
            event: {
                title: '썬데이 메이플',
                url: 'https://maplestory.nexon.com/News/Event/1421',
                startsAt: '2026-11-29T00:00+09:00',
                endsAt: '2026-11-29T23:59+09:00',
                benefits: BENEFITS,
                images: ['https://example.invalid/261129_banner.png']
            },
            lastEvent: null
        });
        expect(claudeCalls).toHaveLength(0);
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

    it('규칙 추출이 비면 Claude로 뽑아 저장한다', async () => {
        await runMapleSunday(deps({ detail: fixture('detail-image-only.json'), claude: { benefits: BENEFITS } }));
        expect(stored().event?.benefits).toEqual(BENEFITS);
        expect(claudeCalls).toHaveLength(1);
        expect(claudeCalls[0]).toContain('썬데이 메이플');
    });

    it('Claude 경로로 혜택을 뽑아도 images는 이번 detail에서 뽑아 저장한다', async () => {
        await runMapleSunday(deps({ detail: fixture('detail-image-only.json'), claude: { benefits: BENEFITS } }));
        expect(stored().event?.images).toEqual(['https://example.invalid/250914_banner.jpg']);
    });

    it('이미지뿐인 공지는 Claude가 []로 답해도 이벤트를 혜택 []로 저장하고, 같은 공지는 Claude를 다시 부르지 않는다', async () => {
        const image = fixture<NoticeEventDetail>('detail-image-only.json');
        await runMapleSunday(deps({ detail: image, claude: { benefits: [] } }));
        expect(stored().event).toMatchObject({ url: 'https://maplestory.nexon.com/News/Event/1421', benefits: [] });
        expect(claudeCalls).toHaveLength(1);
        await runMapleSunday(deps({ detail: image, claude: { benefits: ['다른 것'] } }));
        expect(stored().event?.benefits).toEqual([]);
        expect(claudeCalls).toHaveLength(1);
    });

    it.each([{ benefits: [''] }, { benefits: 'x' }, {}])('Claude 응답이 잘못되면 던지고 쓰지 않는다 (%j)', async (claude) => {
        writeFileSync(file(), PREVIOUS);
        await expect(runMapleSunday(deps({ detail: fixture('detail-image-only.json'), claude }))).rejects.toThrow();
        expect(readFileSync(file(), 'utf8')).toBe(PREVIOUS);
    });

    it('같은 공지가 이미 저장돼 있고 규칙이 비면 저장된 혜택을 재사용하고 images는 이번 detail에서 새로 뽑는다(Claude 호출 없음)', async () => {
        await runMapleSunday(deps());
        await runMapleSunday(deps({ detail: fixture('detail-image-only.json'), claude: { benefits: ['다른 것'] } }));
        expect(stored().event?.benefits).toEqual(BENEFITS);
        expect(stored().event?.images).toEqual(['https://example.invalid/250914_banner.jpg']);
        expect(claudeCalls).toHaveLength(0);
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
