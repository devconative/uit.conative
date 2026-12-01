import { Router } from 'express';
import type { MapleSundayData } from '../interfaces';
import { readData } from '../modules/store';

export function createMapleRouter(dataDir: string, cacheMaxAgeSec: number, now: () => Date = () => new Date()): Router {
    const router = Router();
    router.get('/maple/sunday', (_req, res) => {
        const stored = readData<MapleSundayData>('maple-sunday', dataDir);
        // 수집은 6시간 간격이라, 이벤트가 끝난 뒤에도 저장본에는 지난 공지가 남아 있다 — 끝났으면 event를 비운다.
        const ended = stored?.event != null && new Date(stored.event.endsAt) < now();
        const data: MapleSundayData | { updatedAt: null; event: null } =
            stored === null ? { updatedAt: null, event: null } : ended ? { updatedAt: stored.updatedAt, event: null } : stored;
        res.set('Cache-Control', `public, max-age=${cacheMaxAgeSec}`).json(data);
    });
    return router;
}
