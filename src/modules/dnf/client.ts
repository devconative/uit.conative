import type pino from 'pino';
import type { DnfConfig, DnfServer, DnfUnavailableReason, NeopleServers } from '../../interfaces';
import { TtlCache } from './cache';

/** 라우터가 그대로 응답으로 바꾸는 오류. 메시지·로그에 키나 요청 헤더를 싣지 않는다. */
export class DnfError extends Error {
    constructor(
        readonly status: 404 | 503,
        readonly reason: DnfUnavailableReason | null
    ) {
        super(status === 404 ? 'dnf not found' : `dnf unavailable: ${reason}`);
    }
}

interface NeopleErrorBody {
    error?: { status?: number; code?: string };
}

export interface DnfClient {
    /** 네오플 GET. 같은 경로·쿼리는 cacheTtlSec 동안 메모리에서 돌려준다. */
    get<T>(path: string, query?: Record<string, string>, ttlSec?: number): Promise<T>;
    servers(): Promise<DnfServer[]>;
}

export function createDnfClient(config: DnfConfig, apiKey: string, logger: pino.Logger): DnfClient {
    const cache = new TtlCache(config.cacheMaxEntries);

    async function request(path: string, query: Record<string, string>): Promise<unknown> {
        const url = new URL(config.baseUrl + path);
        for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
        let response: Response;
        try {
            // 키는 헤더로만 보낸다(URL·로그에 남지 않게)
            response = await fetch(url, { headers: { apikey: apiKey }, signal: AbortSignal.timeout(config.timeoutMs) });
        } catch (error) {
            // 네트워크 실패·timeout. 오류 객체는 요청 정보를 담을 수 있어 이름만 남긴다
            logger.warn({ path, errorName: error instanceof Error ? error.name : 'unknown' }, 'dnf upstream request failed');
            throw new DnfError(503, 'upstream');
        }
        if (response.ok) return response.json();
        const body = (await response.json().catch(() => ({}))) as NeopleErrorBody;
        const code = body.error?.code ?? null;
        if (code === 'DNF001') throw new DnfError(404, null);
        if (code === 'DNF980') throw new DnfError(503, 'maintenance');
        // API00x(키 문제) 등 우리가 고칠 수 없는 오류는 로그로 운영자에게 알린다
        logger.error({ path, httpStatus: response.status, code }, 'dnf upstream error');
        throw new DnfError(503, 'upstream');
    }

    async function get<T>(path: string, query: Record<string, string> = {}, ttlSec: number = config.cacheTtlSec): Promise<T> {
        const key = `${path}?${new URLSearchParams(query).toString()}`;
        const hit = cache.get<T>(key);
        if (hit !== undefined) return hit;
        const value = (await request(path, query)) as T;
        cache.set(key, value, ttlSec);
        return value;
    }

    return {
        get,
        async servers() {
            const body = await get<NeopleServers>('/servers', {}, config.serversTtlSec);
            return body.rows.map(({ serverId, serverName }) => ({ serverId, serverName }));
        }
    };
}
