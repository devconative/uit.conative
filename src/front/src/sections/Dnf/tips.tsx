import type { ReactNode } from 'react';
import type { DnfAvatarItem, DnfCreature, DnfEquipmentItem, DnfEquipmentSet, DnfOathCrystal, DnfOathInfo, DnfStat } from '@interfaces';
import { rarityColor } from './ItemIcon';
import { DNF_TEXT } from './texts';
import styles from './dnf.module.css';

export const TUNE_MARK = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'];

function Line({ left, right, color }: { left?: ReactNode; right?: ReactNode; color?: string }) {
    return (
        <div className={styles.tipLine} style={color ? { color } : undefined}>
            <span>{left}</span>
            <span>{right}</span>
        </div>
    );
}

function Head({ name, rarity, prefix }: { name: string; rarity?: string; prefix?: ReactNode }) {
    return (
        <div className={styles.tipHead} style={rarity ? { color: rarityColor(rarity) } : undefined}>
            {prefix}
            {name}
        </div>
    );
}

function statText(stat: DnfStat): string {
    return typeof stat.value === 'number' ? `${stat.name} +${stat.value}` : `${stat.name} ${stat.value}`;
}

function StatBlock({ title, stats }: { title: string; stats: DnfStat[] }) {
    if (stats.length === 0) return null;
    return (
        <div className={styles.tipBlock}>
            <div className={styles.tipTitle}>{title}</div>
            {stats.map((s) => (
                <div key={s.name}>{statText(s)}</div>
            ))}
        </div>
    );
}

export function equipTip(item: DnfEquipmentItem, sets: DnfEquipmentSet[]): ReactNode {
    const set = item.setItemName ? sets.find((s) => s.setItemName === item.setItemName) : undefined;
    const tuneLevel = item.tune?.level ?? 0;
    return (
        <>
            <Head
                name={item.itemName}
                rarity={item.itemRarity}
                prefix={
                    <>
                        {item.reinforce > 0 && <span className={item.amplificationName ? styles.amp : styles.plus}>+{item.reinforce} </span>}
                        {item.refine > 0 && <span className={styles.refine}>({item.refine}) </span>}
                    </>
                }
            />
            <Line left={item.itemGradeName} right={item.itemRarity} color={rarityColor(item.itemRarity)} />
            <Line left={`${DNF_TEXT.levelLimit} ${item.itemAvailableLevel}`} right={item.itemTypeDetail} />
            {item.setItemName && (
                <div className={styles.tipBlock}>
                    <div style={set ? { color: rarityColor(set.setItemRarityName) } : undefined}>{item.setItemName}</div>
                    {item.tune?.setPoint != null && (
                        <div>
                            {DNF_TEXT.setPoint} {item.tune.setPoint}
                        </div>
                    )}
                </div>
            )}
            {item.amplificationName && (
                <div className={styles.tipBlock}>
                    <span className={styles.amp}>
                        {DNF_TEXT.amplification}: {item.amplificationName}
                    </span>
                </div>
            )}
            {tuneLevel > 0 && (
                <div className={styles.tipBlock}>
                    {DNF_TEXT.tune} {TUNE_MARK[tuneLevel] ?? tuneLevel}
                </div>
            )}
            <StatBlock title={DNF_TEXT.enchant} stats={item.enchant} />
        </>
    );
}

export function oathInfoTip(info: DnfOathInfo): ReactNode {
    return (
        <>
            <Head name={info.itemName} rarity={info.itemRarity} />
            <Line right={info.itemRarity} color={rarityColor(info.itemRarity)} />
            {info.setPoint != null && (
                <div className={styles.tipBlock}>
                    {DNF_TEXT.setPoint} {info.setPoint}
                </div>
            )}
            <StatBlock title={DNF_TEXT.infoTabs.oath} stats={info.status} />
        </>
    );
}

export function crystalTip(crystal: DnfOathCrystal): ReactNode {
    const tuneLevel = crystal.tune?.level ?? 0;
    return (
        <>
            <Head name={crystal.itemName} rarity={crystal.itemRarity} />
            <Line left={DNF_TEXT.crystalLabel} right={crystal.itemRarity} color={rarityColor(crystal.itemRarity)} />
            {crystal.tune?.setPoint != null && (
                <div className={styles.tipBlock}>
                    {DNF_TEXT.setPoint} {crystal.tune.setPoint}
                </div>
            )}
            {tuneLevel > 0 && (
                <div className={styles.tipBlock}>
                    {DNF_TEXT.tune} {TUNE_MARK[tuneLevel] ?? tuneLevel}
                </div>
            )}
        </>
    );
}

export function avatarTip(item: DnfAvatarItem): ReactNode {
    return (
        <>
            <Head name={item.itemName} rarity={item.itemRarity} />
            <Line left={item.slotName} right={item.itemRarity} color={rarityColor(item.itemRarity)} />
            {item.optionAbility && <div className={styles.tipBlock}>{item.optionAbility}</div>}
            {item.emblems.map((e) => (
                <div key={e.slotNo} className={styles.tipBlock}>
                    <div style={{ color: rarityColor(e.itemRarity) }}>
                        [{e.slotColor}] {e.itemName}
                    </div>
                </div>
            ))}
            {item.clone && (
                <div className={styles.tipBlock}>
                    {DNF_TEXT.cloneLabel}: {item.clone.itemName}
                </div>
            )}
        </>
    );
}

/** 클론 대상은 API가 등급을 주지 않아 이름 색을 입히지 않는다 */
export function cloneAvatarTip(slotName: string, cloneName: string, baseName: string): ReactNode {
    return (
        <>
            <Head name={cloneName} />
            <Line left={slotName} right={DNF_TEXT.avatarTabs.clone} />
            <div className={styles.tipBlock}>
                {DNF_TEXT.baseAvatar}: {baseName}
            </div>
        </>
    );
}

export function creatureTip(creature: DnfCreature): ReactNode {
    return (
        <>
            <Head name={creature.itemName} rarity={creature.itemRarity} />
            <Line right={creature.itemRarity} color={rarityColor(creature.itemRarity)} />
            {creature.clone && (
                <div className={styles.tipBlock}>
                    {DNF_TEXT.cloneLabel}: {creature.clone.itemName}
                </div>
            )}
        </>
    );
}

export function artifactTip(artifact: DnfCreature['artifacts'][number], colorName: string): ReactNode {
    return (
        <>
            <Head name={artifact.itemName} rarity={artifact.itemRarity} />
            <Line left={colorName} right={artifact.itemRarity} color={rarityColor(artifact.itemRarity)} />
        </>
    );
}
