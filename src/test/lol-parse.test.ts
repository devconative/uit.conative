// 픽스처는 2026-12-01에 https://www.leagueoflegends.com/ko-kr/ 의 실제 페이지를 받아 그대로 저장한 것이다(수정 금지).
// patch-26-1.html(2026 시즌 첫 패치, 2026-01-07 공개)은 2026-12-02에 같은 방식으로 받았다. 26.24는 그날까지 목록에 없고(글 주소 404) 받지 못했다.
// 갱신 방법은 docs/reference.md의 "LoL 파서 픽스처 갱신" 절.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { championVerdict, lineDirection } from '../modules/lol/direction';
import { parsePatchArticle, parsePatchList } from '../modules/lol/parse';
import { loadLolRules } from '../modules/lol/rules';

const fixture = (name: string): string => readFileSync(resolve(__dirname, 'fixtures/lol', name), 'utf8');
const rules = loadLolRules();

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
