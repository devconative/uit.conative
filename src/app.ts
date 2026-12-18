import { resolve } from 'node:path';
import express, { type Express } from 'express';
import type { DnfConfig, Env } from './interfaces';
import { createAccessLog } from './modules/access-log';
import { createCors } from './modules/cors';
import { getEnv } from './modules/env';
import { createErrorHandler } from './modules/error-handler';
import { loadDnfConfig } from './modules/dnf/config';
import { createLogger } from './modules/logger';
import { createDnfRouter } from './routes/dnf';
import { createLolRouter } from './routes/lol';
import { createMapleRouter } from './routes/maple';
import { createStatusRouter } from './routes/status';

/** env를 넘기면 그 설정으로 만든다(테스트가 데이터 폴더를 따로 지정). 안 넘기면 프로세스 인자로 읽은 운영 설정. */
export function createApp(env: Env = getEnv(), now?: () => Date, dnfConfig: DnfConfig = loadDnfConfig()): Express {
    const logger = createLogger(env);
    const app = express();
    const accessLog = createAccessLog(env, logger);
    if (accessLog) app.use(accessLog);
    app.use('/api', createCors(env.api.corsOrigins));
    app.use('/api', createStatusRouter(env.paths.data));
    app.use('/api', createLolRouter(env.paths.data, env.api.cacheMaxAgeSec));
    app.use('/api', createMapleRouter(env.paths.data, env.api.cacheMaxAgeSec, now));
    app.use('/api', createDnfRouter(dnfConfig, env.neople.apiKey, env.api.cacheMaxAgeSec, logger));
    app.use('/api', (_req, res) => {
        res.status(404).json({ error: 'not found' });
    });
    const publicDir = resolve(process.cwd(), env.paths.public);
    app.use(express.static(publicDir));
    app.get('*', (_req, res) => {
        res.sendFile(resolve(publicDir, 'index.html'));
    });
    app.use(createErrorHandler(logger));
    return app;
}
