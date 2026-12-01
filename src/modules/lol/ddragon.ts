import { fetchJson as defaultFetchJson } from '../collector/services/http';
import { loadLolConfig } from './rules';

interface ChampionIndex {
    data: Record<string, { id: string; name: string }>;
}

interface ItemIndex {
    data: Record<string, { name: string; maps: Record<string, boolean> }>;
}

export interface DdragonKeys {
    champions: Record<string, string>;
    items: Record<string, string>;
}

/**
 * Data Dragon 최신 버전의 `ko_KR/champion.json`·`item.json`으로 한국어 이름 → 챔피언 id·아이템 id(아이콘 URL용 `key`)를 만든다.
 * 이름이 완전히 같을 때만 맞추고, 못 맞춘 이름은 결과에 없다. 아이템은 같은 이름이 여러 id로 있으므로 `itemMapId` 맵에서 쓰이는 것만 보고,
 * 그래도 여럿이면 `item.json`에서 먼저 나온 것을 쓴다. 아이템 이름이 없으면 `item.json`은 받지 않는다.
 * 요청이 하나라도 실패하면 던진다(부르는 쪽이 모두 `key: null`로 처리).
 */
export async function ddragonKeys(
    championNames: string[],
    itemNames: string[],
    baseUrl: string = loadLolConfig().ddragonBaseUrl,
    itemMapId: string = loadLolConfig().ddragonItemMapId,
    fetchJson: <T>(url: string) => Promise<T> = defaultFetchJson
): Promise<DdragonKeys> {
    const versions = await fetchJson<string[]>(`${baseUrl}/api/versions.json`);
    const dataUrl = (file: string): string => `${baseUrl}/cdn/${versions[0]}/data/ko_KR/${file}.json`;
    const champions: Record<string, string> = {};
    const championIndex = await fetchJson<ChampionIndex>(dataUrl('champion'));
    const championIds = new Map(Object.values(championIndex.data).map((champion) => [champion.name, champion.id]));
    for (const name of championNames) {
        const id = championIds.get(name);
        if (id !== undefined) champions[name] = id;
    }

    const items: Record<string, string> = {};
    if (itemNames.length > 0) {
        const itemIndex = await fetchJson<ItemIndex>(dataUrl('item'));
        const itemIds = new Map<string, string>();
        for (const [id, item] of Object.entries(itemIndex.data)) {
            if (item.maps[itemMapId] === true && !itemIds.has(item.name)) itemIds.set(item.name, id);
        }
        for (const name of itemNames) {
            const id = itemIds.get(name);
            if (id !== undefined) items[name] = id;
        }
    }
    return { champions, items };
}
