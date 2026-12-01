import type { RequestHandler } from 'express';
import pinoHttp from 'pino-http';
import type { Env } from '../interfaces';
import type pino from 'pino';

export function createAccessLog(env: Env, logger: pino.Logger): RequestHandler | null {
    return env.logging.access ? pinoHttp({ logger }) : null;
}
