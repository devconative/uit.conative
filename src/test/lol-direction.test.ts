import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { championVerdict, lineDirection } from '../modules/lol/direction';
import { loadLolRules } from '../modules/lol/rules';

const rules = loadLolRules();

describe('lineDirection', () => {
    it('값이 오르면 up, 내리면 down', () => {
        expect(lineDirection('Q 피해량: 60/90/120 ⇒ 70/100/130', rules)).toBe('up');
        expect(lineDirection('기본 방어력: 38 ⇒ 35', rules)).toBe('down');
    });

    it('라벨이 비용·시간이면 감소가 상향', () => {
        expect(lineDirection('W 재사용 대기시간: 14초 ⇒ 12초', rules)).toBe('up');
        expect(lineDirection('E 마나 소모: 50 ⇒ 60', rules)).toBe('down');
    });

    it('마나 자체(최대 마나·재생)는 증가가 상향', () => {
        expect(lineDirection('최대 마나: 400 ⇒ 450', rules)).toBe('up');
        expect(lineDirection('마나 재생: 6 ⇒ 5', rules)).toBe('down');
    });

    it('⇒가 없으면 null', () => {
        expect(lineDirection('새 효과: 이제 대상을 기절시킵니다', rules)).toBeNull();
        expect(lineDirection('버그 수정: 이제 올바르게 작동합니다', rules)).toBeNull();
    });

    it('값 개수가 다르면 null', () => {
        expect(lineDirection('피해량: 60/90 ⇒ 70/80/90', rules)).toBeNull();
        expect(lineDirection('60/90 ⇒ 70/80/90', rules)).toBeNull();
    });

    it('숫자가 모두 같으면 null', () => {
        expect(lineDirection('피해량: 60/90/120 ⇒ 60/90/120', rules)).toBeNull();
    });

    it('일부는 오르고 일부는 내리면 mixed', () => {
        expect(lineDirection('피해량: 60/90/120 ⇒ 70/80/130', rules)).toBe('mixed');
        expect(lineDirection('재사용 대기시간: 10/9/8 ⇒ 9/8/7', rules)).toBe('up');
        expect(lineDirection('재사용 대기시간: 10/9/8 ⇒ 9/10/8', rules)).toBe('mixed');
    });

    it('천 단위 쉼표·범위·소수·퍼센트를 읽는다', () => {
        expect(lineDirection('체력: 1,150~3,500 (챔피언 레벨에 따라) ⇒ 1,275~4,000 (챔피언 레벨에 따라)', rules)).toBe('up');
        expect(lineDirection('이동 속도: 4.5% ⇒ 3.5%', rules)).toBe('down');
        expect(lineDirection('피해량: 1,000 ⇒ 999', rules)).toBe('down');
    });
});

describe('lineDirection 애매어', () => {
    it('실제 26.22 멜 줄(감소가 값에 들어 있음)은 null', () => {
        expect(lineDirection('미니언 대상 첫 중첩 피해량: 50% 감소 ⇒ 45% 감소', rules)).toBeNull();
    });
    it('라벨에 감소·증가가 있으면 null(재사용 대기시간 감소는 lowerIsBetter로 뒤집지 않음)', () => {
        expect(lineDirection('재사용 대기시간 감소: 10% ⇒ 15%', rules)).toBeNull();
        expect(lineDirection('피해량 증가: 10% ⇒ 15%', rules)).toBeNull();
    });
});

// 아이템 가격은 오르면 하향이다. 줄은 26.1 원문(patch-26-1.html)의 실제 줄이다.
describe('lineDirection 아이템 가격', () => {
    it.each([
        ['총가격: 2,900골드 ⇒ 3,050골드', 'down'],
        ['총가격: 2,750골드 ⇒ 2,700골드', 'up'],
        ['총가격: 2,500골드 ⇒ 2,800골드', 'down'],
        ['가격: 3,300골드 ⇒ 3,000골드', 'up'],
        ['가격: 3,100골드 ⇒ 3,300골드', 'down']
    ])('%s → %s', (line, direction) => expect(lineDirection(line, rules)).toBe(direction));

    it('가격 아닌 골드(처치 골드·미니언 골드 등)는 오르면 상향 그대로', () => {
        expect(lineDirection('처치 골드: 25 ⇒ 75', rules)).toBe('up');
        expect(lineDirection('근접 미니언 골드: 21 ⇒ 20', rules)).toBe('down');
        expect(lineDirection('시작 골드: 500골드 ⇒ 1,400골드', rules)).toBe('up');
    });

    it('아이템 조합식 줄은 재료까지 바뀌어 총액을 알 수 없으니 판정하지 않는다(null)', () => {
        expect(
            lineDirection(
                '아이템 조합식: 곡괭이 + 콜필드의 전투 망치 + 민첩성의 망토 + 375골드 ⇒ 광휘의 검 + 콜필드의 전투 망치 + 민첩성의 망토 + 350골드',
                rules
            )
        ).toBeNull();
        expect(lineDirection('아이템 조합식: 톱날 단검 + 콜필드의 전투 망치 + 450골드 ⇒ 톱날 단검 + 콜필드의 전투 망치 + 750골드', rules)).toBeNull();
    });
});

describe('championVerdict', () => {
    it('모두 up이면 buff, 모두 down이면 nerf', () => {
        expect(championVerdict(['up', 'up'])).toBe('buff');
        expect(championVerdict(['down'])).toBe('nerf');
    });

    it('섞이거나(mixed 포함) 줄이 없으면 null', () => {
        expect(championVerdict(['up', 'down'])).toBeNull();
        expect(championVerdict(['up', 'mixed'])).toBeNull();
        expect(championVerdict([])).toBeNull();
        expect(championVerdict([null])).toBeNull();
    });

    it('판정 못 한 줄(null)이 하나라도 있으면 null', () => {
        expect(championVerdict(['up', null])).toBeNull();
        expect(championVerdict([null, 'down'])).toBeNull();
    });
});

describe('loadLolRules', () => {
    it('config/lol.json을 읽는다', () => {
        expect(rules.lowerIsBetter).toContain('재사용 대기시간');
    });

    it('모르는 키·빠진 키는 거부', () => {
        const dir = mkdtempSync(join(tmpdir(), 'lol-rules-'));
        const extra = join(dir, 'extra.json');
        writeFileSync(extra, JSON.stringify({ lowerIsBetter: [], ambiguousWords: [], extra: 1 }));
        expect(() => loadLolRules(extra)).toThrow(/모르는 키 extra/);
        const missing = join(dir, 'missing.json');
        writeFileSync(missing, '{}');
        expect(() => loadLolRules(missing)).toThrow(/lowerIsBetter/);
    });
});
