import pino from 'pino';
import type { Env } from '../interfaces';

export function createLogger(env: Env): pino.Logger {
    return pino({ level: env.logging.level });
}
