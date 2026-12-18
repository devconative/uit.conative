import type {
    DnfAvatarItem,
    DnfCharacterBasic,
    DnfConfig,
    DnfCreature,
    DnfEquipment,
    DnfOath,
    DnfSearchItem,
    DnfSetPoint,
    DnfTune,
    NeopleAvatar,
    NeopleBasic,
    NeopleCreature,
    NeopleEquipment,
    NeopleOath,
    NeopleSearchRow,
    NeopleTune
} from '../../interfaces';

/** 네오플 응답을 우리 계약 모양으로 추린다. 이미지 주소는 네오플 이미지 서버를 가리킨다(키 불필요). */
export function createShaper(config: DnfConfig) {
    const itemImage = (itemId: string): string => `${config.imageBaseUrl}/items/${itemId}`;
    const tune = (raw: NeopleTune | undefined | null): DnfTune | null => (raw ? { level: raw.level ?? null, setPoint: raw.setPoint ?? null } : null);
    const setPoint = (raw: { current?: number; adjustedPoint?: number } | undefined): DnfSetPoint | null =>
        raw ? { current: raw.current ?? null, adjustedPoint: raw.adjustedPoint ?? null } : null;

    return {
        searchItem(row: NeopleSearchRow, serverName: string, adventureName: string | null): DnfSearchItem {
            return {
                serverId: row.serverId,
                serverName,
                characterId: row.characterId,
                characterName: row.characterName,
                level: row.level,
                jobName: row.jobName,
                jobGrowName: row.jobGrowName,
                fame: row.fame ?? null,
                adventureName,
                url: `${config.webBaseUrl}/dnf/${row.serverId}/${row.characterId}`
            };
        },

        basic(raw: NeopleBasic, serverName: string): DnfCharacterBasic {
            return {
                serverId: raw.serverId,
                serverName,
                characterId: raw.characterId,
                characterName: raw.characterName,
                level: raw.level,
                jobName: raw.jobName,
                jobGrowName: raw.jobGrowName,
                fame: raw.fame ?? null,
                adventureName: raw.adventureName,
                guildName: raw.guildName,
                imageUrl: `${config.imageBaseUrl}/servers/${raw.serverId}/characters/${raw.characterId}?zoom=${config.characterZoom}`
            };
        },

        equipment(raw: NeopleEquipment): DnfEquipment {
            return {
                items: raw.equipment.map((item) => ({
                    slotId: item.slotId,
                    slotName: item.slotName,
                    itemId: item.itemId,
                    itemName: item.itemName,
                    itemRarity: item.itemRarity,
                    itemTypeDetail: item.itemTypeDetail,
                    itemAvailableLevel: item.itemAvailableLevel,
                    itemGradeName: item.itemGradeName,
                    reinforce: item.reinforce,
                    amplificationName: item.amplificationName,
                    refine: item.refine,
                    setItemName: item.setItemName,
                    enchant: item.enchant?.status ?? [],
                    // tune은 배열이지만 장비 하나에 항목 하나다
                    tune: tune(item.tune?.[0]),
                    imageUrl: itemImage(item.itemId)
                })),
                sets: (raw.setItemInfo ?? []).map((set) => ({
                    setItemName: set.setItemName,
                    setItemRarityName: set.setItemRarityName,
                    setPoint: setPoint(set.active?.setPoint)
                }))
            };
        },

        oath(raw: NeopleOath): DnfOath {
            const oath = raw.oath;
            return {
                info: oath?.info
                    ? {
                          itemId: oath.info.itemId,
                          itemName: oath.info.itemName,
                          itemRarity: oath.info.itemRarity,
                          setPoint: oath.info.setPoint ?? null,
                          status: (oath.info.oathUpgrade?.status ?? []).map((stat) => ({ name: stat.key, value: stat.value })),
                          imageUrl: itemImage(oath.info.itemId)
                      }
                    : null,
                crystals: (oath?.crystal ?? []).map((crystal) => ({
                    slotNo: crystal.slotNo,
                    itemId: crystal.itemId,
                    itemName: crystal.itemName,
                    itemRarity: crystal.itemRarity,
                    tune: tune(crystal.tune),
                    imageUrl: itemImage(crystal.itemId)
                })),
                setInfo: oath?.setInfo
                    ? { setName: oath.setInfo.setName, setOptionName: oath.setInfo.setOptionName, setPoint: setPoint(oath.setInfo.active?.setPoint) }
                    : null
            };
        },

        avatar(raw: NeopleAvatar): DnfAvatarItem[] {
            return raw.avatar.map((item) => ({
                slotId: item.slotId,
                slotName: item.slotName,
                itemId: item.itemId,
                itemName: item.itemName,
                itemRarity: item.itemRarity,
                clone: item.clone ? { itemId: item.clone.itemId, itemName: item.clone.itemName, imageUrl: itemImage(item.clone.itemId) } : null,
                emblems: (item.emblems ?? []).map((emblem) => ({
                    slotNo: emblem.slotNo,
                    slotColor: emblem.slotColor,
                    itemId: emblem.itemId,
                    itemName: emblem.itemName,
                    itemRarity: emblem.itemRarity,
                    imageUrl: itemImage(emblem.itemId)
                })),
                optionAbility: item.optionAbility,
                imageUrl: itemImage(item.itemId)
            }));
        },

        creature(raw: NeopleCreature): DnfCreature | null {
            const creature = raw.creature;
            if (creature === null) return null;
            return {
                itemId: creature.itemId,
                itemName: creature.itemName,
                itemRarity: creature.itemRarity,
                clone: creature.clone ? { itemId: creature.clone.itemId, itemName: creature.clone.itemName, imageUrl: itemImage(creature.clone.itemId) } : null,
                artifacts: creature.artifact.map((artifact) => ({
                    slotColor: artifact.slotColor,
                    itemId: artifact.itemId,
                    itemName: artifact.itemName,
                    itemRarity: artifact.itemRarity,
                    imageUrl: itemImage(artifact.itemId)
                })),
                imageUrl: itemImage(creature.itemId)
            };
        }
    };
}
