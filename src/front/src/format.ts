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

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatElapsed(since: string, now: number): string {
    const elapsed = Math.max(0, now - new Date(since).getTime());
    if (elapsed < MINUTE_MS) return '방금';
    if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}분 전`;
    if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}시간 전`;
    return `${Math.floor(elapsed / DAY_MS)}일 전`;
}

/** 데이터가 바뀐 때: "방금 / n분 / n시간 / n일 전 갱신". 한 시간·하루 미만은 내림. */
export function formatUpdated(updatedAt: string, now: number): string {
    const text = formatElapsed(updatedAt, now);
    return text === '방금' ? '방금 갱신' : `${text} 갱신`;
}

/** 수집 작업이 마지막으로 성공한 때: "방금 확인 / n… 전 확인". */
export function formatChecked(lastSuccessAt: string, now: number): string {
    const text = formatElapsed(lastSuccessAt, now);
    return text === '방금' ? '방금 확인' : `${text} 확인`;
}

/** 마지막 실패가 마지막 성공보다 늦으면(또는 성공 없이 실패만 있으면) 갱신 실패 중. */
export function isFailing(status: { lastSuccessAt: string | null; lastErrorAt: string | null }): boolean {
    if (status.lastErrorAt === null) return false;
    return status.lastSuccessAt === null || new Date(status.lastErrorAt).getTime() > new Date(status.lastSuccessAt).getTime();
}
