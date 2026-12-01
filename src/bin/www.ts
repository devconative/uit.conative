import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../app';
import { getEnv } from '../modules/env';
import { createLogger } from '../modules/logger';

const env = getEnv();
const logger = createLogger(env);
const indexHtml = resolve(process.cwd(), env.paths.public, 'index.html');
if (!existsSync(indexHtml)) {
    console.error(`${env.paths.public}/index.html이 없습니다. 프론트를 먼저 빌드하세요(npm run build:front).`);
    process.exit(1);
}
createApp(env).listen(env.server.port, () => {
    logger.info({ port: env.server.port, nodeEnv: env.server.nodeEnv }, 'web listening');
});
