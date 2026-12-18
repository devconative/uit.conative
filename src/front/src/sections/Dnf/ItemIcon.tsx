import { useState } from 'react';
import { DNF_TEXT } from './texts';
import styles from './dnf.module.css';

const RARITY_VAR: Record<string, string> = {
    커먼: 'common',
    언커먼: 'uncommon',
    레어: 'rare',
    유니크: 'unique',
    레전더리: 'legendary',
    에픽: 'epic',
    태초: 'primal',
    크로니클: 'chronicle'
};

export function rarityColor(rarity: string): string {
    return `var(--rarity-${RARITY_VAR[rarity] ?? 'common'})`;
}

/** 아이템 아이콘. 이미지를 못 받으면 중립 상자로 대신한다. */
export function ItemIcon({ src, title, rarity, dot }: { src: string; title: string; rarity: string; dot?: string }) {
    const [failed, setFailed] = useState(false);
    return (
        <span className={styles.icon} style={{ borderColor: rarityColor(rarity) }}>
            {failed ? (
                <span className={styles.iconFallback} aria-label={DNF_TEXT.imageAlt} />
            ) : (
                <img src={src} alt={title} loading="lazy" onError={() => setFailed(true)} />
            )}
            {dot !== undefined && <span className={styles.iconDot} style={{ background: dot }} />}
        </span>
    );
}

/** 칸 틀만 있는 빈 자리(그 칸에 장착한 것이 없을 때) */
export function EmptySlot() {
    return <span className={`${styles.icon} ${styles.iconEmpty}`} />;
}

export function CharacterImage({ src, alt }: { src: string; alt: string }) {
    const [failed, setFailed] = useState(false);
    return failed ? (
        <span className={styles.charFallback} aria-label={DNF_TEXT.imageAlt} />
    ) : (
        <img className={styles.charImg} src={src} alt={alt} onError={() => setFailed(true)} />
    );
}
