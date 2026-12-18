import { Router, type Request, type Response } from 'express';
import type pino from 'pino';
import type {
    DnfCharacterResponse,
    DnfConfig,
    DnfSearchResponse,
    DnfServersResponse,
    NeopleAvatar,
    NeopleBasic,
    NeopleCreature,
    NeopleEquipment,
    NeopleOath,
    NeopleSearch
} from '../interfaces';
import { DnfError, createDnfClient } from '../modules/dnf/client';
import { createRateLimit } from '../modules/dnf/rate-limit';
import { createShaper } from '../modules/dnf/shape';

const CHARACTER_ID = /^[0-9a-f]{32}$/;

function badRequest(res: Response, field: string): void {
    res.status(400).json({ error: 'bad request', field });
}

/** 던파 조회 API. 키가 없으면(apiKey null) 이 라우터의 모든 경로가 503 `no-key`, 나머지 기능은 그대로 뜬다. */
export function createDnfRouter(config: DnfConfig, apiKey: string | null, cacheMaxAgeSec: number, logger: pino.Logger): Router {
    const router = Router();
    if (apiKey === null) {
        router.use('/dnf', (_req, res) => {
            res.status(503).json({ error: 'unavailable', reason: 'no-key' });
        });
        return router;
    }
    const client = createDnfClient(config, apiKey, logger);
    const shape = createShaper(config);
    router.use('/dnf', createRateLimit(config.rateLimitPerMin, config.cacheMaxEntries));

    /** 라우트 본문을 감싸 DnfError를 응답으로 바꾼다. 그 밖의 오류는 공용 오류 처리기로 간다. */
    function handle(run: (req: Request, res: Response) => Promise<void>) {
        return (req: Request, res: Response, next: (error?: unknown) => void): void => {
            run(req, res).catch((error: unknown) => {
                if (!(error instanceof DnfError)) {
                    next(error);
                    return;
                }
                if (error.status === 404) res.status(404).json({ error: 'not found' });
                else res.status(503).json({ error: 'unavailable', reason: error.reason });
            });
        };
    }
    const send = (res: Response, body: unknown): void => {
        res.set('Cache-Control', `public, max-age=${cacheMaxAgeSec}`).json(body);
    };

    router.get(
        '/dnf/servers',
        handle(async (_req, res) => {
            const body: DnfServersResponse = { items: await client.servers() };
            send(res, body);
        })
    );

    router.get(
        '/dnf/search',
        handle(async (req, res) => {
            const { name, server, limit, adventure } = req.query;
            if (typeof name !== 'string' || name.trim() === '') return badRequest(res, 'name');
            const serverId = server === undefined ? 'all' : server;
            if (typeof serverId !== 'string') return badRequest(res, 'server');
            let count = config.searchLimitMax;
            if (limit !== undefined) {
                if (typeof limit !== 'string' || !/^[1-9]\d*$/.test(limit)) return badRequest(res, 'limit');
                count = Math.min(Number(limit), config.searchLimitMax);
            }
            const servers = await client.servers();
            if (serverId !== 'all' && !servers.some((s) => s.serverId === serverId)) return badRequest(res, 'server');

            const found = await client.get<NeopleSearch>(`/servers/${serverId}/characters`, {
                characterName: name.trim(),
                wordType: 'match',
                limit: String(count)
            });
            const rows = found.rows.slice(0, count);
            // 검색 행에는 모험단이 없다 — 요청했을 때만 기본 정보를 한 번씩 더 받는다
            const adventures =
                adventure === '1'
                    ? await Promise.all(rows.map((row) => client.get<NeopleBasic>(`/servers/${row.serverId}/characters/${row.characterId}`)))
                    : null;
            const body: DnfSearchResponse = {
                items: rows.map((row, index) =>
                    shape.searchItem(
                        row,
                        servers.find((s) => s.serverId === row.serverId)?.serverName ?? row.serverId,
                        adventures?.[index]?.adventureName ?? null
                    )
                )
            };
            send(res, body);
        })
    );

    router.get(
        '/dnf/characters/:serverId/:characterId',
        handle(async (req, res) => {
            // 경로 매개변수는 noUncheckedIndexedAccess 때문에 undefined가 섞여 보이지만 이 경로에서는 항상 있다
            const serverId = req.params['serverId'] ?? '';
            const characterId = req.params['characterId'] ?? '';
            if (!CHARACTER_ID.test(characterId)) return badRequest(res, 'characterId');
            const server = (await client.servers()).find((s) => s.serverId === serverId);
            if (server === undefined) return badRequest(res, 'serverId');

            const base = `/servers/${serverId}/characters/${characterId}`;
            const [basic, equipment, oath, avatar, creature] = await Promise.all([
                client.get<NeopleBasic>(base),
                client.get<NeopleEquipment>(`${base}/equip/equipment`),
                client.get<NeopleOath>(`${base}/equip/oath`),
                client.get<NeopleAvatar>(`${base}/equip/avatar`),
                client.get<NeopleCreature>(`${base}/equip/creature`)
            ]);
            const body: DnfCharacterResponse = {
                basic: shape.basic(basic, server.serverName),
                equipment: shape.equipment(equipment),
                oath: shape.oath(oath),
                avatar: shape.avatar(avatar),
                creature: shape.creature(creature)
            };
            send(res, body);
        })
    );

    return router;
}
