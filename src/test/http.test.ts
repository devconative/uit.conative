import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, fetchJson, fetchText } from '../modules/collector/services/http';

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
