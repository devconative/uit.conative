import type { ErrorRequestHandler } from 'express';
import type pino from 'pino';

export function createErrorHandler(logger: pino.Logger): ErrorRequestHandler {
    return (err, _req, res, next) => {
        logger.error({ err }, 'unhandled error');
        if (res.headersSent) {
            next(err);
            return;
        }
        res.status(500).json({ error: 'internal' });
    };
}
