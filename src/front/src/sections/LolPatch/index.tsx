import { useState } from 'react';
import type { ChampionChange, LolChangeEntry } from '@interfaces';
import { useIconUrl, useLolPatch, useLolPatchPrevious, type IconKind } from '../../api';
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

function EntryIcon({ kind, entry }: { kind: IconKind; entry: LolChangeEntry }) {
    const url = useIconUrl(kind, entry.key);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    if (url === null || failedUrl === url) return null;
    return <img className={styles.icon} src={url} alt="" width={24} height={24} loading="lazy" onError={() => setFailedUrl(url)} />;
}

/** 상향/하향/조정 묶음과 칩. 칩을 누르면 요약과 원문 변경 줄이 펼쳐진다(챔피언·아이템 공용). */
function ChangeGroups({ kind, entries }: { kind: IconKind; entries: LolChangeEntry[] }) {
    const [openName, setOpenName] = useState<string | null>(null);
    return (
        <>
            {GROUPS.map((group) => {
                const inGroup = entries.filter((c) => c.change === group.change);
                if (inGroup.length === 0) return null;
                const open = inGroup.find((c) => c.name === openName);
                return (
                    <div key={group.change} className={styles.group}>
                        <h3 className={`${styles.groupTitle} ${group.className}`}>
                            {group.mark} {group.label} <span className={styles.count}>{inGroup.length}</span>
                        </h3>
                        <ul className={styles.chips}>
                            {inGroup.map((c) => (
                                <li key={c.name}>
                                    <button
                                        type="button"
                                        className={`${styles.chip} ${group.className}`}
                                        aria-expanded={c.name === openName}
                                        aria-controls={c.name === openName ? `detail-${kind}-${group.change}` : undefined}
                                        onClick={() => setOpenName(c.name === openName ? null : c.name)}
                                    >
                                        <EntryIcon kind={kind} entry={c} />
                                        <span>{c.name}</span>
                                        <span aria-hidden="true">{group.mark}</span>
                                        <span className={styles.srOnly}>{group.label}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {open && (
                            <div id={`detail-${kind}-${group.change}`} className={styles.detail}>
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
        </>
    );
}

export function LolPatch() {
    const result = useLolPatch();
    const previousResult = useLolPatchPrevious();
    const [showPrevious, setShowPrevious] = useState(false);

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
    const { updatedAt } = result.data;
    const previous = previousResult.state === 'ready' ? previousResult.data.patch : null;
    const viewingPrevious = showPrevious && previous !== null;
    const patch = viewingPrevious ? previous : result.data.patch;
    // 신선도 줄은 수집 작업(최신 패치)의 상태라서 이전 패치를 보는 동안에는 숨긴다.
    const freshness = viewingPrevious ? undefined : <Freshness job={JOB} updatedAt={updatedAt} />;
    const latestVersion = result.data.patch?.version;
    const toggle = previous !== null && (
        <button type="button" className={styles.toggle} onClick={() => setShowPrevious(!viewingPrevious)}>
            {viewingPrevious ? (latestVersion === undefined ? '최신 패치' : `최신 패치 (${latestVersion})`) : `이전 패치 (${previous.version})`}
        </button>
    );
    // 재처리로 현재 파일이 없는 동안에도 이전 패치는 볼 수 있다.
    if (patch === null)
        return (
            <Card title="LoL 패치" freshness={freshness}>
                <CardMessage>아직 패치 정보가 없어요</CardMessage>
                {toggle}
            </Card>
        );

    return (
        <Card title={`LoL ${patch.version} · ${formatMonthDay(patch.publishedAt)}`} freshness={freshness}>
            {toggle}
            <div key={patch.version}>
                <ChangeGroups kind="champion" entries={patch.champions} />
                {patch.items !== undefined && patch.items.length > 0 && (
                    <section aria-labelledby="lol-items-title">
                        <h3 id="lol-items-title" className={styles.sectionTitle}>
                            아이템
                        </h3>
                        <ChangeGroups kind="item" entries={patch.items} />
                    </section>
                )}
            </div>
            <a className={styles.source} href={patch.url} target="_blank" rel="noreferrer">
                원문 패치노트 보기
            </a>
        </Card>
    );
}
