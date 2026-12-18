import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { DnfConfig, Env } from '../interfaces';
import { loadDnfConfig } from '../modules/dnf/config';
import { testEnv } from './helpers';

const KEY = 'test-secret-key-do-not-leak';
const CHAR_ID = '00000000000000000000000000000001';

function fixture(name: string): unknown {
    return JSON.parse(readFileSync(join(__dirname, 'fixtures/dnf', `${name}.json`), 'utf8'));
}

function respond(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** 경로(쿼리 제외)로 픽스처를 돌려주는 가짜 네오플 */
function upstream(path: string): Response {
    if (path === '/df/servers') return respond(fixture('servers'));
    if (path.endsWith('/characters')) return respond(fixture('search'));
    if (path.endsWith('/equip/equipment')) return respond(fixture('equipment'));
    if (path.endsWith('/equip/oath')) return respond(fixture('oath'));
    if (path.endsWith('/equip/avatar')) return respond(fixture('avatar'));
    if (path.endsWith('/equip/creature')) return respond(fixture('creature'));
    return respond(fixture('basic'));
}

let fetchMock: ReturnType<typeof vi.fn>;

function calls(): URL[] {
    return fetchMock.mock.calls.map((call) => new URL(String(call[0])));
}

function env(): Env {
    const e = testEnv();
    e.neople.apiKey = KEY;
    return e;
}

function app(config: Partial<DnfConfig> = {}, e: Env = env()) {
    return createApp(e, undefined, { ...loadDnfConfig(), ...config });
}

beforeEach(() => {
    fetchMock = vi.fn(async (url: URL | string) => upstream(new URL(String(url)).pathname));
    vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('키·클라이언트', () => {
    it('키는 헤더 apikey로만 보내고 URL에는 없다', async () => {
        await request(app()).get('/api/dnf/servers');
        const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
        expect(String(url)).not.toContain(KEY);
        expect(init.headers).toEqual({ apikey: KEY });
    });

    it('키가 없으면 /api/dnf/* 만 503 no-key이고 네오플을 부르지 않는다', async () => {
        const e = testEnv();
        const res = await request(app({}, e)).get('/api/dnf/servers');
        expect(res.status).toBe(503);
        expect(res.body).toEqual({ error: 'unavailable', reason: 'no-key' });
        expect((await request(app({}, e)).get('/api/dnf/search?name=a')).status).toBe(503);
        expect((await request(app({}, e)).get('/api/status')).status).toBe(200);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('DNF001은 404 not found', async () => {
        fetchMock.mockResolvedValue(respond(fixture('err404'), 404));
        const res = await request(app()).get(`/api/dnf/characters/cain/${CHAR_ID}`);
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: 'not found' });
    });

    it('DNF980은 503 maintenance', async () => {
        fetchMock.mockResolvedValue(respond({ error: { status: 503, code: 'DNF980', message: 'SYSTEM_INSPECTION' } }, 503));
        const res = await request(app()).get('/api/dnf/servers');
        expect(res.status).toBe(503);
        expect(res.body).toEqual({ error: 'unavailable', reason: 'maintenance' });
    });

    it('API00x는 503 upstream이고 로그에 키·헤더가 없다', async () => {
        fetchMock.mockResolvedValue(respond(fixture('err401'), 401));
        const logs: string[] = [];
        const e = env();
        e.logging.level = 'info';
        const write = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
            logs.push(String(chunk));
            return true;
        });
        const res = await request(app({}, e)).get('/api/dnf/servers');
        write.mockRestore();
        expect(res.status).toBe(503);
        expect(res.body).toEqual({ error: 'unavailable', reason: 'upstream' });
        const text = logs.join('');
        expect(text).toContain('API003');
        expect(text).not.toContain(KEY);
        expect(text).not.toMatch(/apikey/i);
        expect(JSON.stringify(res.body)).not.toContain(KEY);
    });

    it('네트워크 실패·timeout은 503 upstream이고 오류 메시지에 키가 없다', async () => {
        fetchMock.mockRejectedValue(new TypeError(`fetch failed apikey=${KEY}`));
        const logs: string[] = [];
        const e = env();
        e.logging.level = 'info';
        const write = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
            logs.push(String(chunk));
            return true;
        });
        const res = await request(app({}, e)).get('/api/dnf/servers');
        write.mockRestore();
        expect(res.status).toBe(503);
        expect(res.body).toEqual({ error: 'unavailable', reason: 'upstream' });
        expect(logs.join('')).not.toContain(KEY);
    });
});

describe('캐시·rate limit', () => {
    it('같은 요청은 TTL 안에서 네오플을 다시 부르지 않고, 지나면 다시 부른다', async () => {
        vi.useFakeTimers();
        const a = app({ cacheTtlSec: 300 });
        await request(a).get('/api/dnf/servers');
        await request(a).get('/api/dnf/servers');
        expect(calls().filter((u) => u.pathname === '/df/servers')).toHaveLength(1);
        vi.advanceTimersByTime(86_400_000 + 1000);
        await request(a).get('/api/dnf/servers');
        expect(calls().filter((u) => u.pathname === '/df/servers')).toHaveLength(2);
    });

    it('캐시 항목 수는 cacheMaxEntries로 막는다(가장 오래된 것부터 버림)', async () => {
        const a = app({ cacheMaxEntries: 2 });
        await request(a).get(`/api/dnf/characters/cain/${CHAR_ID}`); // servers + 5개를 받지만 2개만 남음
        const before = fetchMock.mock.calls.length;
        await request(a).get('/api/dnf/servers'); // 밀려났으므로 다시 받음
        expect(fetchMock.mock.calls.length).toBe(before + 1);
    });

    it('CF-Connecting-IP마다 따로 세고, 넘으면 429', async () => {
        const a = app({ rateLimitPerMin: 2 });
        const get = (ip: string) => request(a).get('/api/dnf/servers').set('CF-Connecting-IP', ip);
        expect((await get('1.1.1.1')).status).toBe(200);
        expect((await get('1.1.1.1')).status).toBe(200);
        const limited = await get('1.1.1.1');
        expect(limited.status).toBe(429);
        expect(limited.body).toEqual({ error: 'rate limited' });
        expect((await get('2.2.2.2')).status).toBe(200);
    });

    it('1분이 지나면 다시 허용한다', async () => {
        vi.useFakeTimers();
        const a = app({ rateLimitPerMin: 1 });
        await request(a).get('/api/dnf/servers');
        expect((await request(a).get('/api/dnf/servers')).status).toBe(429);
        vi.advanceTimersByTime(60_001);
        expect((await request(a).get('/api/dnf/servers')).status).toBe(200);
    });
});

describe('GET /api/dnf/servers', () => {
    it('{ items }로 추려 돌려주고 Cache-Control을 붙인다', async () => {
        const e = env();
        const res = await request(app({}, e)).get('/api/dnf/servers');
        expect(res.body).toEqual({
            items: [
                { serverId: 'cain', serverName: '카인' },
                { serverId: 'diregie', serverName: '디레지에' }
            ]
        });
        expect(res.headers['cache-control']).toBe(`public, max-age=${e.api.cacheMaxAgeSec}`);
    });
});

describe('GET /api/dnf/search', () => {
    it('기본은 server=all, wordType=match, limit=상한으로 부르고 모험단은 null', async () => {
        const res = await request(app()).get('/api/dnf/search').query({ name: '가짜검사' });
        expect(res.status).toBe(200);
        const search = calls().find((u) => u.pathname.endsWith('/characters'))!;
        expect(search.pathname).toBe('/df/servers/all/characters');
        expect(search.searchParams.get('characterName')).toBe('가짜검사');
        expect(search.searchParams.get('wordType')).toBe('match');
        expect(search.searchParams.get('limit')).toBe('10');
        expect(res.body.items).toHaveLength(2);
        expect(res.body.items[0]).toEqual({
            serverId: 'cain',
            serverName: '카인',
            characterId: CHAR_ID,
            characterName: '가짜검사',
            level: 115,
            jobName: '귀검사(여)',
            jobGrowName: '眞 소드마스터',
            fame: 100000,
            adventureName: null,
            url: `https://uit.conative.dev/dnf/cain/${CHAR_ID}`
        });
        expect(res.body.items[1].fame).toBeNull();
        expect(calls().some((u) => /characters\/[0-9a-f]{32}/.test(u.pathname))).toBe(false);
    });

    it('adventure=1이면 결과마다 기본 정보를 받아 adventureName을 채운다', async () => {
        const res = await request(app()).get('/api/dnf/search').query({ name: '가짜검사', adventure: '1', server: 'cain' });
        expect(res.body.items.map((i: { adventureName: string }) => i.adventureName)).toEqual(['가짜모험단', '가짜모험단']);
        expect(calls().filter((u) => /characters\/[0-9a-f]{32}$/.test(u.pathname))).toHaveLength(2);
    });

    it('limit은 상한으로 자른다', async () => {
        await request(app({ searchLimitMax: 5 }))
            .get('/api/dnf/search')
            .query({ name: 'a', limit: '99' });
        expect(
            calls()
                .find((u) => u.pathname.endsWith('/characters'))!
                .searchParams.get('limit')
        ).toBe('5');
    });

    it.each([
        ['이름 없음', {}],
        ['이름 공백', { name: '  ' }],
        ['모르는 서버', { name: 'a', server: 'nowhere' }],
        ['limit 0', { name: 'a', limit: '0' }],
        ['limit 문자', { name: 'a', limit: 'x' }]
    ])('400: %s', async (_label, query) => {
        const res = await request(app()).get('/api/dnf/search').query(query);
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('bad request');
    });
});

describe('GET /api/dnf/characters/:serverId/:characterId', () => {
    it('다섯 응답을 한 JSON으로 추려 합치고 이미지 주소를 붙인다', async () => {
        const res = await request(app()).get(`/api/dnf/characters/cain/${CHAR_ID}`);
        expect(res.status).toBe(200);
        expect(calls().filter((u) => u.pathname.includes(CHAR_ID))).toHaveLength(5);
        const { basic, equipment, oath, avatar, creature } = res.body;
        expect(basic).toMatchObject({
            serverName: '카인',
            adventureName: '가짜모험단',
            guildName: null,
            imageUrl: `https://img-api.neople.co.kr/df/servers/cain/characters/${CHAR_ID}?zoom=1`
        });
        expect(equipment.items).toHaveLength(4);
        expect(equipment.items[0]).toEqual({
            slotId: 'WEAPON',
            slotName: '무기',
            itemId: '00000000000000000000000000000069',
            itemName: '가짜 무기',
            itemRarity: '태초',
            itemTypeDetail: '판금 상의',
            itemAvailableLevel: 115,
            itemGradeName: '최상',
            reinforce: 12,
            amplificationName: '차원의 힘',
            refine: 0,
            setItemName: '가짜 장비 세트',
            enchant: [{ name: '힘', value: 30 }],
            tune: { level: 0, setPoint: null },
            imageUrl: 'https://img-api.neople.co.kr/df/items/00000000000000000000000000000069'
        });
        expect(equipment.items[1].tune).toBeNull();
        expect(equipment.items[2].tune).toEqual({ level: 3, setPoint: 265 });
        expect(equipment.sets).toEqual([{ setItemName: '가짜 장비 세트', setItemRarityName: '태초', setPoint: { current: 2695, adjustedPoint: 0 } }]);
        expect(oath.info).toMatchObject({ itemName: '가짜 서약', setPoint: 655, status: [{ name: '최종 데미지 증가', value: '5%' }] });
        expect(oath.crystals[0]).toMatchObject({ slotNo: 0, tune: { level: 3, setPoint: 195 } });
        expect(oath.crystals[1].tune).toBeNull();
        expect(oath.setInfo).toEqual({ setName: '가짜 서약 세트', setOptionName: '가짜 : 초월', setPoint: { current: 2690, adjustedPoint: null } });
        expect(avatar).toHaveLength(3);
        expect(avatar[0]).toMatchObject({ slotName: '모자 아바타', clone: { itemName: '가짜 모자' }, optionAbility: '힘 55 증가' });
        expect(avatar[0].emblems[0]).toMatchObject({ slotColor: '붉은빛', itemName: '찬란한 붉은빛 엠블렘[힘]' });
        // 실제 응답에서 엠블렘 칸이 없는 슬롯은 emblems가 null(2026-12-18 확인)
        expect(avatar[avatar.length - 1].emblems).toEqual([]);
        expect(avatar[1].clone).toBeNull();
        expect(creature.artifacts.map((a: { slotColor: string }) => a.slotColor)).toEqual(['RED', 'BLUE', 'GREEN']);
        expect(creature.clone.itemName).toBe('가짜 크리쳐 스킨');
        // 네오플 응답의 나머지 필드는 내보내지 않는다
        expect(JSON.stringify(res.body)).not.toContain('itemTypeId');
    });

    it('장착한 크리쳐·서약이 없으면 creature null, oath 빈 값', async () => {
        fetchMock.mockImplementation(async (url: URL | string) => {
            const path = new URL(String(url)).pathname;
            if (path.endsWith('/equip/creature')) return respond({ creature: null });
            if (path.endsWith('/equip/oath')) return respond({ oath: null });
            return upstream(path);
        });
        const res = await request(app()).get(`/api/dnf/characters/cain/${CHAR_ID}`);
        expect(res.body.creature).toBeNull();
        expect(res.body.oath).toEqual({ info: null, crystals: [], setInfo: null });
    });

    it('400: 모르는 서버, 형식이 틀린 characterId(캐릭터 조회 전에)', async () => {
        expect((await request(app()).get(`/api/dnf/characters/nowhere/${CHAR_ID}`)).status).toBe(400);
        fetchMock.mockClear();
        const bad = await request(app()).get('/api/dnf/characters/cain/not-hex');
        expect(bad.status).toBe(400);
        expect(bad.body).toEqual({ error: 'bad request', field: 'characterId' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
