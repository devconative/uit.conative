import { useState, type ReactNode } from 'react';
import type { DnfAvatarItem, DnfCharacterResponse, DnfCreature, DnfEquipment, DnfEquipmentItem, DnfOath, DnfTune } from '@interfaces';
import { useDnfCharacter } from '../../api';
import { CharacterImage, ItemIcon, rarityColor } from './ItemIcon';
import { Link } from './Link';
import { ARTIFACT_COLOR_NAME, DNF_TEXT, dnfErrorText } from './texts';
import styles from './dnf.module.css';

type Tab = keyof typeof DNF_TEXT.tabs;
const TABS: Tab[] = ['inventory', 'oath', 'avatar', 'creature'];

/** 왼쪽 열은 방어구 칸, 나머지는 오른쪽 열(API가 준 칸만 그린다) */
const LEFT_EQUIP_SLOTS = ['SHOULDER', 'JACKET', 'PANTS', 'WAIST', 'SHOES'];
const LEFT_AVATAR_SLOTS = ['HEADGEAR', 'HAIR', 'FACE', 'BREAST', 'SKIN'];

const TUNE_MARK = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'];

const EMBLEM_COLOR: [string, string][] = [
    ['RED', '#e5484d'],
    ['붉은', '#e5484d'],
    ['BLUE', '#3e8bff'],
    ['푸른', '#3e8bff'],
    ['GREEN', '#3ec46d'],
    ['초록', '#3ec46d'],
    ['노란', '#f5c518'],
    ['YELLOW', '#f5c518'],
    ['플래티넘', '#cfd6e4'],
    ['PLATINUM', '#cfd6e4']
];

function emblemColor(slotColor: string): string {
    return EMBLEM_COLOR.find(([key]) => slotColor.includes(key))?.[1] ?? '#8890a0';
}

function artifactColor(slotColor: string): string {
    return emblemColor(slotColor);
}

function Empty({ children }: { children: ReactNode }) {
    return <p className={styles.empty}>{children}</p>;
}

function Stage({ left, right, center }: { left: ReactNode; right: ReactNode; center: ReactNode }) {
    return (
        <div className={styles.stage}>
            <div className={styles.col}>{left}</div>
            <div className={styles.center}>{center}</div>
            <div className={styles.col}>{right}</div>
        </div>
    );
}

function TuneBadge({ tune }: { tune: DnfTune | null }) {
    const level = tune?.level ?? 0;
    return level > 0 ? <span className={styles.tune}>{TUNE_MARK[level] ?? level}</span> : null;
}

function PointCell({ value }: { value: number | null | undefined }) {
    return <span className={styles.pt}>{value != null ? `${value}pt` : ''}</span>;
}

function ItemRow({ item }: { item: DnfEquipmentItem }) {
    return (
        <li className={styles.row}>
            <ItemIcon src={item.imageUrl} title={item.itemName} rarity={item.itemRarity} />
            <span className={styles.rowBody}>
                {item.reinforce > 0 && (
                    <span className={item.amplificationName ? styles.amp : styles.plus} title={item.amplificationName ?? undefined}>
                        +{item.reinforce}
                    </span>
                )}
                {item.refine > 0 && <span className={styles.refine}>({item.refine})</span>}
                <TuneBadge tune={item.tune} />
                <span className={styles.name} style={{ color: rarityColor(item.itemRarity) }}>
                    {item.itemName}
                </span>
            </span>
            <PointCell value={item.tune?.setPoint} />
        </li>
    );
}

function Inventory({ equipment, imageUrl, name }: { equipment: DnfEquipment; imageUrl: string; name: string }) {
    if (equipment.items.length === 0) return <Empty>{DNF_TEXT.noEquipment}</Empty>;
    const left = equipment.items.filter((i) => LEFT_EQUIP_SLOTS.includes(i.slotId));
    const right = equipment.items.filter((i) => !LEFT_EQUIP_SLOTS.includes(i.slotId));
    return (
        <>
            <Stage
                left={left.map((i) => (
                    <ItemIcon key={i.slotId} src={i.imageUrl} title={`${i.slotName} · ${i.itemName}`} rarity={i.itemRarity} />
                ))}
                right={right.map((i) => (
                    <ItemIcon key={i.slotId} src={i.imageUrl} title={`${i.slotName} · ${i.itemName}`} rarity={i.itemRarity} />
                ))}
                center={<CharacterImage src={imageUrl} alt={name} />}
            />
            <h3 className={styles.sectionHead}>{DNF_TEXT.equipInfo}</h3>
            {equipment.sets.map((s) => (
                <div key={s.setItemName} className={styles.setLine}>
                    <span className={styles.name} style={{ color: rarityColor(s.setItemRarityName) }}>
                        {s.setItemName}
                    </span>
                    <span className={styles.setPt}>
                        {s.setPoint?.current != null && `${s.setPoint.current}pt`}
                        {s.setPoint?.adjustedPoint ? ` · ${DNF_TEXT.adjusted} ${s.setPoint.adjustedPoint}pt` : ''}
                    </span>
                </div>
            ))}
            <ul className={styles.list}>
                {equipment.items.map((i) => (
                    <ItemRow key={i.slotId} item={i} />
                ))}
            </ul>
        </>
    );
}

function OathTab({ oath }: { oath: DnfOath }) {
    if (oath.info === null) return <Empty>{DNF_TEXT.noOath}</Empty>;
    const info = oath.info;
    return (
        <>
            <Stage
                left={oath.crystals
                    .filter((_, i) => i % 2 === 0)
                    .map((c) => (
                        <ItemIcon key={c.slotNo} src={c.imageUrl} title={c.itemName} rarity={c.itemRarity} />
                    ))}
                right={oath.crystals
                    .filter((_, i) => i % 2 === 1)
                    .map((c) => (
                        <ItemIcon key={c.slotNo} src={c.imageUrl} title={c.itemName} rarity={c.itemRarity} />
                    ))}
                center={<ItemIcon src={info.imageUrl} title={info.itemName} rarity={info.itemRarity} />}
            />
            <h3 className={styles.sectionHead}>{DNF_TEXT.oathInfo}</h3>
            {oath.setInfo && (
                <div className={styles.setLine}>
                    <span className={styles.name}>{oath.setInfo.setName}</span>
                    <span className={styles.setPt}>{oath.setInfo.setPoint?.current != null && `${oath.setInfo.setPoint.current}pt`}</span>
                </div>
            )}
            <ul className={styles.list}>
                <li className={styles.row}>
                    <ItemIcon src={info.imageUrl} title={info.itemName} rarity={info.itemRarity} />
                    <span className={styles.rowBody}>
                        <span className={styles.name} style={{ color: rarityColor(info.itemRarity) }}>
                            {info.itemName}
                        </span>
                    </span>
                    <PointCell value={info.setPoint} />
                </li>
                {oath.crystals.map((c) => (
                    <li key={c.slotNo} className={styles.row}>
                        <ItemIcon src={c.imageUrl} title={c.itemName} rarity={c.itemRarity} />
                        <span className={styles.rowBody}>
                            <TuneBadge tune={c.tune} />
                            <span className={styles.name} style={{ color: rarityColor(c.itemRarity) }}>
                                {c.itemName}
                            </span>
                        </span>
                        <PointCell value={c.tune?.setPoint} />
                    </li>
                ))}
            </ul>
        </>
    );
}

function AvatarSlot({ item }: { item: DnfAvatarItem }) {
    const title = `${item.slotName} · ${item.itemName}${item.clone ? ` (${DNF_TEXT.cloneLabel}: ${item.clone.itemName})` : ''}`;
    return (
        <span className={styles.avatarSlot}>
            {/* 클론 아바타는 아이템 그림이 "CLONE" 상자라, 겉모습인 클론 대상 그림을 보여 준다 */}
            <ItemIcon src={item.clone?.imageUrl ?? item.imageUrl} title={title} rarity={item.itemRarity} />
            <span className={styles.emblems}>
                {item.emblems.map((e) => (
                    <span key={e.slotNo} className={styles.emblemDot} style={{ background: emblemColor(e.slotColor) }} title={e.itemName} />
                ))}
            </span>
        </span>
    );
}

function AvatarTab({ avatar, imageUrl, name }: { avatar: DnfAvatarItem[]; imageUrl: string; name: string }) {
    if (avatar.length === 0) return <Empty>{DNF_TEXT.noAvatar}</Empty>;
    return (
        <Stage
            left={avatar
                .filter((a) => LEFT_AVATAR_SLOTS.includes(a.slotId))
                .map((a) => (
                    <AvatarSlot key={a.slotId} item={a} />
                ))}
            right={avatar
                .filter((a) => !LEFT_AVATAR_SLOTS.includes(a.slotId))
                .map((a) => (
                    <AvatarSlot key={a.slotId} item={a} />
                ))}
            center={<CharacterImage src={imageUrl} alt={name} />}
        />
    );
}

function CreatureTab({ creature }: { creature: DnfCreature | null }) {
    if (creature === null) return <Empty>{DNF_TEXT.noCreature}</Empty>;
    return (
        <div className={styles.creature}>
            <div className={styles.creatureMain}>
                <ItemIcon src={creature.imageUrl} title={creature.itemName} rarity={creature.itemRarity} />
                <div className={styles.creatureText}>
                    <span className={styles.name} style={{ color: rarityColor(creature.itemRarity) }}>
                        {creature.itemName}
                    </span>
                    {creature.clone && (
                        <span className={styles.sub}>
                            {DNF_TEXT.cloneLabel}: {creature.clone.itemName}
                        </span>
                    )}
                </div>
            </div>
            <ul className={styles.list}>
                {creature.artifacts.map((a) => (
                    <li key={a.slotColor} className={styles.row}>
                        <ItemIcon src={a.imageUrl} title={a.itemName} rarity={a.itemRarity} dot={artifactColor(a.slotColor)} />
                        <span className={styles.rowBody}>
                            <span className={styles.artifactColor} style={{ color: artifactColor(a.slotColor) }}>
                                {ARTIFACT_COLOR_NAME[a.slotColor] ?? a.slotColor}
                            </span>
                            <span className={styles.name} style={{ color: rarityColor(a.itemRarity) }}>
                                {a.itemName}
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function Window({ data }: { data: DnfCharacterResponse }) {
    const [tab, setTab] = useState<Tab>('inventory');
    const { basic } = data;
    return (
        <div className={styles.window}>
            <div className={styles.winHead}>
                <div className={styles.winName}>{basic.characterName}</div>
                <div className={styles.winMeta}>
                    {basic.serverName} · Lv.{basic.level} · {basic.jobGrowName}
                </div>
                <div className={styles.winMeta}>
                    {basic.adventureName && `${DNF_TEXT.adventure} ${basic.adventureName}`}
                    {basic.adventureName && basic.fame !== null && ' · '}
                    {basic.fame !== null && `${DNF_TEXT.fame} ${basic.fame.toLocaleString('ko-KR')}`}
                </div>
            </div>
            <div className={styles.tabs} role="tablist">
                {TABS.map((t) => (
                    <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tab === t}
                        className={tab === t ? styles.tabOn : styles.tab}
                        onClick={() => setTab(t)}
                    >
                        {DNF_TEXT.tabs[t]}
                    </button>
                ))}
            </div>
            <div className={styles.body}>
                {tab === 'inventory' && <Inventory equipment={data.equipment} imageUrl={basic.imageUrl} name={basic.characterName} />}
                {tab === 'oath' && <OathTab oath={data.oath} />}
                {tab === 'avatar' && <AvatarTab avatar={data.avatar} imageUrl={basic.imageUrl} name={basic.characterName} />}
                {tab === 'creature' && <CreatureTab creature={data.creature} />}
            </div>
        </div>
    );
}

export function Character({ serverId, characterId }: { serverId: string; characterId: string }) {
    const result = useDnfCharacter(serverId, characterId);
    return (
        <>
            <Link to="/dnf" className={styles.back}>
                {DNF_TEXT.back}
            </Link>
            {result.state === 'loading' && <p className={styles.message}>{DNF_TEXT.loading}</p>}
            {result.state === 'error' && <p className={styles.message}>{dnfErrorText(result.status, result.reason)}</p>}
            {result.state === 'ready' && <Window data={result.data} />}
        </>
    );
}
