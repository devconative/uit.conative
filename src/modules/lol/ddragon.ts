import { fetchJson as defaultFetchJson } from '../collector/services/http';
import { loadLolConfig } from './rules';

interface ChampionIndex {
    data: Record<string, { id: string; name: string }>;
}

/**
 * Data Dragon 최신 버전의 `ko_KR/champion.json`으로 한국어 챔피언 이름 → 챔피언 id(아이콘 URL용 `key`)를 만든다.
 * 못 맞춘 이름은 결과에 없다. 요청이 실패하면 던진다(부르는 쪽이 `key: null`로 처리).
 */
export async function championKeys(
    names: string[],
    baseUrl: string = loadLolConfig().ddragonBaseUrl,
    fetchJson: <T>(url: string) => Promise<T> = defaultFetchJson
): Promise<Record<string, string>> {
    const versions = await fetchJson<string[]>(`${baseUrl}/api/versions.json`);
    const index = await fetchJson<ChampionIndex>(`${baseUrl}/cdn/${versions[0]}/data/ko_KR/champion.json`);
    const idByName = new Map(Object.values(index.data).map((champion) => [champion.name, champion.id]));
    const keys: Record<string, string> = {};
    for (const name of names) {
        const id = idByName.get(name);
        if (id !== undefined) keys[name] = id;
    }
    return keys;
}
