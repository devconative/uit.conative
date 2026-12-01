import { createApp } from '../app';
import { getEnv } from '../modules/env';
import { createLogger } from '../modules/logger';

const env = getEnv();
const logger = createLogger(env);
createApp(env).listen(env.server.port, () => {
    logger.info({ port: env.server.port, nodeEnv: env.server.nodeEnv }, 'web listening');
});
