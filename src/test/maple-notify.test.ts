// 새 썬데이 공지 알림: 작업 흐름(전송 함수 모킹)과 FCM 전송(fetch 모킹, 테스트용 임시 RSA 키).
import { createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapleSundayData, MapleSundayPush, NoticeEvent, NoticeEventDetail, PushSecret, StatusData } from '../interfaces';
import { createJwt, FcmError, sendToTopic, type PushMessage } from '../modules/collector/services/fcm';
import { runMapleSunday, type MapleSundayDeps } from '../modules/collector/jobs/maple-sunday';
import { buildPushMessage, formatPeriod } from '../modules/maple/push';
import { loadMapleConfig } from '../modules/maple/sunday';
import { readData } from '../modules/store';

const fixture = <T>(name: string): T => JSON.parse(readFileSync(resolve(__dirname, 'fixtures/maple', name), 'utf8')) as T;
const config = loadMapleConfig();
const LIST = fixture<{ event_notice: NoticeEvent[] }>('notice-event.json');
// 본문 <li>에 혜택이 있는 픽스처(이미지만 지우면 Claude 없이 규칙으로 끝남)
const DETAIL = fixture<NoticeEventDetail>('detail.json');
const DETAIL_NO_IMAGE: NoticeEventDetail = { ...DETAIL, contents: DETAIL.contents.replace(/<img[^>]*>/g, '') };
const NOW = new Date('2026-11-29T03:00:00.000Z');
const URL_1421 = 'https://maplestory.nexon.com/News/Event/1421';
const FIRST_BENEFIT = '주문의 흔적 강화 비용 50% 할인';

describe('알림 문구', () => {
    const event = {
        title: '썬데이 메이플',
        url: URL_1421,
        startsAt: '2026-11-29T00:00+09:00',
        endsAt: '2026-11-29T23:59+09:00',
        benefits: [FIRST_BENEFIT, '둘째']
    };

    it('기간 + 혜택 첫 줄, data는 kind·url', () => {
        expect(buildPushMessage(event, config.push, 'Asia/Seoul')).toEqual({
            title: config.push.title,
            body: `11.29(일) · ${FIRST_BENEFIT}`,
            data: { kind: 'maple-sunday', url: URL_1421 }
        });
    });
    it('혜택이 비어 있으면 설정의 대체 문구', () => {
        expect(buildPushMessage({ ...event, benefits: [] }, config.push, 'Asia/Seoul').body).toBe(`11.29(일) · ${config.push.fallbackBody}`);
    });
    it('여러 날이면 시작 – 끝, 한국 시간 기준', () => {
        expect(formatPeriod({ ...event, startsAt: '2026-12-12T15:00:00Z', endsAt: '2026-12-14T14:59:00Z' }, 'Asia/Seoul')).toBe('12.13(일) – 12.14(월)');
    });
});

describe('maple-sunday 알림 흐름', () => {
    let dir: string;
    let sent: PushMessage[];
    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'maple-notify-'));
        sent = [];
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    function deps(extra: Partial<MapleSundayDeps> & { list?: NoticeEvent[] } = {}): MapleSundayDeps {
        const { list, ...rest } = extra;
        return {
            config,
            apiKey: 'test-key-not-real',
            dataDir: dir,
            timeZone: 'Asia/Seoul',
            send: (message) => {
                sent.push(message);
                return Promise.resolve();
            },
            now: () => NOW,
            log: () => undefined,
            fetchJson: <T>(url: string): Promise<T> =>
                url === `${config.apiBaseUrl}/notice-event`
                    ? Promise.resolve({ event_notice: list ?? LIST.event_notice } as T)
                    : Promise.resolve(DETAIL_NO_IMAGE as T),
            fetchImage: () => Promise.reject(new Error('이미지 없는 공지라 부르지 않음')),
            claude: () => Promise.reject(new Error('이미지 없는 공지라 부르지 않음')),
            ...rest
        };
    }
    const record = (): MapleSundayPush | null => readData<MapleSundayPush>('maple-sunday-push', dir);
    const status = (): StatusData['jobs'] => readData<StatusData>('status', dir)?.jobs ?? {};

    it('기록이 없는 첫 실행은 이미 올라온 공지를 보내지 않고 처리한 것으로만 표시한다', async () => {
        await runMapleSunday(deps());
        expect(sent).toHaveLength(0);
        expect(record()?.lastUrl).toBe(URL_1421);
        expect(readData<MapleSundayData>('maple-sunday', dir)?.event?.url).toBe(URL_1421);
        expect(status()['maple-sunday-push']).toBeUndefined();
    });

    it('새 공지는 저장한 뒤 한 번만 보내고, 같은 공지로 다시 돌면 보내지 않는다', async () => {
        await runMapleSunday(deps({ list: [] })); // 첫 실행: 공지 없음 → lastUrl null로 표시
        expect(record()?.lastUrl).toBeNull();
        await runMapleSunday(deps());
        expect(sent).toEqual([{ title: config.push.title, body: `11.29(일) · ${FIRST_BENEFIT}`, data: { kind: 'maple-sunday', url: URL_1421 } }]);
        expect(record()?.lastUrl).toBe(URL_1421);
        expect(readData<MapleSundayData>('maple-sunday', dir)?.event?.benefits[0]).toBe(FIRST_BENEFIT);
        expect(status()['maple-sunday-push']?.lastSuccessAt).not.toBeNull();
        await runMapleSunday(deps());
        expect(sent).toHaveLength(1);
    });

    it('전송에 실패하면 수집은 저장되고 기록은 그대로이며 상태에 고정 문구만 남고, 다음 실행이 다시 보낸다', async () => {
        await runMapleSunday(deps({ list: [] }));
        const failing = deps({ send: () => Promise.reject(new FcmError('FCM 전송 실패 (HTTP 500)')) });
        await expect(runMapleSunday(failing)).resolves.toBeUndefined();
        expect(readData<MapleSundayData>('maple-sunday', dir)?.event?.url).toBe(URL_1421);
        expect(record()?.lastUrl).toBeNull();
        expect(status()['maple-sunday-push']?.lastError).toBe('FCM 전송 실패 (HTTP 500)');
        expect(status()['maple-sunday-push']?.lastSuccessAt).toBeNull();
        await runMapleSunday(deps());
        expect(sent).toHaveLength(1);
        expect(record()?.lastUrl).toBe(URL_1421);
        expect(status()['maple-sunday-push']?.lastSuccessAt).not.toBeNull();
    });

    it('끝난 뒤 공지가 사라져도 보내지 않고, 다음 주 새 공지는 다시 보낸다', async () => {
        await runMapleSunday(deps({ list: [] }));
        await runMapleSunday(deps());
        await runMapleSunday(deps({ list: [], now: () => new Date('2026-12-01T03:00:00.000Z') }));
        expect(sent).toHaveLength(1);
        expect(record()?.lastUrl).toBe(URL_1421);
    });

    it('비밀 값이 없어 전송 함수가 없으면 알림만 꺼진다(수집은 그대로, 기록 파일 없음)', async () => {
        await runMapleSunday(deps({ send: null }));
        expect(readData<MapleSundayData>('maple-sunday', dir)?.event?.url).toBe(URL_1421);
        expect(existsSync(join(dir, 'maple-sunday-push.json'))).toBe(false);
        expect(sent).toHaveLength(0);
    });
});

describe('FCM 전송(fetch 모킹)', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' }
    });
    const secret: PushSecret = { projectId: 'test-project-id', clientEmail: 'svc@test.invalid', privateKey };
    const http = { timeoutMs: 1000, userAgent: 'test' };
    const message: PushMessage = { title: '제목', body: '본문', data: { kind: 'maple-sunday', url: URL_1421 } };
    const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
    let fetchMock: ReturnType<typeof vi.fn>;
    beforeEach(() => {
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('JWT는 RS256으로 서명돼 공개 키로 검증된다', () => {
        const [header, claims, signature] = createJwt(secret, NOW).split('.');
        expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
        expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toMatchObject({ iss: secret.clientEmail, iat: NOW.getTime() / 1000 });
        expect(createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(createPublicKey(publicKey), Buffer.from(signature!, 'base64url'))).toBe(true);
    });

    it('토큰을 받아 주제로 한 번 보낸다', async () => {
        fetchMock.mockResolvedValueOnce(json({ access_token: 'ACCESS' })).mockResolvedValueOnce(json({ name: 'x' }));
        await sendToTopic(secret, 'maple-sunday', message, http, NOW);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const [tokenUrl] = fetchMock.mock.calls[0] as [string];
        expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
        const [sendUrl, init] = fetchMock.mock.calls[1] as [string, RequestInit];
        expect(sendUrl).toBe('https://fcm.googleapis.com/v1/projects/test-project-id/messages:send');
        expect((init.headers as Record<string, string>).authorization).toBe('Bearer ACCESS');
        expect(JSON.parse(init.body as string)).toEqual({
            message: { topic: 'maple-sunday', notification: { title: '제목', body: '본문' }, data: message.data }
        });
    });

    it('전송 실패(HTTP 500)는 재시도하지 않고 오류에 projectId·키·응답 본문을 싣지 않는다', async () => {
        fetchMock.mockResolvedValueOnce(json({ access_token: 'ACCESS' })).mockResolvedValueOnce(json({ error: 'SECRET-BODY' }, 500));
        const error = await sendToTopic(secret, 'maple-sunday', message, http, NOW).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(FcmError);
        expect((error as Error).message).toBe('FCM 전송 실패 (HTTP 500)');
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('토큰 교환 실패·응답 형식 오류·네트워크 실패도 고정 문구', async () => {
        fetchMock.mockResolvedValueOnce(json({ error: 'SECRET-BODY' }, 401));
        await expect(sendToTopic(secret, 't', message, http, NOW)).rejects.toThrow('FCM 토큰 교환 실패 (HTTP 401)');
        fetchMock.mockResolvedValueOnce(json({}));
        await expect(sendToTopic(secret, 't', message, http, NOW)).rejects.toThrow('FCM 토큰 응답 형식 오류');
        fetchMock.mockRejectedValueOnce(new Error(`connect ${secret.projectId}`));
        await expect(sendToTopic(secret, 't', message, http, NOW)).rejects.toThrow('FCM 토큰 교환 실패(네트워크·timeout)');
    });

    it('privateKey 형식이 잘못되면 키 조각 없이 서명 실패, 요청도 보내지 않는다', async () => {
        const error = await sendToTopic({ ...secret, privateKey: 'not-a-key' }, 't', message, http, NOW).catch((e: unknown) => e);
        expect((error as Error).message).toBe('FCM 서명 실패(privateKey 형식 확인)');
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
