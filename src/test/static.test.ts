import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { testEnv } from './helpers';

describe('정적 서빙·SPA', () => {
    it('GET /는 index.html', async () => {
        const res = await request(createApp(testEnv({ withPublic: true }))).get('/');
        expect(res.status).toBe(200);
        expect(res.text).toContain('<title>uit</title>');
    });

    it('알 수 없는 경로(/api 밖)는 index.html로 돌려줌', async () => {
        const res = await request(createApp(testEnv({ withPublic: true }))).get('/some/page');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain('text/html');
        expect(res.text).toContain('<title>uit</title>');
    });

    it('정적 파일은 그대로 서빙', async () => {
        const res = await request(createApp(testEnv({ withPublic: true }))).get('/app.js');
        expect(res.status).toBe(200);
        expect(res.text).toBe('console.log(1)');
    });

    it('/api/unknown은 index.html이 아니라 404 JSON', async () => {
        const res = await request(createApp(testEnv({ withPublic: true }))).get('/api/unknown');
        expect(res.status).toBe(404);
        expect(res.headers['content-type']).toContain('application/json');
        expect(res.text).not.toContain('<title>');
    });

    it('POST /는 404', async () => {
        const res = await request(createApp(testEnv({ withPublic: true }))).post('/');
        expect(res.status).toBe(404);
    });
});
