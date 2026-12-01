import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { loadEnv } from '../modules/env';
import { writeData } from '../modules/store';
import type { Env, MapleSundayData } from '../interfaces';

function testEnv(): Env {
    const env = loadEnv({ runtimeBase: 'config/runtime.test.json' });
    env.paths.data = mkdtempSync(join(tmpdir(), 'uit-data-'));
    return env;
}

const SUNDAY: MapleSundayData = {
    updatedAt: '2026-12-01T00:00:00.000Z',
    event: {
        title: '12월 5주차 썬데이 메이플',
        url: 'https://example.com/event',
        startsAt: '2026-12-06T00:00:00+09:00',
        endsAt: '2026-12-06T23:59:59+09:00',
        benefits: ['사냥 경험치 2배']
    }
};

describe('GET /api/maple/sunday', () => {
    it('데이터가 없으면 { updatedAt: null, event: null }', async () => {
        const res = await request(createApp(testEnv())).get('/api/maple/sunday');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ updatedAt: null, event: null });
    });

    it('maple-sunday.json이 있으면 그대로 돌려준다', async () => {
        const env = testEnv();
        writeData('maple-sunday', SUNDAY, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-01T00:00:00Z'))).get('/api/maple/sunday');
        expect(res.status).toBe(200);
        expect(res.body).toEqual(SUNDAY);
    });

    it('이벤트가 끝났으면(endsAt < 지금) updatedAt은 두고 event를 null로 돌려준다', async () => {
        const env = testEnv();
        writeData('maple-sunday', SUNDAY, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-07T00:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body).toEqual({ updatedAt: SUNDAY.updatedAt, event: null });
    });

    it('아직 안 끝났으면 저장된 그대로', async () => {
        const env = testEnv();
        writeData('maple-sunday', SUNDAY, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-06T12:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body).toEqual(SUNDAY);
    });

    it('event가 null인 저장 데이터도 그대로 돌려준다', async () => {
        const env = testEnv();
        const data: MapleSundayData = { updatedAt: '2026-12-01T00:00:00.000Z', event: null };
        writeData('maple-sunday', data, env.paths.data);
        const res = await request(createApp(env)).get('/api/maple/sunday');
        expect(res.body).toEqual(data);
    });

    it('Cache-Control은 설정의 api.cacheMaxAgeSec', async () => {
        const env = testEnv();
        const res = await request(createApp(env)).get('/api/maple/sunday');
        expect(res.headers['cache-control']).toBe(`public, max-age=${env.api.cacheMaxAgeSec}`);
    });

    it('POST는 404', async () => {
        const res = await request(createApp(testEnv())).post('/api/maple/sunday');
        expect(res.status).toBe(404);
    });
});
