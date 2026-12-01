import type { ChampionChange, LolConfig, LolPatchAttempts, LolPatchData, PatchListItem } from '../../../interfaces';
import { getEnv, isObject } from '../../env';
import { championKeys } from '../../lol/ddragon';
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

/** 파싱한 챔피언 이름 전체와 정확히 같은 집합(빠짐·모름·중복 없음)이고 change가 허용 값이며 요약이 비어 있지 않을 때만 통과. */
export function isClaudeOutput(names: string[]): (value: unknown) => value is ClaudeOutput {
    return (value): value is ClaudeOutput => {
        if (!isObject(value) || !Array.isArray(value.champions)) return false;
        const seen = new Set<string>();
        for (const item of value.champions as unknown[]) {
            if (!isObject(item) || typeof item.name !== 'string' || !names.includes(item.name) || seen.has(item.name)) return false;
            if (typeof item.change !== 'string' || !CHANGES.includes(item.change)) return false;
            if (typeof item.summary !== 'string' || item.summary.trim() === '') return false;
            seen.add(item.name);
        }
        return seen.size === names.length;
    };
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
    if (readData<LolPatchData>('lol-patch', deps.dataDir)?.patch.version === article.version) return;
    if (article.champions.length === 0) throw new Error(`패치 ${article.version}에서 챔피언을 찾지 못했습니다(페이지 구조 변경?)`);

    const names = article.champions.map((champion) => champion.name);
    const verdicts = new Map(
        article.champions.map((champion) => [champion.name, championVerdict(champion.changes.map((line) => lineDirection(line, deps.config)))])
    );
    const input = article.champions.map((champion) => ({
        name: champion.name,
        context: champion.context,
        changes: champion.changes,
        ruleVerdict: verdicts.get(champion.name) ?? null
    }));
    const previous = readData<LolPatchAttempts>('lol-patch-attempts', deps.dataDir);
    const attempts = previous?.version === article.version ? previous.attempts : 0;
    if (attempts >= deps.config.maxClaudeAttemptsPerVersion) {
        throw new Error(`Claude 시도 상한(${deps.config.maxClaudeAttemptsPerVersion}회) — 수동 재처리 필요`);
    }
    writeData<LolPatchAttempts>('lol-patch-attempts', { version: article.version, attempts: attempts + 1 }, deps.dataDir);
    const output = await deps.claude(JSON.stringify({ champions: input }), isClaudeOutput(names));
    const decided = new Map(output.champions.map((champion) => [champion.name, champion]));

    let keys: Record<string, string> = {};
    try {
        keys = await championKeys(names, deps.config.ddragonBaseUrl, deps.fetchJson);
    } catch (error) {
        deps.log(`[lol-patch] Data Dragon 실패, 아이콘 없이 저장: ${error instanceof Error ? error.message : String(error)}`);
    }

    const champions = article.champions.map((champion) => {
        const ruleVerdict = verdicts.get(champion.name) ?? null;
        const claude = decided.get(champion.name) as ClaudeChange;
        if (ruleVerdict !== null && ruleVerdict !== claude.change) deps.log(`[lol-patch] 규칙 ${ruleVerdict} ≠ Claude ${claude.change}: ${champion.name}`);
        return {
            name: champion.name,
            key: keys[champion.name] ?? null,
            change: claude.change,
            decidedBy: ruleVerdict !== null && ruleVerdict === claude.change ? ('rule' as const) : ('llm' as const),
            summary: claude.summary.trim(),
            context: champion.context,
            changes: champion.changes.map((text) => ({ text, direction: lineDirection(text, deps.config) }))
        };
    });
    const data: LolPatchData = {
        updatedAt: deps.now().toISOString(),
        patch: { version: article.version, title: article.title, url: item.url, publishedAt: article.publishedAt, champions }
    };
    writeData('lol-patch', data, deps.dataDir);
    deps.log(`[lol-patch] ${article.version} 저장: 챔피언 ${champions.length}명`);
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
