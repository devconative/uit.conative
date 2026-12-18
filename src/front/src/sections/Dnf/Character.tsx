import { useState, type ReactNode } from 'react';
import type { DnfAvatarItem, DnfCharacterResponse, DnfCreature, DnfEquipment, DnfEquipmentItem, DnfOath } from '@interfaces';
import { useDnfCharacter } from '../../api';
import { CharacterImage, EmptySlot, ItemIcon, rarityColor } from './ItemIcon';
import { Link } from './Link';
import { ARTIFACT_COLOR_NAME, DNF_TEXT, dnfErrorText } from './texts';
import { TipProvider, TipTarget } from './Tooltip';
import { artifactTip, avatarTip, cloneAvatarTip, creatureTip, crystalTip, equipTip, oathInfoTip, TUNE_MARK } from './tips';
import styles from './dnf.module.css';

type Tab = keyof typeof DNF_TEXT.tabs;
type InfoTab = keyof typeof DNF_TEXT.infoTabs;
const TABS: Tab[] = ['inventory', 'oath', 'avatar', 'creature'];

/** 게임 장비창의 칸 배치(2열). null은 비어 있는 자리 */
const LEFT_EQUIP_GRID = ['SHOULDER', 'JACKET', 'PANTS', 'WAIST', 'SHOES', null];
const RIGHT_EQUIP_GRID = ['WEAPON', 'TITLE', 'WRIST', 'AMULET', 'SUPPORT', 'RING', 'EARRING', 'MAGIC_STON'];
/** 아바타 칸 순서. API가 준 칸만 그리고, 모르는 칸은 뒤에 붙인다 */
const AVATAR_ORDER = ['HEADGEAR', 'HAIR', 'FACE', 'BREAST', 'JACKET', 'PANTS', 'WAIST', 'SHOES', 'SKIN', 'AURORA', 'AURA_SKIN', 'WEAPON'];
/** 서약 결정은 왼쪽·오른쪽 네 칸씩 두고 나머지는 아래 줄 */
const OATH_SIDE_COUNT = 4;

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

function Empty({ children }: { children: ReactNode }) {
    return <p className={styles.empty}>{children}</p>;
}

function SubTabs<T extends string>({ tabs, value, onChange }: { tabs: Record<T, string>; value: T; onChange: (next: T) => void }) {
    return (
        <div className={styles.subTabs} role="tablist">
            {(Object.keys(tabs) as T[]).map((key) => (
                <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={value === key}
                    className={value === key ? styles.subTabOn : styles.subTab}
                    onClick={() => onChange(key)}
                >
                    {tabs[key]}
                </button>
            ))}
        </div>
    );
}

function EquipSlot({ item, sets }: { item: DnfEquipmentItem | undefined; sets: DnfEquipment['sets'] }) {
    if (item === undefined) return <EmptySlot />;
    return (
        <TipTarget id={`equip-${item.slotId}`} tip={equipTip(item, sets)}>
            <ItemIcon src={item.imageUrl} title={item.itemName} rarity={item.itemRarity} />
        </TipTarget>
    );
}

function EquipGrid({ slots, equipment }: { slots: (string | null)[]; equipment: DnfEquipment }) {
    return (
        <div className={styles.slotGrid}>
            {slots.map((slotId, i) =>
                slotId === null ? (
                    <span key={`blank-${i}`} className={styles.icon} style={{ visibility: 'hidden' }} />
                ) : (
                    <EquipSlot key={slotId} item={equipment.items.find((it) => it.slotId === slotId)} sets={equipment.sets} />
                )
            )}
        </div>
    );
}

function PointCell({ value }: { value: number | null | undefined }) {
    return <span className={styles.pt}>{value != null ? `${value}pt` : ''}</span>;
}

function ListHead() {
    return (
        <div className={styles.colHead}>
            <span>{DNF_TEXT.colName}</span>
            <span>{DNF_TEXT.colInfo}</span>
        </div>
    );
}

function EquipRow({ item, sets }: { item: DnfEquipmentItem; sets: DnfEquipment['sets'] }) {
    const tuneLevel = item.tune?.level ?? 0;
    return (
        <li className={styles.row}>
            <TipTarget id={`row-${item.slotId}`} tip={equipTip(item, sets)} className={styles.rowTarget}>
                <ItemIcon src={item.imageUrl} title={item.itemName} rarity={item.itemRarity} />
                <span className={styles.rowBody}>
                    {item.reinforce > 0 && <span className={item.amplificationName ? styles.amp : styles.plus}>+{item.reinforce}</span>}
                    {item.refine > 0 && <span className={styles.refine}>({item.refine})</span>}
                    {tuneLevel > 0 && <span className={styles.tune}>{TUNE_MARK[tuneLevel] ?? tuneLevel}</span>}
                    <span className={styles.name} style={{ color: rarityColor(item.itemRarity) }}>
                        {item.itemName}
                    </span>
                </span>
            </TipTarget>
            <PointCell value={item.tune?.setPoint} />
        </li>
    );
}

function EquipInfo({ equipment }: { equipment: DnfEquipment }) {
    return (
        <>
            {equipment.sets.map((s) => (
                <div key={s.setItemName} className={styles.setBlock}>
                    <div className={styles.setLine}>
                        <span className={styles.name} style={{ color: rarityColor(s.setItemRarityName) }}>
                            {s.setItemName}
                        </span>
                        <span className={styles.setPt}>{s.setPoint?.current != null && `${s.setPoint.current}pt`}</span>
                    </div>
                    {s.setPoint?.adjustedPoint != null && (
                        <div className={styles.setSub}>
                            {DNF_TEXT.adjusted}: {s.setPoint.adjustedPoint}pt
                        </div>
                    )}
                </div>
            ))}
            <ListHead />
            <ul className={styles.list}>
                {equipment.items.map((i) => (
                    <EquipRow key={i.slotId} item={i} sets={equipment.sets} />
                ))}
            </ul>
        </>
    );
}

function OathInfo({ oath }: { oath: DnfOath }) {
    if (oath.info === null) return <Empty>{DNF_TEXT.noOath}</Empty>;
    const info = oath.info;
    return (
        <>
            {oath.setInfo && (
                <div className={styles.setBlock}>
                    <div className={styles.setLine}>
                        <span className={styles.name}>{oath.setInfo.setOptionName}</span>
                        <span className={styles.setPt}>{oath.setInfo.setPoint?.current != null && `${oath.setInfo.setPoint.current}pt`}</span>
                    </div>
                </div>
            )}
            <ListHead />
            <ul className={styles.list}>
                <li className={styles.row}>
                    <TipTarget id="oath-info" tip={oathInfoTip(info)} className={styles.rowTarget}>
                        <ItemIcon src={info.imageUrl} title={info.itemName} rarity={info.itemRarity} />
                        <span className={styles.rowBody}>
                            <span className={styles.name} style={{ color: rarityColor(info.itemRarity) }}>
                                {info.itemName}
                            </span>
                        </span>
                    </TipTarget>
                    <PointCell value={info.setPoint} />
                </li>
                {oath.crystals.map((c) => {
                    const tuneLevel = c.tune?.level ?? 0;
                    return (
                        <li key={c.slotNo} className={styles.row}>
                            <TipTarget id={`row-crystal-${c.slotNo}`} tip={crystalTip(c)} className={styles.rowTarget}>
                                <ItemIcon src={c.imageUrl} title={c.itemName} rarity={c.itemRarity} />
                                <span className={styles.rowBody}>
                                    {tuneLevel > 0 && <span className={styles.tune}>{TUNE_MARK[tuneLevel] ?? tuneLevel}</span>}
                                    <span className={styles.name} style={{ color: rarityColor(c.itemRarity) }}>
                                        {c.itemName}
                                    </span>
                                </span>
                            </TipTarget>
                            <PointCell value={c.tune?.setPoint} />
                        </li>
                    );
                })}
            </ul>
        </>
    );
}

/** 인벤토리·서약 탭 아래의 목록 창(게임처럼 두 탭에서 같은 목록을 보여 줌) */
function InfoPanel({ equipment, oath, info, onInfo }: { equipment: DnfEquipment; oath: DnfOath; info: InfoTab; onInfo: (next: InfoTab) => void }) {
    return (
        <div className={styles.info}>
            <SubTabs tabs={DNF_TEXT.infoTabs} value={info} onChange={onInfo} />
            {info === 'equip' ? (
                equipment.items.length === 0 ? (
                    <Empty>{DNF_TEXT.noEquipment}</Empty>
                ) : (
                    <EquipInfo equipment={equipment} />
                )
            ) : (
                <OathInfo oath={oath} />
            )}
        </div>
    );
}

function Inventory({ equipment, imageUrl, name }: { equipment: DnfEquipment; imageUrl: string; name: string }) {
    return (
        <div className={styles.stage}>
            <EquipGrid slots={LEFT_EQUIP_GRID} equipment={equipment} />
            <div className={styles.center}>
                <CharacterImage src={imageUrl} alt={name} />
            </div>
            <EquipGrid slots={RIGHT_EQUIP_GRID} equipment={equipment} />
        </div>
    );
}

function OathTab({ oath }: { oath: DnfOath }) {
    if (oath.info === null) return <Empty>{DNF_TEXT.noOath}</Empty>;
    const crystals = [...oath.crystals].sort((a, b) => a.slotNo - b.slotNo);
    const side = (list: typeof crystals) =>
        list.map((c) => (
            <TipTarget key={c.slotNo} id={`oath-crystal-${c.slotNo}`} tip={crystalTip(c)}>
                <ItemIcon src={c.imageUrl} title={c.itemName} rarity={c.itemRarity} />
            </TipTarget>
        ));
    return (
        <div className={`${styles.stage} ${styles.oathStage}`}>
            <div className={styles.oathSide}>{side(crystals.slice(0, OATH_SIDE_COUNT))}</div>
            <div className={styles.oathCenter}>
                <TipTarget id="oath-emblem" tip={oathInfoTip(oath.info)} className={styles.oathEmblem}>
                    <ItemIcon src={oath.info.imageUrl} title={oath.info.itemName} rarity={oath.info.itemRarity} />
                </TipTarget>
                {oath.setInfo && <span className={styles.oathSetName}>{oath.setInfo.setOptionName}</span>}
            </div>
            <div className={styles.oathSide}>{side(crystals.slice(OATH_SIDE_COUNT, OATH_SIDE_COUNT * 2))}</div>
            <div className={styles.oathBottom}>{side(crystals.slice(OATH_SIDE_COUNT * 2))}</div>
        </div>
    );
}

function AvatarSlot({ item, clone }: { item: DnfAvatarItem; clone: boolean }) {
    if (clone) {
        if (item.clone === null) return <EmptySlot />;
        return (
            <TipTarget id={`avatar-clone-${item.slotId}`} tip={cloneAvatarTip(item.slotName, item.clone.itemName, item.itemName)}>
                <ItemIcon src={item.clone.imageUrl} title={item.clone.itemName} rarity="커먼" />
            </TipTarget>
        );
    }
    return (
        <span className={styles.avatarSlot}>
            <TipTarget id={`avatar-${item.slotId}`} tip={avatarTip(item)}>
                <ItemIcon src={item.imageUrl} title={item.itemName} rarity={item.itemRarity} />
            </TipTarget>
            <span className={styles.emblems}>
                {item.emblems.map((e) => (
                    <span key={e.slotNo} className={styles.emblemDot} style={{ background: emblemColor(e.slotColor) }} />
                ))}
            </span>
        </span>
    );
}

function AvatarTab({ avatar, imageUrl, name }: { avatar: DnfAvatarItem[]; imageUrl: string; name: string }) {
    const [sub, setSub] = useState<keyof typeof DNF_TEXT.avatarTabs>('avatar');
    if (avatar.length === 0) return <Empty>{DNF_TEXT.noAvatar}</Empty>;
    const rank = (slotId: string) => (AVATAR_ORDER.includes(slotId) ? AVATAR_ORDER.indexOf(slotId) : AVATAR_ORDER.length);
    const sorted = [...avatar].sort((a, b) => rank(a.slotId) - rank(b.slotId));
    return (
        <div className={`${styles.stage} ${styles.avatarStage}`}>
            <div className={styles.center}>
                <CharacterImage src={imageUrl} alt={name} />
            </div>
            <div className={styles.avatarPanel}>
                <SubTabs tabs={DNF_TEXT.avatarTabs} value={sub} onChange={setSub} />
                <div className={`${styles.slotGrid} ${styles.avatarGrid}`}>
                    {sorted.map((a) => (
                        <AvatarSlot key={a.slotId} item={a} clone={sub === 'clone'} />
                    ))}
                </div>
            </div>
        </div>
    );
}

function CreatureTab({ creature }: { creature: DnfCreature | null }) {
    if (creature === null) return <Empty>{DNF_TEXT.noCreature}</Empty>;
    return (
        <>
            <div className={`${styles.stage} ${styles.creatureStage}`}>
                <div className={styles.creatureClone}>
                    {creature.clone && (
                        <TipTarget id="creature-clone" tip={creatureTip(creature)}>
                            <ItemIcon src={creature.clone.imageUrl} title={creature.clone.itemName} rarity={creature.itemRarity} />
                        </TipTarget>
                    )}
                </div>
                <div className={styles.center}>
                    <TipTarget id="creature" tip={creatureTip(creature)} className={styles.creatureMain}>
                        <ItemIcon src={creature.imageUrl} title={creature.itemName} rarity={creature.itemRarity} />
                    </TipTarget>
                </div>
                <div className={styles.slotGrid} style={{ gridTemplateColumns: 'auto' }}>
                    {creature.artifacts.map((a) => (
                        <TipTarget key={a.slotColor} id={`artifact-${a.slotColor}`} tip={artifactTip(a, ARTIFACT_COLOR_NAME[a.slotColor] ?? a.slotColor)}>
                            <ItemIcon src={a.imageUrl} title={a.itemName} rarity={a.itemRarity} dot={emblemColor(a.slotColor)} />
                        </TipTarget>
                    ))}
                </div>
            </div>
            <div className={styles.creatureName} style={{ color: rarityColor(creature.itemRarity) }}>
                {creature.itemName}
            </div>
            <ul className={styles.list}>
                {creature.artifacts.map((a) => (
                    <li key={a.slotColor} className={styles.row}>
                        <TipTarget
                            id={`row-artifact-${a.slotColor}`}
                            tip={artifactTip(a, ARTIFACT_COLOR_NAME[a.slotColor] ?? a.slotColor)}
                            className={styles.rowTarget}
                        >
                            <ItemIcon src={a.imageUrl} title={a.itemName} rarity={a.itemRarity} dot={emblemColor(a.slotColor)} />
                            <span className={styles.rowBody}>
                                <span className={styles.artifactColor} style={{ color: emblemColor(a.slotColor) }}>
                                    {ARTIFACT_COLOR_NAME[a.slotColor] ?? a.slotColor}
                                </span>
                                <span className={styles.name} style={{ color: rarityColor(a.itemRarity) }}>
                                    {a.itemName}
                                </span>
                            </span>
                        </TipTarget>
                    </li>
                ))}
            </ul>
        </>
    );
}

function Window({ data }: { data: DnfCharacterResponse }) {
    const [tab, setTab] = useState<Tab>('inventory');
    const [info, setInfo] = useState<InfoTab>('equip');
    const { basic } = data;
    const pick = (next: Tab) => {
        setTab(next);
        // 게임처럼 인벤토리를 누르면 장비 정보, 서약을 누르면 서약 정보가 열린다
        if (next === 'inventory') setInfo('equip');
        if (next === 'oath') setInfo('oath');
    };
    return (
        <TipProvider>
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
                            onClick={() => pick(t)}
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
                    {(tab === 'inventory' || tab === 'oath') && <InfoPanel equipment={data.equipment} oath={data.oath} info={info} onInfo={setInfo} />}
                </div>
            </div>
        </TipProvider>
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
