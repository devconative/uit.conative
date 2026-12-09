import { parse } from 'node-html-parser';
import type { MapleConfig, NoticeEvent } from '../../interfaces';
import { readJson, validate, type Shape } from '../env';

const MAPLE_FILE = 'config/maple.json';
const MAPLE_SHAPE: Shape = {
    apiBaseUrl: 'string',
    keyword: 'string',
    imageHosts: 'string[]',
    maxImageBytes: 'number',
    maxImagesPerNotice: 'number',
    maxClaudeAttemptsPerNotice: 'number',
    maxBenefitLines: 'number',
    maxBenefitChars: 'number',
    push: { topic: 'string', title: 'string', fallbackBody: 'string' }
};

export function loadMapleConfig(file: string = MAPLE_FILE): MapleConfig {
    const config = readJson(file);
    validate(config, MAPLE_SHAPE, file);
    return config as unknown as MapleConfig;
}

/** 이벤트가 끝났는지(`endsAt`이 now보다 이전). 수집 작업(`findSunday`)과 API 라우터가 같은 기준을 쓴다. */
export function hasEnded(endsAt: string, now: Date): boolean {
    return Date.parse(endsAt) < now.getTime();
}

/** 제목에 키워드가 든 공지 중 이벤트가 아직 끝나지 않은(`date_event_end`가 now 이후) 것 가운데 `date`가 가장 최근인 것. 없으면 null. */
export function findSunday(list: NoticeEvent[], keyword: string, now: Date): NoticeEvent | null {
    const matches = list.filter((notice) => notice.title.includes(keyword) && !hasEnded(notice.date_event_end, now));
    return matches.reduce<NoticeEvent | null>(
        (latest, notice) => (latest === null || Date.parse(notice.date) > Date.parse(latest.date) ? notice : latest),
        null
    );
}

/** 공지 본문 HTML의 목록 항목(`li`) 글을 순서대로 뽑는다(공백 정리, 빈 항목·중복 제외). 본문이 이미지뿐이면 []. */
export function extractBenefits(html: string): string[] {
    const lines = parse(html)
        .querySelectorAll('li')
        .map((item) => item.text.replace(/\s+/g, ' ').trim())
        .filter((line) => line !== '');
    return [...new Set(lines)];
}

/** 공지 본문 HTML의 `<img src>`를 문서 순서대로 뽑는다(공백 정리, 빈 값·중복 제외). `https://`로 시작하는 절대 URL만 — `//host/…` 같은 상대 URL은 변환하지 않고 뺀다. */
export function extractImages(html: string): string[] {
    const sources = parse(html)
        .querySelectorAll('img')
        .map((image) => (image.getAttribute('src') ?? '').trim())
        .filter((src) => src.startsWith('https://'));
    return [...new Set(sources)];
}
