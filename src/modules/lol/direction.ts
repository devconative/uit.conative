import type { ChampionVerdict, LineDirection, LolRules } from '../../interfaces';

const ARROW = '⇒';
// 천 단위 쉼표 숫자(1,150) 또는 일반 숫자(소수 포함). 범위(1,150~3,500)·목록(60/90/120)은 숫자 여러 개로 읽힌다.
const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;

function numbersOf(text: string): number[] {
    return (text.match(NUMBER) ?? []).map((token) => Number(token.replace(/,/g, '')));
}

/**
 * `항목: 이전 ⇒ 이후` 한 줄의 방향. 상향 up / 하향 down / 일부 오르고 일부 내리면 mixed.
 * ⇒가 없거나, 이전·이후의 숫자 개수가 다르거나, 숫자가 모두 같으면 null(코드로 판정 못 함).
 * 라벨(첫 `:` 앞)이 rules.lowerIsBetter 문구를 포함하면 감소를 상향으로 본다.
 * 라벨이나 이전·이후 값에 rules.ambiguousWords(감소·증가)가 들어 있으면 숫자의 뜻이 뒤집힐 수 있어 null.
 */
export function lineDirection(text: string, rules: LolRules): LineDirection | null {
    const arrow = text.indexOf(ARROW);
    if (arrow < 0) return null;
    const colon = text.indexOf(':');
    const label = colon >= 0 && colon < arrow ? text.slice(0, colon) : '';
    if (rules.ambiguousWords.some((word) => text.includes(word))) return null;
    const before = numbersOf(text.slice(0, arrow));
    const after = numbersOf(text.slice(arrow + ARROW.length));
    if (before.length === 0 || before.length !== after.length) return null;

    const sign = rules.lowerIsBetter.some((keyword) => label.includes(keyword)) ? -1 : 1;

    let up = false;
    let down = false;
    before.forEach((value, index) => {
        const change = ((after[index] as number) - value) * sign;
        if (change > 0) up = true;
        if (change < 0) down = true;
    });
    if (up && down) return 'mixed';
    if (up) return 'up';
    if (down) return 'down';
    return null;
}

/**
 * 챔피언의 모든 줄이 같은 방향일 때만 규칙 판정을 낸다: 모두 up이면 buff, 모두 down이면 nerf.
 * 줄이 없거나, 섞였거나(mixed 포함), 판정 못 한 줄(null)이 하나라도 있으면 null — 부분 힌트 없이 Claude가 판정한다.
 */
export function championVerdict(lines: (LineDirection | null)[]): ChampionVerdict | null {
    if (lines.length === 0) return null;
    if (lines.every((line) => line === 'up')) return 'buff';
    if (lines.every((line) => line === 'down')) return 'nerf';
    return null;
}
