import type { RequestHandler } from 'express';

/**
 * 클라이언트별 분당 요청 상한(고정 창). uit은 Cloudflare Tunnel 뒤에서 127.0.0.1로 받아 `req.ip`가 모두 같으므로
 * 실제 클라이언트 IP인 `CF-Connecting-IP` 헤더로 가른다(없으면 `req.ip`).
 * 창이 지난 항목은 새 클라이언트가 들어올 때 maxClients를 넘었을 때만 쓸어 낸다.
 */
export function createRateLimit(perMin: number, maxClients: number): RequestHandler {
    const windows = new Map<string, { start: number; count: number }>();
    return (req, res, next) => {
        const now = Date.now();
        const client = req.get('cf-connecting-ip') ?? req.ip ?? 'unknown';
        let entry = windows.get(client);
        if (entry === undefined || now - entry.start >= 60_000) {
            if (entry === undefined && windows.size >= maxClients) {
                for (const [key, other] of windows) if (now - other.start >= 60_000) windows.delete(key);
            }
            entry = { start: now, count: 0 };
            windows.set(client, entry);
        }
        entry.count += 1;
        if (entry.count > perMin) {
            res.status(429).json({ error: 'rate limited' });
            return;
        }
        next();
    };
}
