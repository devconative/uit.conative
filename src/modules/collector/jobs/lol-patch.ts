import type { ChampionChange, LolChangeEntry, LolConfig, LolPatchAttempts, LolPatchData, PatchListItem, RawChampion } from '../../../interfaces';
import { getEnv, isObject } from '../../env';
import { ddragonKeys, type DdragonKeys } from '../../lol/ddragon';
import { championVerdict, lineDirection } from '../../lol/direction';
import { parsePatchArticle, parsePatchList } from '../../lol/parse';
import { loadLolConfig } from '../../lol/rules';
import { readData, writeData } from '../../store';
import { runClaudeJson } from '../services/claude';
import { fetchJson, fetchText } from '../services/http';

export interface ClaudeChange {
    name: string;
    change: ChampionChange;
    summary: string;
}

export interface ClaudeOutput {
    champions: ClaudeChange[];
    items: ClaudeChange[];
}

export interface LolPatchDeps {
    config: LolConfig;
    dataDir: string;
    now: () => Date;
    log: (message: string) => void;
    fetchText: (url: string) => Promise<string>;
    fetchJson: <T>(url: string) => Promise<T>;
    claude: <T>(prompt: string, validate: (value: unknown) => value is T) => Promise<T>;
}

const CHANGES: readonly string[] = ['buff', 'nerf', 'adjust'];

/** 이름 집합이 `names`와 정확히 같고(빠짐·모름·중복 없음) change가 허용 값이며 요약이 비어 있지 않을 때만 true. */
function isDecisionList(list: unknown, names: string[]): boolean {
    if (!Array.isArray(list)) return false;
    const seen = new Set<string>();
    for (const item of list as unknown[]) {
        if (!isObject(item) || typeof item.name !== 'string' || !names.includes(item.name) || seen.has(item.name)) return false;
        if (typeof item.change !== 'string' || !CHANGES.includes(item.change)) return false;
        if (typeof item.summary !== 'string' || item.summary.trim() === '') return false;
        seen.add(item.name);
    }
    return seen.size === names.length;
}

/** 챔피언·아이템 모두 파싱한 이름 전체와 정확히 같은 집합이어야 통과. `items` 키는 아이템이 없는 패치에서도 `[]`로 있어야 한다. */
export function isClaudeOutput(championNames: string[], itemNames: string[]): (value: unknown) => value is ClaudeOutput {
    return (value): value is ClaudeOutput => isObject(value) && isDecisionList(value.champions, championNames) && isDecisionList(value.items, itemNames);
}

/** 목록(최신 먼저)에서 URL 경로가 패턴에 맞는 첫 항목. 목록에는 `2025.S1.2` 같은 다른 글도 섞여 있다. */
export function pickLatestPatch(list: PatchListItem[], pattern: string): PatchListItem {
    const matcher = new RegExp(pattern);
    const item = list.find((entry) => matcher.test(new URL(entry.url).pathname));
    if (!item) throw new Error('목록에서 롤 패치노트 글을 찾지 못했습니다');
    return item;
}

export async function runLolPatch(deps: LolPatchDeps): Promise<void> {
    const item = pickLatestPatch(parsePatchList(await deps.fetchText(deps.config.patchListUrl)), deps.config.patchUrlPattern);
    const article = parsePatchArticle(await deps.fetchText(item.url));
    const current = readData<LolPatchData>('lol-patch', deps.dataDir);
    if (current?.patch.version === article.version) return;
    if (article.champions.length === 0) throw new Error(`패치 ${article.version}에서 챔피언을 찾지 못했습니다(페이지 구조 변경?)`);

    const verdictsOf = (raws: RawChampion[]): Map<string, ChampionChange | null> =>
        new Map(raws.map((raw) => [raw.name, championVerdict(raw.changes.map((line) => lineDirection(line, deps.config)))]));
    const championVerdicts = verdictsOf(article.champions);
    const itemVerdicts = verdictsOf(article.items);
    const claudeInput = (raws: RawChampion[], verdicts: Map<string, ChampionChange | null>) =>
        raws.map((raw) => ({ name: raw.name, context: raw.context, changes: raw.changes, ruleVerdict: verdicts.get(raw.name) ?? null }));
    const championNames = article.champions.map((champion) => champion.name);
    const itemNames = article.items.map((entry) => entry.name);

    const previous = readData<LolPatchAttempts>('lol-patch-attempts', deps.dataDir);
    const attempts = previous?.version === article.version ? previous.attempts : 0;
    if (attempts >= deps.config.maxClaudeAttemptsPerVersion) {
        throw new Error(`Claude 시도 상한(${deps.config.maxClaudeAttemptsPerVersion}회) — 수동 재처리 필요`);
    }
    writeData<LolPatchAttempts>('lol-patch-attempts', { version: article.version, attempts: attempts + 1 }, deps.dataDir);
    const output = await deps.claude(
        JSON.stringify({ champions: claudeInput(article.champions, championVerdicts), items: claudeInput(article.items, itemVerdicts) }),
        isClaudeOutput(championNames, itemNames)
    );

    let keys: Pick<DdragonKeys, 'champions' | 'items'> = { champions: {}, items: {} };
    try {
        const found = await ddragonKeys(championNames, itemNames, deps.config.ddragonBaseUrl, deps.config.ddragonItemMapId, deps.fetchJson);
        for (const failure of found.failures) deps.log(`[lol-patch] Data Dragon 실패, 해당 아이콘 없이 저장: ${failure}`);
        keys = found;
    } catch (error) {
        deps.log(`[lol-patch] Data Dragon 실패, 아이콘 없이 저장: ${error instanceof Error ? error.message : String(error)}`);
    }

    const build = (
        raws: RawChampion[],
        verdicts: Map<string, ChampionChange | null>,
        decisions: ClaudeChange[],
        ids: Record<string, string>,
        label: string
    ): LolChangeEntry[] => {
        const decided = new Map(decisions.map((decision) => [decision.name, decision]));
        return raws.map((raw) => {
            const ruleVerdict = verdicts.get(raw.name) ?? null;
            const claude = decided.get(raw.name) as ClaudeChange;
            if (ruleVerdict !== null && ruleVerdict !== claude.change)
                deps.log(`[lol-patch] ${label}규칙 ${ruleVerdict} ≠ Claude ${claude.change}: ${raw.name}`);
            return {
                name: raw.name,
                key: ids[raw.name] ?? null,
                change: claude.change,
                decidedBy: ruleVerdict !== null && ruleVerdict === claude.change ? ('rule' as const) : ('llm' as const),
                summary: claude.summary.trim(),
                context: raw.context,
                changes: raw.changes.map((text) => ({ text, direction: lineDirection(text, deps.config) }))
            };
        });
    };
    const champions = build(article.champions, championVerdicts, output.champions, keys.champions, '');
    const items = build(article.items, itemVerdicts, output.items, keys.items, '아이템 ');
    const data: LolPatchData = {
        updatedAt: deps.now().toISOString(),
        patch: { version: article.version, title: article.title, url: item.url, publishedAt: article.publishedAt, champions, items }
    };
    // 현재 파일이 있을 때만(재처리로 지운 뒤에는 이전 파일을 그대로 둔다) 먼저 이전 자리로 옮긴다.
    if (current !== null) writeData('lol-patch-previous', current, deps.dataDir);
    writeData('lol-patch', data, deps.dataDir);
    if (items.length === 0) deps.log(`[lol-patch] ${article.version} 아이템 0개 — 아이템 절이 없거나 구조가 다릅니다(시즌 첫 패치 등), 챔피언만 저장`);
    deps.log(`[lol-patch] ${article.version} 저장: 챔피언 ${champions.length}명, 아이템 ${items.length}개`);
}

/** 운영 기본값으로 한 번 실행한다(작업 등록표용). */
export function lolPatchJob(): Promise<void> {
    return runLolPatch({
        config: loadLolConfig(),
        dataDir: getEnv().paths.data,
        now: () => new Date(),
        log: (message) => console.log(message),
        fetchText: (url) => fetchText(url),
        fetchJson: <T>(url: string) => fetchJson<T>(url),
        claude: (prompt, validate) => runClaudeJson('lol-patch', prompt, validate)
    });
}
