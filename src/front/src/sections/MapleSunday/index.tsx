import { useMapleSunday } from '../../api';
import { Card, CardMessage } from '../../components/Card';
import { Freshness } from '../../components/Freshness';
import { formatPeriod } from '../../format';
import styles from './style.module.css';

const JOB = 'maple-sunday';
const TITLE = '이번 주 썬데이 메이플';

export function MapleSunday() {
    const result = useMapleSunday();

    if (result.state === 'loading')
        return (
            <Card title={TITLE}>
                <CardMessage>불러오는 중…</CardMessage>
            </Card>
        );
    if (result.state === 'error')
        return (
            <Card title={TITLE}>
                <CardMessage>불러오지 못했어요</CardMessage>
            </Card>
        );
    const { event, updatedAt } = result.data;
    const freshness = <Freshness job={JOB} updatedAt={updatedAt} />;
    if (event === null)
        return (
            <Card title={TITLE} freshness={freshness}>
                <CardMessage>이번 주 썬데이 메이플 공지가 아직 없어요</CardMessage>
            </Card>
        );

    return (
        <Card title={TITLE} meta={formatPeriod(event.startsAt, event.endsAt)} freshness={freshness}>
            <p className={styles.eventTitle}>{event.title}</p>
            {event.benefits.length === 0 ? (
                <p className={styles.noBenefits}>혜택은 공지 원문에서 확인해 주세요</p>
            ) : (
                <ul className={styles.benefits}>
                    {event.benefits.map((benefit, i) => (
                        <li key={i}>{benefit}</li>
                    ))}
                </ul>
            )}
            <a href={event.url} target="_blank" rel="noreferrer">
                공지 원문 보기
            </a>
        </Card>
    );
}
