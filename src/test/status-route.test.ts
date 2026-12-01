import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { loadEnv } from '../modules/env';
import { readData, writeData } from '../modules/store';
import type { Env, StatusData } from '../interfaces';

function testEnv(): Env {
    const env = loadEnv({ runtimeBase: 'config/runtime.test.json' });
    env.paths.data = mkdtempSync(join(tmpdir(), 'uit-data-'));
    return env;
}

describe('GET /api/status', () => {
    it('데이터가 없으면 200과 { jobs: {} }', async () => {
        const res = await request(createApp(testEnv())).get('/api/status');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ jobs: {} });
    });

    it('status.json이 있으면 그 내용을 돌려준다', async () => {
        const env = testEnv();
        const status: StatusData = { jobs: { 'lol-patch': { lastRunAt: 'a', lastSuccessAt: 'a', lastErrorAt: null, lastError: null } } };
        writeFileSync(join(env.paths.data, 'status.json'), JSON.stringify(status));
        const res = await request(createApp(env)).get('/api/status');
        expect(res.body).toEqual(status);
    });

    it('POST는 404', async () => {
        const res = await request(createApp(testEnv())).post('/api/status');
        expect(res.status).toBe(404);
    });
});

describe('store', () => {
    it('writeData 후 readData가 같은 값을 돌려주고 없으면 null', () => {
        const dir = mkdtempSync(join(tmpdir(), 'uit-store-'));
        expect(readData('status', dir)).toBeNull();
        writeData('status', { jobs: {} }, dir);
        expect(readData<StatusData>('status', dir)).toEqual({ jobs: {} });
    });
});
