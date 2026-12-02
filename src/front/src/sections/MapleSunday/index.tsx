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
    const { event, lastEvent, updatedAt } = result.data;
    const freshness = <Freshness job={JOB} updatedAt={updatedAt} />;
    const shown = event ?? lastEvent;
    if (shown === null)
        return (
            <Card title={TITLE} freshness={freshness}>
                <CardMessage>이번 주 썬데이 메이플 공지가 아직 없어요</CardMessage>
            </Card>
        );
    const isLast = event === null;

    return (
        <Card title={TITLE} meta={formatPeriod(shown.startsAt, shown.endsAt)} freshness={freshness}>
            {isLast && <p className={styles.notice}>이번 주 공지가 아직 없어요</p>}
            <div className={isLast ? styles.last : undefined}>
                {isLast && <span className={styles.badge}>지난주 · 종료</span>}
                <p className={styles.eventTitle}>{shown.title}</p>
                {shown.benefits.length === 0 ? (
                    <p className={styles.noBenefits}>혜택은 공지 원문에서 확인해 주세요</p>
                ) : (
                    <ul className={styles.benefits}>
                        {shown.benefits.map((benefit, i) => (
                            <li key={i}>{benefit}</li>
                        ))}
                    </ul>
                )}
                <a href={shown.url} target="_blank" rel="noreferrer">
                    공지 원문 보기
                </a>
            </div>
        </Card>
    );
}
