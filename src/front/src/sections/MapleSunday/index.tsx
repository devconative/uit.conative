import { useEffect, useRef, useState } from 'react';
import { useMapleSunday } from '../../api';
import { Card, CardMessage } from '../../components/Card';
import { Freshness } from '../../components/Freshness';
import { formatPeriod } from '../../format';
import { ImageViewer } from './ImageViewer';
import styles from './style.module.css';

const JOB = 'maple-sunday';
const TITLE = '이번 주 썬데이 메이플';

export function MapleSunday() {
    const result = useMapleSunday();
    const [zoomed, setZoomed] = useState(false);
    const thumbRef = useRef<HTMLButtonElement>(null);
    const wasZoomed = useRef(false);

    // 확대 창이 닫혀 DOM에서 사라진 뒤(모달이 열려 있는 동안은 바깥이 inert라 포커스가 안 간다) 포커스를 썸네일로 돌려준다.
    useEffect(() => {
        if (wasZoomed.current && !zoomed) thumbRef.current?.focus();
        wasZoomed.current = zoomed;
    }, [zoomed]);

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
        // 머리의 날짜는 이번 주 이벤트일 때만 — 지난주 날짜가 "이번 주" 제목 옆에 있으면 이번 주로 읽힌다.
        <Card title={TITLE} meta={isLast ? undefined : formatPeriod(shown.startsAt, shown.endsAt)} freshness={freshness}>
            {isLast && <p className={styles.notice}>이번 주 공지가 아직 없어요</p>}
            <div className={isLast ? styles.last : undefined}>
                {isLast && <span className={styles.badge}>지난주 · 종료 · {formatPeriod(shown.startsAt, shown.endsAt)}</span>}
                <p className={styles.eventTitle}>{shown.title}</p>
                {shown.images.length > 0 && (
                    <>
                        <button type="button" ref={thumbRef} className={styles.thumb} aria-label="공지 이미지 확대" onClick={() => setZoomed(true)}>
                            <img src={shown.images[0]} alt="썬데이 메이플 공지 이미지" loading="lazy" referrerPolicy="no-referrer" />
                            <span className={styles.thumbLabel} aria-hidden="true">
                                전체 보기
                            </span>
                        </button>
                        {zoomed && <ImageViewer images={shown.images} onClose={() => setZoomed(false)} />}
                    </>
                )}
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
