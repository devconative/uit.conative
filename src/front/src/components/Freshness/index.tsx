import { useJobStatus } from '../../api';
import { formatFreshness, isFailing } from '../../format';
import styles from './style.module.css';

/** 카드 머리 아래 줄: 데이터가 얼마나 오래됐는지, 작업이 실패 중이면 표시. 오류 문구는 보이지 않는다. */
export function Freshness({ job, updatedAt }: { job: string; updatedAt: string | null }) {
    const status = useJobStatus(job);
    if (updatedAt === null) return null;
    return (
        <p className={styles.line}>
            <span>{formatFreshness(updatedAt, Date.now())}</span>
            {status !== null && isFailing(status) && (
                <span className={styles.failing}>
                    <span aria-hidden="true">⚠</span> 갱신 실패 중
                </span>
            )}
        </p>
    );
}
