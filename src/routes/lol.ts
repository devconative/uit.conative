import { Router } from 'express';
import type { LolPatchData } from '../interfaces';
import { readData } from '../modules/store';

export function createLolRouter(dataDir: string, cacheMaxAgeSec: number): Router {
    const router = Router();
    const serve = (path: string, name: 'lol-patch' | 'lol-patch-previous'): void => {
        router.get(path, (_req, res) => {
            const data: LolPatchData | { updatedAt: null; patch: null } = readData<LolPatchData>(name, dataDir) ?? { updatedAt: null, patch: null };
            res.set('Cache-Control', `public, max-age=${cacheMaxAgeSec}`).json(data);
        });
    };
    serve('/lol/patch', 'lol-patch');
    serve('/lol/patch/previous', 'lol-patch-previous');
    return router;
}
