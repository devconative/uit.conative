const TIME_ZONE = 'Asia/Seoul';

function kstParts(iso: string): { month: number; day: number; weekday: string } {
    const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: TIME_ZONE, month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(new Date(iso));
    const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
    return { month: Number(get('month')), day: Number(get('day')), weekday: get('weekday') };
}

/** `M.DD`(한국 시간) */
export function formatMonthDay(iso: string): string {
    const { month, day } = kstParts(iso);
    return `${month}.${String(day).padStart(2, '0')}`;
}

/** `M.DD(요일)`(한국 시간) */
export function formatMonthDayWeekday(iso: string): string {
    return `${formatMonthDay(iso)}(${kstParts(iso).weekday})`;
}

/** 시작–끝(한국 시간). 같은 날이면 하루만 보인다. */
export function formatPeriod(startsAt: string, endsAt: string): string {
    const start = formatMonthDayWeekday(startsAt);
    const end = formatMonthDayWeekday(endsAt);
    return start === end ? start : `${start} – ${end}`;
}
