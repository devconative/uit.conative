import { Writable } from 'node:stream';
import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createAccessLog } from '../modules/access-log';
import { testEnv } from './helpers';

function setup(access: boolean) {
    const lines: string[] = [];
    const stream = new Writable({
        write(chunk: Buffer, _encoding, callback) {
            lines.push(chunk.toString());
            callback();
        }
    });
    const env = testEnv();
    env.logging.access = access;
    const app = express();
    const handler = createAccessLog(env, pino({ level: 'info' }, stream));
    if (handler) app.use(handler);
    app.get('/api/status', (_req, res) => res.json({ ok: true }));
    return { app, lines };
}

describe('access log', () => {
    it('id·method·경로·status만 남기고 헤더·IP·쿼리는 남기지 않는다', async () => {
        const { app, lines } = setup(true);
        await request(app).get('/api/status?token=secret').set('User-Agent', 'UA-private').set('X-Forwarded-For', '203.0.113.7');
        expect(lines).toHaveLength(1);
        const line = JSON.parse(lines[0] ?? '') as { level: number; req: Record<string, unknown>; res: Record<string, unknown> };
        expect(line.level).toBe(30);
        expect(Object.keys(line.req).sort()).toEqual(['id', 'method', 'url']);
        expect(line.req).toMatchObject({ method: 'GET', url: '/api/status' });
        expect(typeof line.req.id).toBe('string');
        expect(line.res).toEqual({ statusCode: 200 });
        for (const secret of ['user-agent', 'UA-private', 'headers', 'remoteAddress', 'remotePort', '203.0.113.7', '127.0.0.1', 'token', 'secret'])
            expect(lines[0]).not.toContain(secret);
    });

    it('x-health-check: 1 요청은 로그 줄을 만들지 않고 응답은 그대로', async () => {
        const { app, lines } = setup(true);
        const res = await request(app).get('/api/status').set('x-health-check', '1');
        expect(res.status).toBe(200);
        expect(lines).toHaveLength(0);
    });

    it('logging.access가 false면 핸들러가 없다', () => {
        expect(createAccessLog({ ...testEnv(), logging: { level: 'silent', access: false } }, pino({ level: 'silent' }))).toBeNull();
    });
});
