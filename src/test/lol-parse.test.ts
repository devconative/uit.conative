// 픽스처는 2026-12-01에 https://www.leagueoflegends.com/ko-kr/ 의 실제 페이지를 받아 그대로 저장한 것이다(수정 금지).
// patch-26-1.html(2026 시즌 첫 패치, 2026-01-07 공개)은 2026-12-02에 같은 방식으로 받았다. 26.24는 그날까지 목록에 없고(글 주소 404) 받지 못했다.
// 갱신 방법은 docs/reference.md의 "LoL 파서 픽스처 갱신" 절.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChampionVerdict, RawChampion } from '../interfaces';
import { championVerdict, lineDirection } from '../modules/lol/direction';
import { parsePatchArticle, parsePatchList } from '../modules/lol/parse';
import { loadLolRules } from '../modules/lol/rules';

const fixture = (name: string): string => readFileSync(resolve(__dirname, 'fixtures/lol', name), 'utf8');
const rules = loadLolRules();
const itemVerdicts = (items: RawChampion[]): Record<string, ChampionVerdict | null> =>
    Object.fromEntries(items.map((item) => [item.name, championVerdict(item.changes.map((line) => lineDirection(line, rules)))]));

describe('parsePatchList', () => {
    const list = parsePatchList(fixture('list.html'));

    it('최신 먼저, 절대 URL', () => {
        expect(list[0]?.title).toBe('리그 오브 레전드 26.23 패치 노트');
        expect(list[0]?.publishedAt).toBe('2026-11-17T19:00:00.000Z');
        expect(list[1]?.title).toBe('리그 오브 레전드 26.22 패치 노트');
        const url = new URL(list[0]?.url ?? '');
        expect(url.origin).toBe('https://www.leagueoflegends.com');
        expect(url.pathname).toBe('/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes');
        expect(list.every((item) => new URL(item.url).pathname.startsWith('/ko-kr/news/game-updates/'))).toBe(true);
    });

    it('카드가 없으면 실패', () => {
        expect(() => parsePatchList('<html></html>')).toThrow(/__NEXT_DATA__/);
    });
});

describe('parsePatchArticle 26.23', () => {
    const article = parsePatchArticle(fixture('patch-26-23.html'));

    it('버전·제목·공개 시각', () => {
        expect(article.version).toBe('26.23');
        expect(article.title).toBe('리그 오브 레전드 26.23 패치 노트');
        expect(article.publishedAt).toBe('2026-11-17T19:00:00.000Z');
    });

    it('챔피언 13명(아이템 블록 제외)과 변경 25줄', () => {
        expect(article.champions.map((c) => c.name)).toEqual([
            '애니',
            '아지르',
            '바드',
            '이즈리얼',
            '갈리오',
            '나르',
            '크산테',
            '르블랑',
            '마스터 이',
            '멜',
            '신드라',
            '벨코즈',
            '바이'
        ]);
        expect(article.champions.flatMap((c) => c.changes)).toHaveLength(25);
        expect(article.champions[0]?.changes).toHaveLength(3);
        expect(article.champions[0]?.context).toContain('애니');
        expect(article.champions[0]?.changes[0]).toContain('⇒');
    });

    it('방향 규칙 결과가 사람이 읽은 방향과 맞는다(정확도 기준)', () => {
        const verdicts = Object.fromEntries(article.champions.map((c) => [c.name, championVerdict(c.changes.map((line) => lineDirection(line, rules)))]));
        expect(verdicts).toEqual({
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
        });
    });

    it('코드가 판정 못 하는 줄은 25줄 중 4줄(애니 계수 신설, 크산테 값 개수 변경, 크산테 증가 라벨, 신드라 값 개수 변경)', () => {
        const undecided = article.champions.flatMap((c) =>
            c.changes.filter((line) => lineDirection(line, rules) === null).map((line) => [c.name, line.split(':')[0]])
        );
        expect(undecided).toEqual([
            ['애니', '티버 체력'],
            ['크산테', '마나 소모량'],
            ['크산테', '총공세 상태 충전 시간 비례 피해량 증가'],
            ['신드라', '재사용 대기시간']
        ]);
    });
});

// 아이템 절(#patch-items)은 원문을 읽어 정했다. 26.23: 벼락폭풍검 1개·1줄(추가 피해량 [9%||7%] ⇒ [8%||6%], 하향 → nerf).
describe('parsePatchArticle 26.23 아이템', () => {
    const { items } = parsePatchArticle(fixture('patch-26-23.html'));

    it('아이템 1개와 변경 1줄', () => {
        expect(items.map((item) => item.name)).toEqual(['벼락폭풍검']);
        expect(items.flatMap((item) => item.changes)).toHaveLength(1);
        expect(items[0]?.context).toContain('발동 피해량을 하향했습니다');
        expect(items[0]?.changes[0]).toBe('추가 피해량: 대상 현재 체력의 [9% || 7%] ⇒ 대상 현재 체력의 [8% || 6%]');
    });

    it('규칙 판정이 손으로 읽은 방향과 같다', () => {
        expect(itemVerdicts(items)).toEqual({ 벼락폭풍검: 'nerf' });
    });
});

// 26.22: 한 블록에 아이템 둘(도란의 활, 지배자의 피갑옷). 지배자의 피갑옷의 응징 줄은 목록(li) 밖 단락(p)이라 단락도 모은다.
describe('parsePatchArticle 26.22 아이템', () => {
    const { items } = parsePatchArticle(fixture('patch-26-22.html'));

    it('한 블록 안의 아이템 둘을 나누고 li·⇒ 단락을 모두 모은다', () => {
        expect(items.map((item) => item.name)).toEqual(['도란의 활', '지배자의 피갑옷']);
        expect(items.flatMap((item) => item.changes)).toHaveLength(3);
        expect(items[0]?.changes).toEqual(['공격력: 8 ⇒ 7']);
        expect(items[1]?.changes).toEqual(['공격력: 30 ⇒ 40', '응징: 잃은 체력에 따라 총공격력 +0~12% ⇒ 잃은 체력에 따라 총공격력 +0~10%']);
        expect(items[0]?.context).toContain('소폭 하향');
        expect(items[1]?.context).toContain('상향이 되도록');
    });

    it('규칙 판정: 도란의 활 하향, 지배자의 피갑옷은 상향 줄과 하향 줄이 섞여 Claude 몫', () => {
        expect(itemVerdicts(items)).toEqual({ '도란의 활': 'nerf', '지배자의 피갑옷': null });
    });
});

describe('parsePatchArticle 아이템 절이 없을 때', () => {
    it('26.1(시즌 첫 패치)은 #patch-items가 없어(신규·복귀·변경 아이템 절이 다른 구조) items가 빈 배열', () => {
        expect(parsePatchArticle(fixture('patch-26-1.html')).items).toEqual([]);
    });
});

describe('parsePatchArticle 오류', () => {
    it('__NEXT_DATA__가 없으면 실패', () => {
        expect(() => parsePatchArticle('<html></html>')).toThrow(/__NEXT_DATA__/);
    });

    it('patchNotesRichText가 없으면 실패', () => {
        const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { page: { title: '리그 오브 레전드 1.1 패치 노트', displayedPublishDate: 'x', blades: [] } } } })}</script>`;
        expect(() => parsePatchArticle(html)).toThrow(/patchNotesRichText/);
    });
});

describe('parsePatchArticle 26.22', () => {
    it('버전과 챔피언 블록', () => {
        const article = parsePatchArticle(fixture('patch-26-22.html'));
        expect(article.version).toBe('26.22');
        expect(article.champions.map((c) => c.name)).toEqual([
            '아우렐리온 솔',
            '코르키',
            '케일',
            '로크',
            '마오카이',
            '멜',
            '나피리',
            '럼블',
            '쉔',
            '스몰더',
            '쓰레쉬',
            '빅토르',
            '야스오',
            '자헨'
        ]);
    });

    // 목록(li) 밖 단락(<p>… ⇒ …</p>)에 적힌 변경 3줄(코르키 거대한 미사일, 로크 최대 중첩 피해량, 럼블 최대 피해량 주문력 계수)도 챔피언 줄에 들어간다.
    // 원문을 읽은 방향: 코르키 상향, 로크 하향, 럼블 둘째 줄 상향(첫 줄은 값 개수가 달라 코드가 판정 못 해 Claude 몫).
    it('목록 밖 ⇒ 단락을 문서 순서로 포함하고 판정이 손으로 읽은 결과와 같다', () => {
        const { champions } = parsePatchArticle(fixture('patch-26-22.html'));
        const byName = (name: string): string[] => champions.find((c) => c.name === name)?.changes ?? [];
        expect(champions.flatMap((c) => c.changes)).toHaveLength(45);
        expect(byName('코르키').map((line) => line.split(':')[0])).toEqual(['피해량', '거대한 미사일 피해량']);
        expect(byName('로크').map((line) => line.split(':')[0])).toEqual(['중첩 추가 피해량', '최대 중첩 피해량', '지속시간']);
        expect(byName('럼블').map((line) => line.split(':')[0])).toEqual(['초당 피해량', '최대 피해량 주문력 계수']);
        const verdicts = Object.fromEntries(champions.map((c) => [c.name, championVerdict(c.changes.map((line) => lineDirection(line, rules)))]));
        expect(verdicts).toEqual({
            '아우렐리온 솔': null,
            코르키: 'buff',
            케일: 'buff',
            로크: 'nerf',
            마오카이: 'buff',
            멜: null,
            나피리: 'buff',
            럼블: null,
            쉔: 'buff',
            스몰더: 'buff',
            쓰레쉬: 'nerf',
            빅토르: null,
            야스오: 'nerf',
            자헨: null
        });
    });
});

// 시즌 첫 패치(26.1). 제목은 목록 카드('26.1 패치 노트')와 달리 본문 페이지에서는 영어('Patch 26.1 Notes')다.
// 아래 기대값은 원문(챔피언 절의 .patch-change-block 34개, li 103개)을 직접 읽어 `⇒` 앞뒤 숫자를 손으로 비교해 정했다.
describe('parsePatchArticle 26.1 (시즌 첫 패치)', () => {
    const article = parsePatchArticle(fixture('patch-26-1.html'));

    it('버전·제목·공개 시각', () => {
        expect(article.version).toBe('26.1');
        expect(article.title).toBe('Patch 26.1 Notes');
        expect(article.publishedAt).toBe('2026-01-07T19:00:00.000Z');
    });

    it('챔피언 34명(그 밖의 절의 블록 제외)과 변경 103줄', () => {
        expect(article.champions.map((c) => c.name)).toEqual([
            '카시오페아',
            '사미라',
            '아펠리오스',
            '케이틀린',
            '트리스타나',
            '닐라',
            '징크스',
            '진',
            '시비르',
            '제리',
            '루시안',
            '자야',
            '드레이븐',
            '유나라',
            '아크샨',
            '갱플랭크',
            '요네',
            '야스오',
            '미스 포츈',
            '트린다미어',
            '트위치',
            '애쉬',
            '스몰더',
            '킨드레드',
            '코르키',
            '샤코',
            '그레이브즈',
            '퀸',
            '세나',
            '가렌',
            '렝가',
            '비에고',
            '엘리스',
            '잭스'
        ]);
        expect(article.champions.flatMap((c) => c.changes)).toHaveLength(103);
        expect(article.champions.find((c) => c.name === '아펠리오스')?.changes).toHaveLength(8);
    });

    it('방향 규칙 결과가 손으로 읽은 결과와 같다: 모든 줄이 숫자만 같은 방향으로 바뀐 3명만 판정, 나머지는 Claude 몫', () => {
        const verdicts = Object.fromEntries(article.champions.map((c) => [c.name, championVerdict(c.changes.map((line) => lineDirection(line, rules)))]));
        expect(verdicts).toEqual({
            카시오페아: null, // 증가 애매어 줄
            사미라: null, // 값 개수 변경
            아펠리오스: null, // 값 개수 변경
            케이틀린: null,
            트리스타나: null,
            닐라: null, // 증가량
            징크스: null, // 증가량
            진: null,
            시비르: null, // 한 줄은 하향이지만 치명타 계수 줄은 값 개수 변경
            제리: null,
            루시안: null,
            자야: null, // 한 줄 안에서 오름·내림 섞임
            드레이븐: null, // 증가량
            유나라: 'nerf',
            아크샨: null,
            갱플랭크: null, // ⇒ 없는 설명 줄
            요네: null,
            야스오: null,
            '미스 포츈': null,
            트린다미어: null,
            트위치: null, // 증가량
            애쉬: null, // 증가량
            스몰더: null,
            킨드레드: null,
            코르키: 'nerf',
            샤코: null, // 하향 줄 + 상향 줄
            그레이브즈: null,
            퀸: null,
            세나: null,
            가렌: 'nerf',
            렝가: null, // ⇒ 없는 설명 줄
            비에고: null, // 하향 줄 + 상향 줄
            엘리스: null,
            잭스: null
        });
    });
});
