import { Router } from 'express';
import type { LolPatchData } from '../interfaces';
import { readData } from '../modules/store';

export function createLolRouter(dataDir: string, cacheMaxAgeSec: number): Router {
    const router = Router();
    router.get('/lol/patch', (_req, res) => {
        const data: LolPatchData | { updatedAt: null; patch: null } = readData<LolPatchData>('lol-patch', dataDir) ?? { updatedAt: null, patch: null };
        res.set('Cache-Control', `public, max-age=${cacheMaxAgeSec}`).json(data);
    });
    return router;
}
