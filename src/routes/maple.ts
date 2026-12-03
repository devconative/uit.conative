import { Router } from 'express';
import type { MapleSundayData, MapleSundayEvent, MapleSundayEventResponse, MapleSundayResponse } from '../interfaces';
import { hasEnded } from '../modules/maple/sunday';
import { readData } from '../modules/store';

/** 옛 저장본에는 `images`가 없다 — 응답은 항상 배열로 채운다. */
function withImages(event: MapleSundayEvent | null): MapleSundayEventResponse | null {
    return event === null ? null : { ...event, images: event.images ?? [] };
}

export function createMapleRouter(dataDir: string, cacheMaxAgeSec: number, now: () => Date = () => new Date()): Router {
    const router = Router();
    router.get('/maple/sunday', (_req, res) => {
        const stored = readData<MapleSundayData>('maple-sunday', dataDir);
        let data: MapleSundayResponse;
        if (stored === null) data = { updatedAt: null, event: null, lastEvent: null };
        else {
            // 수집은 몇 시간 간격(schedule.json의 intervalMin)이라, 이벤트가 끝난 뒤에도 저장본의 event에는 지난 공지가 남아 있다 — 끝났으면 event를 비우고 지난주(lastEvent)로 돌린다.
            const current = stored.event !== null && !hasEnded(stored.event.endsAt, now()) ? stored.event : null;
            // lastEvent는 끝난 것만, 그리고 event와 같은 것이 아니어야 한다. 옛 파일에는 lastEvent가 없다.
            const last = [stored.event, stored.lastEvent ?? null].find(
                (event): event is MapleSundayEvent => event !== null && hasEnded(event.endsAt, now()) && event.url !== current?.url
            );
            data = { updatedAt: stored.updatedAt, event: withImages(current), lastEvent: withImages(last ?? null) };
        }
        res.set('Cache-Control', `public, max-age=${cacheMaxAgeSec}`).json(data);
    });
    return router;
}
