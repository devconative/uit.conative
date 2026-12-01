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
