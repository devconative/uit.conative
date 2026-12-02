import type { RequestHandler } from 'express';

/**
 * 다른 출처의 웹(예: www 홈)이 브라우저에서 이 GET API를 읽을 수 있게, 허용 목록에 정확히 있는 `Origin`에만
 * `Access-Control-Allow-Origin`을 돌려준다. 쿠키·인증 없는 단순 GET이라 preflight(OPTIONS)는 오지 않는다.
 * 응답이 Origin에 따라 달라지므로 `Vary: Origin`을 붙여 공유 캐시가 섞지 않게 한다.
 */
export function createCors(origins: string[]): RequestHandler {
    const allowed = new Set(origins);
    return (req, res, next) => {
        res.vary('Origin');
        const origin = req.get('Origin');
        if (origin !== undefined && allowed.has(origin)) res.set('Access-Control-Allow-Origin', origin);
        next();
    };
}
