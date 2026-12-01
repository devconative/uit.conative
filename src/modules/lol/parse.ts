import { HTMLElement, parse } from 'node-html-parser';
import type { PatchArticle, PatchListItem, RawChampion } from '../../interfaces';
import { isObject, type Json } from '../env';

const SITE = 'https://www.leagueoflegends.com';
const CHAMPION_SECTION_ID = 'patch-champions';
const ITEM_SECTION_ID = 'patch-items';
const VERSION = /(\d+\.\d+)/;

function nextData(html: string): Json {
    const script = parse(html).querySelector('script#__NEXT_DATA__');
    if (!script) throw new Error('__NEXT_DATA__ 스크립트가 없습니다(페이지 구조가 바뀌었을 수 있음)');
    return JSON.parse(script.text) as Json;
}

function pageOf(data: Json): Json {
    const props = data.props;
    const pageProps = isObject(props) ? props.pageProps : undefined;
    const page = isObject(pageProps) ? pageProps.page : undefined;
    if (!isObject(page)) throw new Error('__NEXT_DATA__에 props.pageProps.page가 없습니다');
    return page;
}

function bladesOf(page: Json, type: string): Json[] {
    const blades = Array.isArray(page.blades) ? page.blades : [];
    return blades.filter((blade): blade is Json => isObject(blade) && blade.type === type);
}

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** 패치 목록 페이지 → 최신 먼저(페이지 순서 그대로)의 {제목, 절대 URL, 공개 시각}. */
export function parsePatchList(html: string): PatchListItem[] {
    const [grid] = bladesOf(pageOf(nextData(html)), 'articleCardGrid');
    if (!grid || !Array.isArray(grid.items)) throw new Error('패치 목록 페이지에 articleCardGrid가 없습니다');
    return grid.items.map((item: Json) => {
        const payload = isObject(item.action) ? item.action.payload : undefined;
        const path = isObject(payload) ? payload.url : undefined;
        if (typeof item.title !== 'string' || typeof path !== 'string' || typeof item.publishedAt !== 'string') {
            throw new Error('패치 목록 카드에 title·url·publishedAt이 없습니다');
        }
        return { title: item.title, url: new URL(path, SITE).href, publishedAt: item.publishedAt };
    });
}

/** 문서 순서로 훑으며 `h2#<sectionId>`부터 다음 h2 전까지의 patch-change-block만 모은다(챔피언·아이템 절이 같은 블록 구조라 범위를 잘라야 한다). */
function sectionBlocks(body: HTMLElement, sectionId: string): HTMLElement[] {
    const blocks: HTMLElement[] = [];
    let inSection = false;
    const walk = (node: HTMLElement): void => {
        for (const child of node.childNodes) {
            if (!(child instanceof HTMLElement)) continue;
            if (child.tagName === 'H2') inSection = child.id === sectionId;
            else if (child.classList.contains('patch-change-block')) {
                if (inSection) blocks.push(child);
            } else walk(child);
        }
    };
    walk(body);
    return blocks;
}

/** 변경 줄: `li` 전부, 그리고 목록 밖에 적힌 `⇒` 단락(`<p>응징: … ⇒ …</p>`). 인용문(설명) 안의 단락은 아니다. */
function isChangeLine(node: HTMLElement): boolean {
    return node.tagName === 'LI' || (node.tagName === 'P' && node.text.includes('⇒') && !node.closest('li, blockquote'));
}

function toChampion(block: HTMLElement): RawChampion {
    const title = block.querySelector('.change-title');
    if (!title) throw new Error('챔피언 블록에 .change-title이 없습니다(페이지 구조가 바뀌었을 수 있음)');
    return {
        name: clean(title.text),
        context: clean(block.querySelector('blockquote.context')?.text ?? ''),
        changes: block
            .querySelectorAll('li, p')
            .filter(isChangeLine)
            .map((line) => clean(line.text))
    };
}

/**
 * 아이템 절의 블록 하나에는 아이템이 여러 개 들어 있을 수 있다(26.22: 도란의 활·지배자의 피갑옷이 한 블록). `.change-title`마다 새 아이템을 시작하고,
 * 그 뒤의 첫 인용문을 설명으로, 변경 줄(`isChangeLine`, 챔피언과 같은 규칙)을 문서 순서로 모은다.
 */
function toItems(block: HTMLElement): RawChampion[] {
    const items: RawChampion[] = [];
    for (const node of block.querySelectorAll('.change-title, blockquote.context, li, p')) {
        if (node.classList.contains('change-title')) items.push({ name: clean(node.text), context: '', changes: [] });
        const item = items[items.length - 1];
        if (!item) continue;
        if (node.tagName === 'BLOCKQUOTE') item.context ||= clean(node.text);
        else if (isChangeLine(node)) item.changes.push(clean(node.text));
    }
    return items;
}

/** 패치 본문 페이지 → 버전·제목·공개 시각·챔피언별·아이템별 변경. 챔피언 절이 없으면 champions는 빈 배열(수집 쪽이 0명을 실패로 본다). 아이템 절이 없으면 items는 빈 배열(정상: 시즌 첫 패치처럼 구조가 다른 패치도 있다). */
export function parsePatchArticle(html: string): PatchArticle {
    const page = pageOf(nextData(html));
    const [blade] = bladesOf(page, 'patchNotesRichText');
    const richText = blade && isObject(blade.richText) ? blade.richText : undefined;
    if (!richText || typeof richText.body !== 'string') throw new Error('패치 본문(patchNotesRichText)이 없습니다(페이지 구조가 바뀌었을 수 있음)');
    if (typeof page.title !== 'string' || typeof page.displayedPublishDate !== 'string') throw new Error('페이지에 title·displayedPublishDate가 없습니다');
    const version = VERSION.exec(page.title)?.[1];
    if (!version) throw new Error(`제목에서 패치 버전을 찾지 못했습니다: ${page.title}`);
    const body = parse(richText.body);
    return {
        version,
        title: page.title,
        publishedAt: page.displayedPublishDate,
        champions: sectionBlocks(body, CHAMPION_SECTION_ID).map(toChampion),
        items: sectionBlocks(body, ITEM_SECTION_ID).flatMap(toItems)
    };
}
