import { Router } from 'express';
import type { StatusData } from '../interfaces';
import { readData } from '../modules/store';

export function createStatusRouter(dataDir: string): Router {
    const router = Router();
    router.get('/status', (_req, res) => {
        const status: StatusData = readData<StatusData>('status', dataDir) ?? { jobs: {} };
        res.json(status);
    });
    return router;
}
