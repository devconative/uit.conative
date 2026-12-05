import type { Env } from '../../../interfaces';
import { getEnv } from '../../env';

export class HttpError extends Error {
    constructor(
        readonly status: number,
        url: string
    ) {
        super(`HTTP ${status}: ${url}`);
    }
}

export async function fetchText(url: string, headers: Record<string, string> = {}, http: Env['http'] = getEnv().http): Promise<string> {
    const response = await fetch(url, { headers: { 'user-agent': http.userAgent, ...headers }, signal: AbortSignal.timeout(http.timeoutMs) });
    if (!response.ok) throw new HttpError(response.status, url);
    return response.text();
}

export async function fetchJson<T>(url: string, headers: Record<string, string> = {}, http: Env['http'] = getEnv().http): Promise<T> {
    return JSON.parse(await fetchText(url, headers, http)) as T;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/**
 * 이미지를 받는다. https이고 호스트가 허용 목록에 정확히 있어야 하며, 리다이렉트는 따르지 않는다.
 * 오류 메시지는 /api/status로 공개되므로 이미지 URL 전체 대신 호스트만 쓴다.
 */
export async function fetchImage(
    url: string,
    limits: { hosts: string[]; maxBytes: number },
    http: Env['http'] = getEnv().http
): Promise<{ mediaType: string; data: Buffer }> {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !limits.hosts.includes(parsed.hostname)) throw new Error(`허용되지 않은 이미지 주소입니다: ${parsed.hostname}`);
    const response = await fetch(url, { headers: { 'user-agent': http.userAgent }, redirect: 'error', signal: AbortSignal.timeout(http.timeoutMs) });
    if (!response.ok) throw new HttpError(response.status, parsed.hostname);
    const mediaType = (response.headers.get('content-type') ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? '';
    if (!IMAGE_TYPES.includes(mediaType)) throw new Error(`이미지 형식이 아닙니다: ${parsed.hostname}`);
    const length = response.headers.get('content-length');
    if (length !== null && Number(length) > limits.maxBytes) throw new Error(`이미지가 너무 큽니다: ${parsed.hostname}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (data.byteLength > limits.maxBytes) throw new Error(`이미지가 너무 큽니다: ${parsed.hostname}`);
    return { mediaType, data };
}
