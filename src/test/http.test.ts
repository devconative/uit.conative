import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, fetchImage, fetchJson, fetchText } from '../modules/collector/services/http';

const http = { timeoutMs: 1234, userAgent: 'UA-test' };

afterEach(() => vi.unstubAllGlobals());

describe('http', () => {
    it('User-Agent·헤더·timeout을 실어 텍스트를 받는다', async () => {
        const fetchMock = vi.fn(async () => new Response('hello'));
        vi.stubGlobal('fetch', fetchMock);
        expect(await fetchText('https://example.test/a', { 'x-key': 'k' }, http)).toBe('hello');
        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe('https://example.test/a');
        expect(init.headers).toEqual({ 'user-agent': 'UA-test', 'x-key': 'k' });
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('JSON을 파싱한다', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('{"a":1}'))
        );
        expect(await fetchJson<{ a: number }>('https://example.test/a', undefined, http)).toEqual({ a: 1 });
    });

    it('2xx가 아니면 status를 실은 HttpError를 던진다', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('no', { status: 403 }))
        );
        const error = await fetchText('https://example.test/a', undefined, http).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(HttpError);
        expect((error as HttpError).status).toBe(403);
    });
});

describe('fetchImage', () => {
    const limits = { hosts: ['img.test'], maxBytes: 10 };
    const png = (body: string | Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) =>
        vi.fn(async () => new Response(body, { headers: { 'content-type': 'image/png', ...headers } }));

    it('허용 호스트의 이미지를 받고 redirect를 거부하도록 요청한다', async () => {
        const fetchMock = png('abc');
        vi.stubGlobal('fetch', fetchMock);
        const result = await fetchImage('https://img.test/a.png', limits, http);
        expect(result.mediaType).toBe('image/png');
        expect(result.data.toString()).toBe('abc');
        const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
        expect(init.redirect).toBe('error');
        expect(init.headers).toEqual({ 'user-agent': 'UA-test' });
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('content-type의 세미콜론 뒤와 대소문자를 무시한다', async () => {
        vi.stubGlobal('fetch', png('abc', { 'content-type': 'Image/JPEG; charset=x' }));
        expect((await fetchImage('https://img.test/a', limits, http)).mediaType).toBe('image/jpeg');
    });

    it('다른 호스트·http·부분 일치 호스트는 요청 전에 거부한다', async () => {
        const fetchMock = png('abc');
        vi.stubGlobal('fetch', fetchMock);
        await expect(fetchImage('https://evil.test/a.png', limits, http)).rejects.toThrow('허용되지 않은');
        await expect(fetchImage('http://img.test/a.png', limits, http)).rejects.toThrow('허용되지 않은');
        await expect(fetchImage('https://img.test.evil.test/a.png', limits, http)).rejects.toThrow('허용되지 않은');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('2xx가 아니면 HttpError(메시지에 경로 없음)', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('no', { status: 404 }))
        );
        const error = await fetchImage('https://img.test/secret/a.png', limits, http).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(HttpError);
        expect((error as HttpError).message).not.toContain('secret');
    });

    it('이미지가 아닌 content-type을 거부한다', async () => {
        vi.stubGlobal('fetch', png('abc', { 'content-type': 'text/html' }));
        await expect(fetchImage('https://img.test/a', limits, http)).rejects.toThrow('이미지 형식');
    });

    it('content-length가 상한을 넘으면 거부한다', async () => {
        vi.stubGlobal('fetch', png('abc', { 'content-length': '11' }));
        await expect(fetchImage('https://img.test/a', limits, http)).rejects.toThrow('너무 큽니다');
    });

    it('본문이 상한을 넘으면 거부한다(content-length 없음)', async () => {
        vi.stubGlobal('fetch', png(new Uint8Array(11)));
        await expect(fetchImage('https://img.test/a', limits, http)).rejects.toThrow('너무 큽니다');
    });

    it('오류 메시지에 URL 경로·쿼리를 넣지 않는다', async () => {
        vi.stubGlobal('fetch', png('abc', { 'content-type': 'text/html' }));
        const error = await fetchImage('https://img.test/p/a.png?k=1', limits, http).catch((e: unknown) => e);
        expect((error as Error).message).not.toContain('k=1');
    });
});
