import { useJobStatus } from '../../api';
import { formatChecked, formatUpdated, isFailing } from '../../format';
import styles from './style.module.css';

/**
 * 카드 머리 아래 줄. 작업 상태에 `lastSuccessAt`이 있으면 "n분 전 확인"(수집이 마지막으로 성공한 때),
 * 없으면 데이터 `updatedAt` 기준 "n분 전 갱신". 작업이 실패 중이면 데이터가 비어 있어도 "갱신 실패 중"을 보인다. 오류 문구는 보이지 않는다.
 */
export function Freshness({ job, updatedAt }: { job: string; updatedAt: string | null }) {
    const status = useJobStatus(job);
    const failing = status !== null && isFailing(status);
    const age =
        status?.lastSuccessAt != null ? formatChecked(status.lastSuccessAt, Date.now()) : updatedAt !== null ? formatUpdated(updatedAt, Date.now()) : null;
    if (age === null && !failing) return null;
    return (
        <p className={styles.line}>
            {age !== null && <span>{age}</span>}
            {failing && (
                <span className={styles.failing}>
                    <span aria-hidden="true">⚠</span> 갱신 실패 중
                </span>
            )}
        </p>
    );
}
