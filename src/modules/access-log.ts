import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import pinoHttp from 'pino-http';
import type { Env } from '../interfaces';
import type pino from 'pino';

// access 로그에는 요청 id·method·경로(query 제외)·status·응답 시간만 남긴다. pino-http 기본 직렬화는 요청 헤더 전체(User-Agent 등)와 remoteAddress/remotePort(IP)를 남기므로 직렬화 함수를 직접 지정한다. 줄은 status와 무관하게 항상 info.
export function createAccessLog(env: Env, logger: pino.Logger): RequestHandler | null {
    if (!env.logging.access) return null;
    return pinoHttp({
        logger,
        genReqId: () => randomUUID(),
        // 컨테이너 헬스체크(compose가 x-health-check: 1을 붙임)는 30초마다 와서 로그를 채우므로 access 로그에서만 뺀다. 응답은 그대로 처리한다.
        autoLogging: { ignore: (req) => req.headers['x-health-check'] === '1' },
        customLogLevel: () => 'info',
        serializers: {
            req: (req: { id: unknown; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode })
        }
    });
}
