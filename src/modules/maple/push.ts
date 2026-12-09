import type { MaplePushConfig, MapleSundayEvent } from '../../interfaces';
import type { PushMessage } from '../collector/services/fcm';

/** `M.DD(요일)`(주어진 시간대) */
function monthDayWeekday(iso: string, timeZone: string): string {
    const parts = new Intl.DateTimeFormat('ko-KR', { timeZone, month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(new Date(iso));
    const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
    return `${Number(get('month'))}.${get('day').padStart(2, '0')}(${get('weekday')})`;
}

/** 이벤트 기간(웹 카드 머리와 같은 표기): 같은 날이면 하루만, 아니면 `시작 – 끝`. */
export function formatPeriod(event: MapleSundayEvent, timeZone: string): string {
    const start = monthDayWeekday(event.startsAt, timeZone);
    const end = monthDayWeekday(event.endsAt, timeZone);
    return start === end ? start : `${start} – ${end}`;
}

/** 새 공지 알림: 본문 = 기간 + 혜택 첫 줄(혜택이 비어 있으면 설정의 대체 문구). `data`는 앱이 알림을 눌렀을 때 읽는다. */
export function buildPushMessage(event: MapleSundayEvent, config: MaplePushConfig, timeZone: string): PushMessage {
    const firstBenefit = event.benefits[0] ?? config.fallbackBody;
    return { title: config.title, body: `${formatPeriod(event, timeZone)} · ${firstBenefit}`, data: { kind: 'maple-sunday', url: event.url } };
}
