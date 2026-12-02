// 픽스처는 실제 페이지를 그대로 저장한 것이다(test/fixtures/lol, 수정 금지). 네트워크·Claude CLI는 모두 가짜로 바꾼다.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChampionVerdict, LolPatchAttempts, LolPatchData } from '../interfaces';
import { ddragonKeys } from '../modules/lol/ddragon';
import { parsePatchArticle, parsePatchList } from '../modules/lol/parse';
import { loadLolConfig } from '../modules/lol/rules';
import { isClaudeOutput, pickLatestPatch, runLolPatch, type ClaudeChange, type LolPatchDeps } from '../modules/collector/jobs/lol-patch';

const fixture = (name: string): string => readFileSync(resolve(__dirname, 'fixtures/lol', name), 'utf8');
const config = loadLolConfig();
const LIST_URL = config.patchListUrl;
const ARTICLE_URL = 'https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes';
const NOW = new Date('2026-12-01T12:00:00.000Z');
const NAMES = ['애니', '아지르', '바드', '이즈리얼', '갈리오', '나르', '크산테', '르블랑', '마스터 이', '멜', '신드라', '벨코즈', '바이'];
const ITEM_NAMES = ['벼락폭풍검'];
const ITEM_RULE: Record<string, ChampionVerdict | null> = { 벼락폭풍검: 'nerf' };
const RULE: Record<string, ChampionVerdict | null> = {
    애니: null,
    아지르: 'buff',
    바드: 'buff',
    이즈리얼: 'buff',
    갈리오: 'buff',
    나르: 'buff',
    크산테: null,
    르블랑: 'nerf',
    '마스터 이': 'nerf',
    멜: 'buff',
    신드라: null,
    벨코즈: 'buff',
    바이: 'buff'
};
const DDRAGON_VERSIONS = `${config.ddragonBaseUrl}/api/versions.json`;
const DDRAGON_CHAMPIONS = `${config.ddragonBaseUrl}/cdn/16.23.1/data/ko_KR/champion.json`;
const DDRAGON_ITEMS = `${config.ddragonBaseUrl}/cdn/16.23.1/data/ko_KR/item.json`;
const SR = config.ddragonItemMapId;

interface Calls {
    claude: { prompt: string }[];
    logs: string[];
}

describe('lol-patch 작업', () => {
    let dir: string;
    let calls: Calls;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'lol-patch-'));
        calls = { claude: [], logs: [] };
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    /** 규칙 판정을 그대로 따르고(규칙 null이면 adjust) 요약은 이름으로 만드는 가짜 Claude. 응답은 받은 검증기를 통과해야 한다. */
    function agree(override: Record<string, ClaudeChange['change']> = {}): { champions: ClaudeChange[]; items: ClaudeChange[] } {
        const decide = (name: string, rule: ChampionVerdict | null | undefined): ClaudeChange => ({
            name,
            change: override[name] ?? rule ?? 'adjust',
            summary: `${name} 요약이에요.`
        });
        return { champions: NAMES.map((name) => decide(name, RULE[name])), items: ITEM_NAMES.map((name) => decide(name, ITEM_RULE[name])) };
    }

    function deps(response: unknown, extra: Partial<LolPatchDeps> = {}): LolPatchDeps {
        return {
            config,
            dataDir: dir,
            now: () => NOW,
            log: (message) => calls.logs.push(message),
            fetchText: (url) => {
                if (url === LIST_URL) return Promise.resolve(fixture('list.html'));
                if (url === ARTICLE_URL) return Promise.resolve(fixture('patch-26-23.html'));
                return Promise.reject(new Error(`예상 밖 URL ${url}`));
            },
            fetchJson: <T>(url: string): Promise<T> => {
                if (url === DDRAGON_VERSIONS) return Promise.resolve(['16.23.1', '16.22.1'] as T);
                if (url === DDRAGON_CHAMPIONS) {
                    const data = Object.fromEntries(NAMES.map((name, index) => [`Id${index}`, { id: `Id${index}`, name }]));
                    return Promise.resolve({ data } as T);
                }
                if (url === DDRAGON_ITEMS) {
                    return Promise.resolve({ data: { 6699: { name: '벼락폭풍검', maps: { [SR]: true } } } } as T);
                }
                return Promise.reject(new Error(`예상 밖 URL ${url}`));
            },
            claude: <T>(prompt: string, validate: (value: unknown) => value is T): Promise<T> => {
                calls.claude.push({ prompt });
                if (!validate(response)) return Promise.reject(new Error('Claude 응답이 검증을 통과하지 못했습니다'));
                return Promise.resolve(response);
            },
            ...extra
        };
    }

    const stored = (): LolPatchData => JSON.parse(readFileSync(join(dir, 'lol-patch.json'), 'utf8')) as LolPatchData;

    it('새 패치면 계약 모양으로 저장하고, Claude에는 모든 챔피언과 규칙 판정을 보낸다', async () => {
        await runLolPatch(deps(agree()));

        const data = stored();
        expect(data.updatedAt).toBe(NOW.toISOString());
        expect(data.patch).toMatchObject({ version: '26.23', title: '리그 오브 레전드 26.23 패치 노트', url: ARTICLE_URL });
        expect(data.patch.publishedAt).toBe('2026-11-17T19:00:00.000Z');
        expect(data.patch.champions.map((c) => c.name)).toEqual(NAMES);
        for (const champion of data.patch.champions) {
            expect(Object.keys(champion).sort()).toEqual(['change', 'changes', 'context', 'decidedBy', 'key', 'name', 'summary']);
            expect(champion.summary).not.toBe('');
            expect(champion.changes.length).toBeGreaterThan(0);
            for (const line of champion.changes) expect(Object.keys(line).sort()).toEqual(['direction', 'text']);
        }
        const annie = data.patch.champions.find((c) => c.name === '애니');
        expect(annie?.changes.some((line) => line.direction === null)).toBe(true);
        expect(annie?.context).not.toBe('');

        expect(data.patch.items).toHaveLength(1);
        expect(data.patch.items?.[0]).toMatchObject({ name: '벼락폭풍검', key: '6699', change: 'nerf', decidedBy: 'rule', summary: '벼락폭풍검 요약이에요.' });
        expect(Object.keys(data.patch.items?.[0] ?? {}).sort()).toEqual(['change', 'changes', 'context', 'decidedBy', 'key', 'name', 'summary']);

        expect(calls.claude).toHaveLength(1);
        const sent = JSON.parse(calls.claude[0]?.prompt ?? '') as {
            champions: { name: string; context: string; changes: string[]; ruleVerdict: ChampionVerdict | null }[];
            items: { name: string; context: string; changes: string[]; ruleVerdict: ChampionVerdict | null }[];
        };
        expect(sent.items).toEqual([
            { name: '벼락폭풍검', context: data.patch.items?.[0]?.context, changes: data.patch.items?.[0]?.changes.map((l) => l.text), ruleVerdict: 'nerf' }
        ]);
        expect(sent.champions.map((c) => [c.name, c.ruleVerdict])).toEqual(NAMES.map((name) => [name, RULE[name]]));
        const sentAnnie = sent.champions.find((c) => c.name === '애니');
        expect(sentAnnie?.changes).toEqual(annie?.changes.map((line) => line.text));
        expect(sentAnnie?.context).toBe(annie?.context);
    });

    it('Claude가 규칙과 같으면 rule, 규칙이 null이거나 다르면 llm(불일치는 로그)', async () => {
        await runLolPatch(deps(agree({ 애니: 'nerf', 아지르: 'adjust', 크산테: 'buff' })));

        const by = new Map(stored().patch.champions.map((c) => [c.name, c]));
        expect(by.get('바드')).toMatchObject({ change: 'buff', decidedBy: 'rule' });
        expect(by.get('르블랑')).toMatchObject({ change: 'nerf', decidedBy: 'rule' });
        expect(by.get('아지르')).toMatchObject({ change: 'adjust', decidedBy: 'llm' });
        expect(by.get('애니')).toMatchObject({ change: 'nerf', decidedBy: 'llm' });
        expect(by.get('크산테')).toMatchObject({ change: 'buff', decidedBy: 'llm' });
        expect(by.get('신드라')).toMatchObject({ change: 'adjust', decidedBy: 'llm' });
        expect(calls.logs).toContain('[lol-patch] 규칙 buff ≠ Claude adjust: 아지르');
        expect(calls.logs.filter((line) => line.includes('≠'))).toHaveLength(1);
    });

    it('아이템도 같은 규칙으로 decidedBy를 정하고, 불일치 로그는 아이템 접두어가 붙는다', async () => {
        await runLolPatch(deps(agree({ 벼락폭풍검: 'adjust' })));
        expect(stored().patch.items?.[0]).toMatchObject({ change: 'adjust', decidedBy: 'llm' });
        expect(calls.logs).toContain('[lol-patch] 아이템 규칙 nerf ≠ Claude adjust: 벼락폭풍검');
    });

    it('26.22(아이템 2개·줄 3개): 입력·저장 모두 아이템 단위, Claude는 한 번만 부른다', async () => {
        const article = parsePatchArticle(fixture('patch-26-22.html'));
        expect(article.items.map((i) => i.name)).toEqual(['도란의 활', '지배자의 피갑옷']);
        const response = {
            champions: article.champions.map((c) => ({ name: c.name, change: 'adjust', summary: `${c.name} 요약이에요.` })),
            items: [
                { name: '도란의 활', change: 'nerf', summary: '공격력이 줄어요.' },
                { name: '지배자의 피갑옷', change: 'adjust', summary: '효과가 조정돼요.' }
            ]
        };
        await runLolPatch(deps(response, { fetchText: (url) => Promise.resolve(url === LIST_URL ? fixture('list.html') : fixture('patch-26-22.html')) }));
        const items = stored().patch.items ?? [];
        expect(items.map((i) => [i.name, i.change, i.decidedBy])).toEqual([
            ['도란의 활', 'nerf', 'rule'],
            ['지배자의 피갑옷', 'adjust', 'llm']
        ]);
        expect(items[1]?.changes).toHaveLength(2);
        expect(calls.claude).toHaveLength(1);
        const sent = JSON.parse(calls.claude[0]?.prompt ?? '') as { items: { name: string; ruleVerdict: string | null }[] };
        expect(sent.items.map((i) => [i.name, i.ruleVerdict])).toEqual([
            ['도란의 활', 'nerf'],
            ['지배자의 피갑옷', null]
        ]);
    });

    it('아이템이 0개인 패치는 items: []로 저장하고 Claude도 items: []를 돌려줘야 한다', async () => {
        const noItems = fixture('patch-26-23.html').replace(/patch-items/g, 'x-items');
        const fetchText = (url: string): Promise<string> => Promise.resolve(url === LIST_URL ? fixture('list.html') : noItems);
        await runLolPatch(deps({ ...agree(), items: [] }, { fetchText }));
        expect(stored().patch.items).toEqual([]);
        expect(JSON.parse(calls.claude[0]?.prompt ?? '')).toMatchObject({ items: [] });

        rmSync(join(dir, 'lol-patch.json'));
        rmSync(join(dir, 'lol-patch-attempts.json'));
        await expect(runLolPatch(deps({ champions: agree().champions }, { fetchText }))).rejects.toThrow(/검증/);
        expect(existsSync(join(dir, 'lol-patch.json'))).toBe(false);
    });

    it('Data Dragon 이름으로 key를 붙이고, 못 맞춘 이름은 null', async () => {
        const fetchJson = deps(agree()).fetchJson;
        await runLolPatch(
            deps(agree(), {
                fetchJson: async <T>(url: string): Promise<T> => {
                    if (url !== DDRAGON_CHAMPIONS) return fetchJson<T>(url);
                    return { data: { Annie: { id: 'Annie', name: '애니' }, MasterYi: { id: 'MasterYi', name: '마스터 이' } } } as T;
                }
            })
        );
        const by = new Map(stored().patch.champions.map((c) => [c.name, c.key]));
        expect(by.get('애니')).toBe('Annie');
        expect(by.get('마스터 이')).toBe('MasterYi');
        expect(by.get('멜')).toBeNull();
    });

    it('아이템 key: 이름이 맞으면 아이템 id, 못 맞추면 null', async () => {
        const fetchJson = deps(agree()).fetchJson;
        await runLolPatch(
            deps(agree(), {
                fetchJson: async <T>(url: string): Promise<T> => (url === DDRAGON_ITEMS ? ({ data: {} } as T) : fetchJson<T>(url))
            })
        );
        expect(stored().patch.items?.[0]?.key).toBeNull();
    });

    it('Data Dragon이 실패해도 key:null로 저장한다', async () => {
        await runLolPatch(deps(agree(), { fetchJson: () => Promise.reject(new Error('HTTP 503')) }));
        const champions = stored().patch.champions;
        expect(champions).toHaveLength(NAMES.length);
        expect(champions.every((c) => c.key === null)).toBe(true);
        expect(stored().patch.items?.every((i) => i.key === null)).toBe(true);
        expect(calls.logs.some((line) => line.includes('Data Dragon'))).toBe(true);
    });

    it('item.json만 실패하면 챔피언 key는 남고 아이템 key만 null', async () => {
        const fetchJson = deps(agree()).fetchJson;
        await runLolPatch(
            deps(agree(), {
                fetchJson: async <T>(url: string): Promise<T> => {
                    if (url === DDRAGON_ITEMS) throw new Error('HTTP 404');
                    if (url !== DDRAGON_CHAMPIONS) return fetchJson<T>(url);
                    return { data: { Annie: { id: 'Annie', name: '애니' } } } as T;
                }
            })
        );
        expect(new Map(stored().patch.champions.map((c) => [c.name, c.key])).get('애니')).toBe('Annie');
        expect(stored().patch.items?.every((i) => i.key === null)).toBe(true);
        expect(calls.logs.some((line) => line.includes('item.json'))).toBe(true);
    });

    it('아이템이 0개인 패치(26.1)도 정상 저장하고 경고 한 줄을 남긴다', async () => {
        const names = parsePatchArticle(fixture('patch-26-1.html')).champions.map((c) => c.name);
        const response = { champions: names.map((name) => ({ name, change: 'adjust', summary: `${name} 요약이에요.` })), items: [] };
        await runLolPatch(
            deps(response, {
                fetchText: (url) => Promise.resolve(url === LIST_URL ? fixture('list.html') : fixture('patch-26-1.html')),
                fetchJson: () => Promise.reject(new Error('HTTP 404'))
            })
        );
        expect(stored().patch.items).toEqual([]);
        expect(stored().patch.champions).toHaveLength(names.length);
        expect(calls.logs.filter((line) => line.includes('아이템 0개 —'))).toHaveLength(1);
    });

    it('저장된 version이 같으면 Claude도 쓰기도 하지 않는다', async () => {
        const previous = { updatedAt: '2026-11-30T00:00:00.000Z', patch: { version: '26.23', title: 't', url: 'u', publishedAt: 'p', champions: [] } };
        writeFileSync(join(dir, 'lol-patch.json'), JSON.stringify(previous));
        const before = readFileSync(join(dir, 'lol-patch.json'), 'utf8');

        await runLolPatch(deps(agree()));

        expect(calls.claude).toHaveLength(0);
        expect(readFileSync(join(dir, 'lol-patch.json'), 'utf8')).toBe(before);
    });

    it('저장된 version이 다르면 새로 처리해 교체한다', async () => {
        const previous = { updatedAt: '2026-11-01T00:00:00.000Z', patch: { version: '26.22', title: 't', url: 'u', publishedAt: 'p', champions: [] } };
        writeFileSync(join(dir, 'lol-patch.json'), JSON.stringify(previous));
        await runLolPatch(deps(agree()));
        expect(stored().patch.version).toBe('26.23');
        expect(calls.claude).toHaveLength(1);
    });

    describe('이전 패치 보관', () => {
        const old = (version: string): string =>
            JSON.stringify({ updatedAt: '2026-11-01T00:00:00.000Z', patch: { version, title: 't', url: 'u', publishedAt: 'p', champions: [] } });
        const read = (name: string): string => readFileSync(join(dir, name), 'utf8');

        it('새 버전이면 기존 현재 파일을 이전 파일로 옮기고 새 것을 현재로 쓴다', async () => {
            writeFileSync(join(dir, 'lol-patch.json'), old('26.22'));
            await runLolPatch(deps(agree()));
            expect(JSON.parse(read('lol-patch-previous.json'))).toEqual(JSON.parse(old('26.22')));
            expect(stored().patch.version).toBe('26.23');
        });

        it('현재 파일이 없으면(재처리) 이전 파일을 건드리지 않는다', async () => {
            writeFileSync(join(dir, 'lol-patch-previous.json'), old('26.21'));
            await runLolPatch(deps(agree()));
            expect(read('lol-patch-previous.json')).toBe(old('26.21'));
            expect(stored().patch.version).toBe('26.23');
        });

        it('현재 파일이 없고 이전 파일도 없으면 이전 파일을 만들지 않는다', async () => {
            await runLolPatch(deps(agree()));
            expect(existsSync(join(dir, 'lol-patch-previous.json'))).toBe(false);
        });

        it('같은 버전이면 둘 다 그대로', async () => {
            writeFileSync(join(dir, 'lol-patch.json'), old('26.23'));
            writeFileSync(join(dir, 'lol-patch-previous.json'), old('26.22'));
            await runLolPatch(deps(agree()));
            expect(read('lol-patch.json')).toBe(old('26.23'));
            expect(read('lol-patch-previous.json')).toBe(old('26.22'));
            expect(calls.claude).toHaveLength(0);
        });

        it.each([
            ['검증 거부', (): Partial<LolPatchDeps> => ({ claude: () => Promise.reject(new Error('Claude 응답이 검증을 통과하지 못했습니다')) })],
            [
                '챔피언 0명',
                (): Partial<LolPatchDeps> => ({
                    fetchText: (url) =>
                        Promise.resolve(url === LIST_URL ? fixture('list.html') : fixture('patch-26-23.html').replace(/patch-change-block/g, 'x-block'))
                })
            ]
        ])('실패(%s)하면 현재·이전 파일 모두 그대로', async (_name, extra) => {
            writeFileSync(join(dir, 'lol-patch.json'), old('26.22'));
            writeFileSync(join(dir, 'lol-patch-previous.json'), old('26.21'));
            await expect(runLolPatch(deps(agree(), extra()))).rejects.toThrow();
            expect(read('lol-patch.json')).toBe(old('26.22'));
            expect(read('lol-patch-previous.json')).toBe(old('26.21'));
        });
    });

    describe('Claude 시도 상한', () => {
        const MAX = config.maxClaudeAttemptsPerVersion;
        const attemptsFile = (): LolPatchAttempts => JSON.parse(readFileSync(join(dir, 'lol-patch-attempts.json'), 'utf8')) as LolPatchAttempts;
        const failing = { claude: () => Promise.reject(new Error('Claude 응답이 JSON이 아닙니다')) };

        it('Claude가 실패하면 시도 횟수가 오른다(호출 전에 기록)', async () => {
            await expect(runLolPatch(deps(agree(), failing))).rejects.toThrow(/JSON/);
            expect(attemptsFile()).toEqual({ version: '26.23', attempts: 1 });
            await expect(runLolPatch(deps(agree(), failing))).rejects.toThrow(/JSON/);
            expect(attemptsFile()).toEqual({ version: '26.23', attempts: 2 });
        });

        it('상한에 닿으면 Claude를 부르지 않고 던진다', async () => {
            writeFileSync(join(dir, 'lol-patch-attempts.json'), JSON.stringify({ version: '26.23', attempts: MAX }));
            await expect(runLolPatch(deps(agree()))).rejects.toThrow(`Claude 시도 상한(${MAX}회) — 수동 재처리 필요`);
            expect(calls.claude).toHaveLength(0);
            expect(existsSync(join(dir, 'lol-patch.json'))).toBe(false);
            expect(attemptsFile().attempts).toBe(MAX);
        });

        it('상한까지 실패한 뒤 다음 실행은 Claude 없이 던진다', async () => {
            for (let i = 0; i < MAX; i++) await expect(runLolPatch(deps(agree(), failing))).rejects.toThrow(/JSON/);
            await expect(runLolPatch(deps(agree()))).rejects.toThrow(/시도 상한/);
            expect(calls.claude).toHaveLength(0);
        });

        it('다른 버전이면 횟수를 새로 센다', async () => {
            writeFileSync(join(dir, 'lol-patch-attempts.json'), JSON.stringify({ version: '26.22', attempts: MAX }));
            await runLolPatch(deps(agree()));
            expect(calls.claude).toHaveLength(1);
            expect(attemptsFile()).toEqual({ version: '26.23', attempts: 1 });
        });

        it('성공 경로는 그대로 저장한다', async () => {
            await runLolPatch(deps(agree()));
            expect(stored().patch.version).toBe('26.23');
        });

        it('저장된 버전과 같아 일찍 끝나면 횟수를 건드리지 않는다', async () => {
            writeFileSync(
                join(dir, 'lol-patch.json'),
                JSON.stringify({ updatedAt: 'u', patch: { version: '26.23', title: 't', url: 'u', publishedAt: 'p', champions: [] } })
            );
            writeFileSync(join(dir, 'lol-patch-attempts.json'), JSON.stringify({ version: '26.23', attempts: MAX }));
            await runLolPatch(deps(agree()));
            expect(calls.claude).toHaveLength(0);
            expect(attemptsFile()).toEqual({ version: '26.23', attempts: MAX });
        });
    });

    describe('실패하면 던지고 쓰지 않는다', () => {
        const previous = JSON.stringify({
            updatedAt: '2026-11-01T00:00:00.000Z',
            patch: { version: '26.22', title: 't', url: 'u', publishedAt: 'p', champions: [] }
        });

        async function expectNothingWritten(run: Promise<void>, message: RegExp): Promise<void> {
            await expect(run).rejects.toThrow(message);
            expect(readFileSync(join(dir, 'lol-patch.json'), 'utf8')).toBe(previous);
        }

        beforeEach(() => writeFileSync(join(dir, 'lol-patch.json'), previous));

        it('챔피언이 0명(구조 변경)', async () => {
            const noChampions = fixture('patch-26-23.html').replace(/patch-change-block/g, 'x-block');
            await expectNothingWritten(
                runLolPatch(deps(agree(), { fetchText: (url) => Promise.resolve(url === LIST_URL ? fixture('list.html') : noChampions) })),
                /챔피언/
            );
            expect(calls.claude).toHaveLength(0);
        });

        it('목록에 패치노트가 없다', async () => {
            await expectNothingWritten(
                runLolPatch(deps(agree(), { fetchText: () => Promise.resolve(fixture('list.html').replace(/patch-\d+-\d+-notes/g, 'other')) })),
                /패치/
            );
        });

        it('Claude 응답에 모르는 챔피언', async () => {
            const response = agree();
            await expectNothingWritten(
                runLolPatch(deps({ ...response, champions: [...response.champions.slice(1), { name: '없는이', change: 'buff', summary: 's' }] })),
                /검증/
            );
        });

        it('Claude 응답에 빠진 챔피언', async () => {
            const response = agree();
            await expectNothingWritten(runLolPatch(deps({ ...response, champions: response.champions.slice(1) })), /검증/);
        });

        it.each([
            ['빠진 아이템', (only: ClaudeChange) => [{ ...only, name: only.name }].slice(1)],
            ['모르는 아이템', (only: ClaudeChange) => [{ ...only, name: '없는템' }]],
            ['중복 아이템', (only: ClaudeChange) => [only, only]]
        ])('Claude 응답의 아이템: %s', async (_name, make) => {
            const response = agree();
            await expectNothingWritten(runLolPatch(deps({ ...response, items: make(response.items[0] as ClaudeChange) })), /검증/);
        });

        it('Claude 응답에 items 키가 없다', async () => {
            await expectNothingWritten(runLolPatch(deps({ champions: agree().champions })), /검증/);
        });

        it('아이템의 허용 밖 change·빈 요약', async () => {
            const response = agree();
            const only = response.items[0] as ClaudeChange;
            await expectNothingWritten(runLolPatch(deps({ ...response, items: [{ ...only, change: 'neutral' }] })), /검증/);
            await expectNothingWritten(runLolPatch(deps({ ...response, items: [{ ...only, summary: ' ' }] })), /검증/);
        });

        it('허용 밖 change', async () => {
            const response = agree();
            await expectNothingWritten(
                runLolPatch(deps({ ...response, champions: response.champions.map((c, i) => (i === 0 ? { ...c, change: 'neutral' } : c)) })),
                /검증/
            );
        });

        it('Claude CLI 실패·깨진 JSON', async () => {
            await expectNothingWritten(runLolPatch(deps(agree(), { claude: () => Promise.reject(new Error('Claude 응답이 JSON이 아닙니다')) })), /JSON/);
        });

        it('저장 파일이 없었으면 만들지도 않는다', async () => {
            rmSync(join(dir, 'lol-patch.json'));
            await expect(runLolPatch(deps({ champions: [], items: [] }))).rejects.toThrow();
            expect(existsSync(join(dir, 'lol-patch.json'))).toBe(false);
        });
    });
});

describe('isClaudeOutput (검증기)', () => {
    const valid = (name: string): ClaudeChange => ({ name, change: 'buff', summary: '요약이에요.' });
    const check = (value: unknown): boolean => isClaudeOutput(['가', '나'], ['템'])(value);
    const ok = { champions: [valid('가'), valid('나')], items: [valid('템')] };

    it('통과', () => expect(check(ok)).toBe(true));
    it('순서가 달라도 통과', () => expect(check({ ...ok, champions: [valid('나'), valid('가')] })).toBe(true));
    it('아이템이 없는 패치는 items: []만 통과', () => {
        expect(isClaudeOutput(['가'], [])({ champions: [valid('가')], items: [] })).toBe(true);
        expect(isClaudeOutput(['가'], [])({ champions: [valid('가')] })).toBe(false);
        expect(isClaudeOutput(['가'], [])({ champions: [valid('가')], items: [valid('템')] })).toBe(false);
    });
    it.each([
        ['객체가 아님', 'x'],
        ['null', null],
        ['champions가 배열이 아님', { ...ok, champions: {} }],
        ['빠진 챔피언', { ...ok, champions: [valid('가')] }],
        ['모르는 챔피언', { ...ok, champions: [valid('가'), valid('다')] }],
        ['중복 챔피언', { ...ok, champions: [valid('가'), valid('가')] }],
        ['허용 밖 change', { ...ok, champions: [valid('가'), { ...valid('나'), change: 'neutral' }] }],
        ['빈 요약', { ...ok, champions: [valid('가'), { ...valid('나'), summary: '  ' }] }],
        ['문자열이 아닌 요약', { ...ok, champions: [valid('가'), { ...valid('나'), summary: 3 }] }],
        ['챔피언이 객체가 아님', { ...ok, champions: [valid('가'), 'x'] }],
        ['items 키 없음', { champions: ok.champions }],
        ['items가 배열이 아님', { ...ok, items: {} }],
        ['빠진 아이템', { ...ok, items: [] }],
        ['모르는 아이템', { ...ok, items: [valid('없는템')] }],
        ['중복 아이템', { ...ok, items: [valid('템'), valid('템')] }],
        ['아이템 허용 밖 change', { ...ok, items: [{ ...valid('템'), change: 'neutral' }] }],
        ['아이템 빈 요약', { ...ok, items: [{ ...valid('템'), summary: '' }] }],
        ['챔피언 이름이 아이템 칸에', { ...ok, items: [valid('가')] }]
    ])('거부: %s', (_name, value) => expect(check(value)).toBe(false));
});

describe('pickLatestPatch (목록 필터)', () => {
    const list = parsePatchList(fixture('list.html'));

    it('실제 목록에서 최신 롤 패치 글(26.23)을 고른다', () => {
        expect(pickLatestPatch(list, config.patchUrlPattern).url).toBe(ARTICLE_URL);
    });

    it('롤 패치가 아닌 항목(2025.S1.2 등)은 건너뛴다', () => {
        const s1 = list.filter((item) => item.title.includes('S1'));
        expect(s1.length).toBeGreaterThan(0);
        expect(() => pickLatestPatch(s1, config.patchUrlPattern)).toThrow(/패치/);
        const mixed = [...s1, ...list.slice(2)];
        expect(pickLatestPatch(mixed, config.patchUrlPattern).title).toBe('26.21 패치 노트');
    });

    it('TFT 패치 글(teamfight-tactics-patch-16-1-notes)은 고르지 않는다', () => {
        const tft = {
            title: '전략적 팀 전투 패치 16.1 노트',
            url: 'https://www.leagueoflegends.com/ko-kr/news/game-updates/teamfight-tactics-patch-16-1-notes',
            publishedAt: '2026-01-01T00:00:00.000Z'
        };
        expect(new RegExp(config.patchUrlPattern).test(new URL(tft.url).pathname)).toBe(false);
        expect(() => pickLatestPatch([tft], config.patchUrlPattern)).toThrow(/패치/);
        expect(pickLatestPatch([tft, ...list], config.patchUrlPattern).url).toBe(ARTICLE_URL);
    });

    it('시즌 첫 패치(26.1, patch-26-1-notes)와 이전 해 25.x 글을 잡고, 2025.S1.x·13.1B 같은 비정형 글은 건너뛴다(2026-12-02 목록 기준)', () => {
        const matcher = new RegExp(config.patchUrlPattern);
        const picked = (item: { url: string }): boolean => matcher.test(new URL(item.url).pathname);
        const season = list.find((item) => item.title === '26.1 패치 노트');
        expect(season?.url).toBe('https://www.leagueoflegends.com/ko-kr/news/game-updates/patch-26-1-notes');
        expect(season && picked(season)).toBe(true);
        expect(pickLatestPatch(list.slice(list.indexOf(season as (typeof list)[number])), config.patchUrlPattern).title).toBe('26.1 패치 노트');
        expect(list.filter((item) => /^(?:\[#\d+\] |#\d+ )?(?:25|26)\.\d+ /.test(item.title)).every(picked)).toBe(true);
        expect(list.filter((item) => !picked(item)).map((item) => item.title.replace(/^(?:\[#\d+\] |#\d+ )/, ''))).toEqual([
            '2025.S1.3 패치 노트',
            '2025.S1.2 패치노트',
            '2025.S1.1 패치노트 (수정)',
            '13.1B 패치노트 (수정)',
            '10.17 패치 노트',
            '9.24B 패치 노트',
            '9.23 패치 노트(수정)',
            '9.18 패치 노트(수정)',
            '9.2 패치 노트',
            '9.1 패치 노트'
        ]);
    });

    it('목록에 없는 26.24는 아직 안 잡힌다(나오면 목록 맨 앞에서 잡힘: 두 주소 형태 모두 패턴에 맞음)', () => {
        expect(list.some((item) => item.title.includes('26.24'))).toBe(false);
        const matcher = new RegExp(config.patchUrlPattern);
        expect(matcher.test('/ko-kr/news/game-updates/league-of-legends-patch-26-24-notes')).toBe(true);
        expect(matcher.test('/ko-kr/news/game-updates/patch-26-24-notes/')).toBe(true);
    });
});

describe('ddragonKeys (Data Dragon)', () => {
    const fake = <T>(url: string): Promise<T> => {
        if (url === 'https://dd.test/api/versions.json') return Promise.resolve(['1.2.3', '1.2.2'] as T);
        if (url === 'https://dd.test/cdn/1.2.3/data/ko_KR/champion.json') {
            return Promise.resolve({ data: { MasterYi: { id: 'MasterYi', name: '마스터 이' }, KSante: { id: 'KSante', name: '크산테' } } } as T);
        }
        if (url === 'https://dd.test/cdn/1.2.3/data/ko_KR/item.json') {
            return Promise.resolve({
                data: {
                    447111: { name: '지배자의 피갑옷', maps: { '11': false, '30': true } },
                    2501: { name: '지배자의 피갑옷', maps: { '11': true } },
                    1086: { name: '도란의 활', maps: { '11': true } },
                    9999: { name: '아레나 전용', maps: { '11': false } }
                }
            } as T);
        }
        return Promise.reject(new Error(`예상 밖 URL ${url}`));
    };

    it('최신 버전의 한국어 이름 → id, 없는 이름은 빠진다', async () => {
        const keys = await ddragonKeys(['마스터 이', '크산테', '없는이'], [], 'https://dd.test', '11', fake);
        expect(keys).toEqual({ champions: { '마스터 이': 'MasterYi', 크산테: 'KSante' }, items: {}, failures: [] });
    });

    it('아이템은 이름이 정확히 같은 것만, 같은 이름이면 소환사의 협곡에서 쓰이는 id를 고른다', async () => {
        const keys = await ddragonKeys([], ['지배자의 피갑옷', '도란의 활', '아레나 전용', '없는템', '도란의 활 '], 'https://dd.test', '11', fake);
        expect(keys.items).toEqual({ '지배자의 피갑옷': '2501', '도란의 활': '1086' });
    });

    it('versions.json이 실패하면 던진다', async () => {
        await expect(ddragonKeys(['크산테'], [], 'https://dd.test', '11', () => Promise.reject(new Error('HTTP 500')))).rejects.toThrow('HTTP 500');
    });

    it('item.json만 실패하면 챔피언 키는 남고 아이템은 비며, 반대도 같다', async () => {
        const itemFails = <T>(url: string): Promise<T> => (url.endsWith('item.json') ? Promise.reject(new Error('HTTP 404')) : fake<T>(url));
        const a = await ddragonKeys(['크산테'], ['도란의 활'], 'https://dd.test', '11', itemFails);
        expect(a.champions).toEqual({ 크산테: 'KSante' });
        expect(a.items).toEqual({});
        expect(a.failures).toEqual(['item.json: HTTP 404']);
        const championFails = <T>(url: string): Promise<T> => (url.endsWith('champion.json') ? Promise.reject(new Error('HTTP 503')) : fake<T>(url));
        const b = await ddragonKeys(['크산테'], ['도란의 활'], 'https://dd.test', '11', championFails);
        expect(b.champions).toEqual({});
        expect(b.items).toEqual({ '도란의 활': '1086' });
        expect(b.failures).toEqual(['champion.json: HTTP 503']);
    });
});
