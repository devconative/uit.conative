import { Router } from 'express';
import type { MapleSundayData } from '../interfaces';
import { readData } from '../modules/store';

export function createMapleRouter(dataDir: string, cacheMaxAgeSec: number): Router {
    const router = Router();
    router.get('/maple/sunday', (_req, res) => {
        const data: MapleSundayData | { updatedAt: null; event: null } = readData<MapleSundayData>('maple-sunday', dataDir) ?? { updatedAt: null, event: null };
        res.set('Cache-Control', `public, max-age=${cacheMaxAgeSec}`).json(data);
    });
    return router;
}
