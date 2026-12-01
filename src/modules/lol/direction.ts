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
 */
export function lineDirection(text: string, rules: LolRules): LineDirection | null {
    const arrow = text.indexOf(ARROW);
    if (arrow < 0) return null;
    const before = numbersOf(text.slice(0, arrow));
    const after = numbersOf(text.slice(arrow + ARROW.length));
    if (before.length === 0 || before.length !== after.length) return null;

    const colon = text.indexOf(':');
    const label = colon >= 0 && colon < arrow ? text.slice(0, colon) : '';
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
 * 코드가 판정한 줄(up·down)만 본다: 모두 up이면 buff, 모두 down이면 nerf.
 * 섞였거나(mixed 포함) 판정된 줄이 하나도 없으면 null. 판정 못 한 줄(null: 신규 효과·값 개수 변경 등)은 방향을 정하지 못하므로 무시하되,
 * 이 값은 어디까지나 1차 판정이고 Claude가 모든 챔피언을 다시 검사한다.
 */
export function championVerdict(lines: (LineDirection | null)[]): ChampionVerdict | null {
    const decided = lines.filter((line) => line !== null);
    if (decided.length === 0) return null;
    if (decided.every((line) => line === 'up')) return 'buff';
    if (decided.every((line) => line === 'down')) return 'nerf';
    return null;
}
