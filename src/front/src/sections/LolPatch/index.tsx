import { useState } from 'react';
import type { ChampionChange, LolChampion } from '@interfaces';
import { useChampionIconUrl, useLolPatch } from '../../api';
import { Card, CardMessage } from '../../components/Card';
import { Freshness } from '../../components/Freshness';
import { formatMonthDay } from '../../format';
import styles from './style.module.css';

const GROUPS: { change: ChampionChange; mark: string; label: string; className: string }[] = [
    { change: 'buff', mark: '▲', label: '상향', className: styles.buff! },
    { change: 'nerf', mark: '▼', label: '하향', className: styles.nerf! },
    { change: 'adjust', mark: '●', label: '조정', className: styles.adjust! }
];

const JOB = 'lol-patch';

function ChampionIcon({ champion }: { champion: LolChampion }) {
    const url = useChampionIconUrl(champion.key);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    if (url === null || failedUrl === url) return null;
    return <img className={styles.icon} src={url} alt="" width={24} height={24} loading="lazy" onError={() => setFailedUrl(url)} />;
}

export function LolPatch() {
    const result = useLolPatch();
    const [openName, setOpenName] = useState<string | null>(null);

    if (result.state === 'loading')
        return (
            <Card title="LoL 패치">
                <CardMessage>불러오는 중…</CardMessage>
            </Card>
        );
    if (result.state === 'error')
        return (
            <Card title="LoL 패치">
                <CardMessage>불러오지 못했어요</CardMessage>
            </Card>
        );
    const { patch, updatedAt } = result.data;
    const freshness = <Freshness job={JOB} updatedAt={updatedAt} />;
    if (patch === null)
        return (
            <Card title="LoL 패치" freshness={freshness}>
                <CardMessage>아직 패치 정보가 없어요</CardMessage>
            </Card>
        );

    return (
        <Card title={`LoL ${patch.version} · ${formatMonthDay(patch.publishedAt)}`} freshness={freshness}>
            {GROUPS.map((group) => {
                const champions = patch.champions.filter((c) => c.change === group.change);
                if (champions.length === 0) return null;
                const open = champions.find((c) => c.name === openName);
                return (
                    <div key={group.change} className={styles.group}>
                        <h3 className={`${styles.groupTitle} ${group.className}`}>
                            {group.mark} {group.label} <span className={styles.count}>{champions.length}</span>
                        </h3>
                        <ul className={styles.chips}>
                            {champions.map((c) => (
                                <li key={c.name}>
                                    <button
                                        type="button"
                                        className={`${styles.chip} ${group.className}`}
                                        aria-expanded={c.name === openName}
                                        aria-controls={`detail-${group.change}`}
                                        onClick={() => setOpenName(c.name === openName ? null : c.name)}
                                    >
                                        <ChampionIcon champion={c} />
                                        <span>{c.name}</span>
                                        <span aria-hidden="true">{group.mark}</span>
                                        <span className={styles.srOnly}>{group.label}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {open && (
                            <div id={`detail-${group.change}`} className={styles.detail}>
                                <p className={styles.summary}>{open.summary}</p>
                                {open.context && <p className={styles.context}>{open.context}</p>}
                                <ul className={styles.lines}>
                                    {open.changes.map((line, i) => (
                                        <li key={i}>{line.text}</li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                );
            })}
            <a className={styles.source} href={patch.url} target="_blank" rel="noreferrer">
                원문 패치노트 보기
            </a>
        </Card>
    );
}
