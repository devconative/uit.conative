import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { loadEnv } from '../modules/env';
import { writeData } from '../modules/store';
import type { Env, LolPatchData } from '../interfaces';

function testEnv(): Env {
    const env = loadEnv({ runtimeBase: 'config/runtime.test.json' });
    env.paths.data = mkdtempSync(join(tmpdir(), 'uit-data-'));
    return env;
}

const PATCH: LolPatchData = {
    updatedAt: '2026-12-01T00:00:00.000Z',
    patch: {
        version: '26.23',
        title: '26.23 패치노트',
        url: 'https://example.com/patch',
        publishedAt: '2026-11-26',
        champions: [
            {
                name: '아리',
                key: 'Ahri',
                change: 'buff',
                decidedBy: 'rule',
                summary: '기본 공격력이 늘어요.',
                context: '기본 능력치',
                changes: [{ text: '공격력 50 ⇒ 55', direction: 'up' }]
            }
        ]
    }
};

describe('GET /api/lol/patch', () => {
    it('데이터가 없으면 { updatedAt: null, patch: null }', async () => {
        const res = await request(createApp(testEnv())).get('/api/lol/patch');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ updatedAt: null, patch: null });
    });

    it('lol-patch.json이 있으면 그대로 돌려준다', async () => {
        const env = testEnv();
        writeData('lol-patch', PATCH, env.paths.data);
        const res = await request(createApp(env)).get('/api/lol/patch');
        expect(res.status).toBe(200);
        expect(res.body).toEqual(PATCH);
    });

    it('Cache-Control은 설정의 api.cacheMaxAgeSec', async () => {
        const env = testEnv();
        const res = await request(createApp(env)).get('/api/lol/patch');
        expect(res.headers['cache-control']).toBe(`public, max-age=${env.api.cacheMaxAgeSec}`);
    });

    it('POST는 404', async () => {
        const res = await request(createApp(testEnv())).post('/api/lol/patch');
        expect(res.status).toBe(404);
    });
});

describe('GET /api/lol/patch/previous', () => {
    it('파일이 없으면 { updatedAt: null, patch: null }', async () => {
        const res = await request(createApp(testEnv())).get('/api/lol/patch/previous');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ updatedAt: null, patch: null });
    });

    it('lol-patch-previous.json이 있으면 그대로 돌려주고 현재 경로는 영향 없다', async () => {
        const env = testEnv();
        writeData('lol-patch-previous', PATCH, env.paths.data);
        const app = createApp(env);
        const res = await request(app).get('/api/lol/patch/previous');
        expect(res.body).toEqual(PATCH);
        expect(res.headers['cache-control']).toBe(`public, max-age=${env.api.cacheMaxAgeSec}`);
        expect((await request(app).get('/api/lol/patch')).body).toEqual({ updatedAt: null, patch: null });
    });
});
