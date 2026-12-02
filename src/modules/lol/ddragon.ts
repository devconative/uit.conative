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
    /** 받지 못한 파일의 실패 사유. 그 부분의 키는 비어 있고(`key: null`), 다른 부분은 영향을 받지 않는다. */
    failures: string[];
}

/**
 * Data Dragon 최신 버전의 `ko_KR/champion.json`·`item.json`으로 한국어 이름 → 챔피언 id·아이템 id(아이콘 URL용 `key`)를 만든다.
 * 이름이 완전히 같을 때만 맞추고, 못 맞춘 이름은 결과에 없다. 아이템은 같은 이름이 여러 id로 있으므로 `itemMapId` 맵에서 쓰이는 것만 보고,
 * 그래도 여럿이면 `item.json`에서 먼저 나온 것을 쓴다. 아이템 이름이 없으면 `item.json`은 받지 않는다.
 * `versions.json`은 한 번만 받고 실패하면 던진다(둘 다 쓸 수 없음). `champion.json`·`item.json`은 따로 받아, 하나가 실패해도 다른 쪽 키는 남고 `failures`에 사유가 담긴다.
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
    const failures: string[] = [];
    const attempt = async (file: string, build: () => Promise<Record<string, string>>): Promise<Record<string, string>> => {
        try {
            return await build();
        } catch (error) {
            failures.push(`${file}.json: ${error instanceof Error ? error.message : String(error)}`);
            return {};
        }
    };

    const champions = await attempt('champion', async () => {
        const index = await fetchJson<ChampionIndex>(dataUrl('champion'));
        const ids = new Map(Object.values(index.data).map((champion) => [champion.name, champion.id]));
        return matchNames(championNames, ids);
    });
    const items =
        itemNames.length === 0
            ? {}
            : await attempt('item', async () => {
                  const index = await fetchJson<ItemIndex>(dataUrl('item'));
                  const ids = new Map<string, string>();
                  for (const [id, item] of Object.entries(index.data)) {
                      if (item.maps[itemMapId] === true && !ids.has(item.name)) ids.set(item.name, id);
                  }
                  return matchNames(itemNames, ids);
              });
    return { champions, items, failures };
}

function matchNames(names: string[], ids: Map<string, string>): Record<string, string> {
    const matched: Record<string, string> = {};
    for (const name of names) {
        const id = ids.get(name);
        if (id !== undefined) matched[name] = id;
    }
    return matched;
}
