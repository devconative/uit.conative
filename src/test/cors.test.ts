import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { testEnv } from './helpers';

describe('CORS (api.corsOrigins)', () => {
    const app = createApp(testEnv());

    it('허용 목록의 Origin에는 그 Origin을 돌려준다', async () => {
        const res = await request(app).get('/api/status').set('Origin', 'https://allowed.example');
        expect(res.status).toBe(200);
        expect(res.headers['access-control-allow-origin']).toBe('https://allowed.example');
        expect(res.headers.vary).toContain('Origin');
    });

    it('목록에 없는 Origin·Origin 없음에는 CORS 헤더가 없다', async () => {
        const other = await request(app).get('/api/maple/sunday').set('Origin', 'https://evil.example');
        expect(other.headers['access-control-allow-origin']).toBeUndefined();
        const none = await request(app).get('/api/lol/patch');
        expect(none.headers['access-control-allow-origin']).toBeUndefined();
        expect(none.headers.vary).toContain('Origin');
    });

    it('정적 파일·웹 경로에는 붙이지 않는다', async () => {
        const res = await request(createApp(testEnv({ withPublic: true })))
            .get('/')
            .set('Origin', 'https://allowed.example');
        expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
});
