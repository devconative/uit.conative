import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { testEnv } from './helpers';
import { writeData } from '../modules/store';
import type { MapleSundayData, MapleSundayEvent } from '../interfaces';

const SUNDAY: MapleSundayData = {
    updatedAt: '2026-12-01T00:00:00.000Z',
    event: {
        title: '12월 5주차 썬데이 메이플',
        url: 'https://example.com/event',
        startsAt: '2026-12-06T00:00:00+09:00',
        endsAt: '2026-12-06T23:59:59+09:00',
        benefits: ['사냥 경험치 2배'],
        images: ['https://lwi.nexon.com/a.png', 'https://lwi.nexon.com/b.png']
    }
};

describe('GET /api/maple/sunday', () => {
    it('데이터가 없으면 { updatedAt: null, event: null, lastEvent: null }', async () => {
        const res = await request(createApp(testEnv())).get('/api/maple/sunday');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ updatedAt: null, event: null, lastEvent: null });
    });

    it('maple-sunday.json이 있으면 그대로 돌려준다', async () => {
        const env = testEnv();
        writeData('maple-sunday', SUNDAY, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-01T00:00:00Z'))).get('/api/maple/sunday');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ...SUNDAY, lastEvent: null });
    });

    it('이벤트가 끝났으면(endsAt < 지금) updatedAt은 두고 event를 null로 돌려준다', async () => {
        const env = testEnv();
        writeData('maple-sunday', SUNDAY, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-07T00:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body).toEqual({ updatedAt: SUNDAY.updatedAt, event: null, lastEvent: SUNDAY.event });
    });

    it('아직 안 끝났으면 저장된 그대로', async () => {
        const env = testEnv();
        writeData('maple-sunday', SUNDAY, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-06T12:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body).toEqual({ ...SUNDAY, lastEvent: null });
    });

    it('event가 null인 저장 데이터도 그대로 돌려준다', async () => {
        const env = testEnv();
        const data: MapleSundayData = { updatedAt: '2026-12-01T00:00:00.000Z', event: null };
        writeData('maple-sunday', data, env.paths.data);
        const res = await request(createApp(env)).get('/api/maple/sunday');
        expect(res.body).toEqual({ ...data, lastEvent: null });
    });

    const OLDER: MapleSundayEvent = {
        ...SUNDAY.event!,
        title: '12월 4주차 썬데이 메이플',
        url: 'https://example.com/older',
        startsAt: '2026-11-29T00:00:00+09:00',
        endsAt: '2026-11-29T23:59:59+09:00'
    };

    it('진행 중인 이벤트가 있으면 event는 그것, lastEvent는 저장된 끝난 이벤트', async () => {
        const env = testEnv();
        writeData('maple-sunday', { ...SUNDAY, lastEvent: OLDER }, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-06T12:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body).toEqual({ ...SUNDAY, lastEvent: OLDER });
    });

    it('저장된 lastEvent가 아직 진행 중이거나 event와 같으면 lastEvent는 null', async () => {
        const env = testEnv();
        writeData('maple-sunday', { ...SUNDAY, lastEvent: SUNDAY.event }, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-06T12:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body.event).toEqual(SUNDAY.event);
        expect(res.body.lastEvent).toBeNull();
    });

    it('저장된 event가 끝났으면 event는 null이고 lastEvent는 그 event(저장된 lastEvent보다 우선)', async () => {
        const env = testEnv();
        writeData('maple-sunday', { ...SUNDAY, lastEvent: OLDER }, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-08T00:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body).toEqual({ updatedAt: SUNDAY.updatedAt, event: null, lastEvent: SUNDAY.event });
    });

    it('event가 null이고 저장된 lastEvent가 끝났으면 그대로 돌려준다', async () => {
        const env = testEnv();
        writeData('maple-sunday', { updatedAt: SUNDAY.updatedAt, event: null, lastEvent: OLDER }, env.paths.data);
        const res = await request(createApp(env, () => new Date('2026-12-08T00:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body).toEqual({ updatedAt: SUNDAY.updatedAt, event: null, lastEvent: OLDER });
    });

    it('옛 저장본(images 없음)은 event·lastEvent 모두 images: []로 채워 응답한다', async () => {
        const env = testEnv();
        const legacy: MapleSundayEvent = { ...SUNDAY.event! };
        delete legacy.images;
        writeData(
            'maple-sunday',
            { updatedAt: SUNDAY.updatedAt, event: legacy, lastEvent: { ...legacy, url: 'https://example.com/older', endsAt: '2026-11-29T23:59:59+09:00' } },
            env.paths.data
        );
        const res = await request(createApp(env, () => new Date('2026-12-06T12:00:00+09:00'))).get('/api/maple/sunday');
        expect(res.body.event.images).toEqual([]);
        expect(res.body.lastEvent.images).toEqual([]);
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
