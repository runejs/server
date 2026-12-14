import { deepMerge } from '@engine/util/objects';
import type { SkillName } from '@engine/world/actor/skills';
import { logger } from '@runejs/common';
import { loadConfigurationFiles } from '@runejs/common/fs';
import _ from 'lodash';

export type WeaponStyle =
    | 'axe'
    | 'hammer'
    | 'bow'
    | 'claws'
    | 'crossbow'
    | 'gun'
    | 'slash_sword'
    | '2h_sword'
    | 'pickaxe'
    | 'halberd'
    | 'polestaff'
    | 'scythe'
    | 'spear'
    | 'mace'
    | 'dagger'
    | 'magical_staff'
    | 'darts'
    | 'unarmed'
    | 'whip';

export type EquipmentSlot =
    | 'head'
    | 'back'
    | 'neck'
    | 'main_hand'
    | 'off_hand'
    | 'torso'
    | 'legs'
    | 'hands'
    | 'feet'
    | 'ring'
    | 'quiver'
    | '2h';

export const equipmentIndices = {
    head: 0,
    back: 1,
    neck: 2,
    main_hand: 3,
    torso: 4,
    off_hand: 5,
    legs: 7,
    hands: 9,
    feet: 10,
    ring: 12,
    quiver: 13,
};

export const equipmentIndex = (equipmentSlot: EquipmentSlot): number => equipmentIndices[equipmentSlot];
export const getEquipmentSlot = (index: number): EquipmentSlot =>
    Object.keys(equipmentIndices).find(key => equipmentIndices[key] === index) as EquipmentSlot;

export type EquipmentType = 'hat' | 'helmet' | 'torso' | 'full_top' | 'one_handed' | 'two_handed';

export interface ItemRequirements {
    skills?: { [key: string]: number };
    quests?: { [key: string]: number };
}

export interface OffensiveBonuses {
    speed?: number;
    stab?: number;
    slash?: number;
    crush?: number;
    magic?: number;
    ranged?: number;
}

export interface DefensiveBonuses {
    stab?: number;
    slash?: number;
    crush?: number;
    magic?: number;
    ranged?: number;
}

export interface SkillBonuses {
    [key: string]: number;
}

/**
 * The animations a weapon gives the player who wields it.
 */
export interface WeaponAnimations {
    // Attack animations keyed by the attack style table's animation names for the weapon's style
    attack: { [styleAnimation: string]: number };
    block: number;
    stand?: number;
    walk?: number;
    run?: number;
}

export interface WeaponInfo {
    style: WeaponStyle;
    animations?: WeaponAnimations;
    /**
     * How many tiles away the weapon reaches: one for most melee weapons, two for a halberd, seven for most
     * bows and ten for longbows. Beyond one tile a clear line of sight is needed as well.
     */
    attack_range?: number;
    /**
     * The group tag of the ammunition a ranged weapon fires from the quiver, e.g. `arrows`.
     */
    ammunition?: string;
    /**
     * The weapon's special attack: the energy it costs, in percent, and the key of the plugin that performs it.
     */
    special_attack?: { energy: number; key: string };
    /**
     * The sound of a swing with this weapon, when it is not the one its weapon style plays (a longbow's).
     */
    attack_sound?: number;
    /**
     * Whether the weapon is a bane of demons: its melee maximum hit is three fifths higher against an NPC whose
     * combat block says `demon` (Silverlight).
     */
    demonbane?: boolean;
}

export interface ItemMetadata {
    [key: string]: unknown;

    consume_effects?: {
        replaced_by?: string;
        clock: string; // Name of timer to be used for cooldown
        skills?: {
            [key in SkillName]: number | [number, number];
        };
        energy?: number | [number, number];
        special: boolean;
    };

    /**
     * If defined, the 'bury bones' plugin will assign experience according
     * to this value.
     */
    prayerBuryXp?: number;

    /**
     * If the full URL is `"https://oldschool.runescape.wiki/w/Bat_bones"`
     * then the value is `"Bat_bones"`.
     *
     * @example "Bat_bones"
     */
    wikiId?: string;
}

export interface EquipmentData {
    equipmentSlot: EquipmentSlot;
    equipmentType?: EquipmentType;
    requirements?: ItemRequirements;
    offensiveBonuses?: OffensiveBonuses;
    defensiveBonuses?: DefensiveBonuses;
    skillBonuses?: SkillBonuses;
    weaponInfo?: WeaponInfo;
}

export interface ItemPresetConfiguration {
    [key: string]: ItemConfiguration;
}

export interface ItemConfiguration {
    extends?: string | string[];
    game_id?: number;
    examine?: string;
    tradable?: boolean;
    variations?: [
        {
            suffix: string;
        } & ItemConfiguration,
    ];
    weight?: number;
    equippable?: boolean;
    consumable?: boolean;
    destroy?: string | boolean;
    groups?: string[];
    equipment_data?: {
        equipment_slot: EquipmentSlot;
        equipment_type?: EquipmentType;
        requirements?: ItemRequirements;
        offensive_bonuses?: OffensiveBonuses;
        defensive_bonuses?: DefensiveBonuses;
        skill_bonuses?: SkillBonuses;
        weapon_info?: WeaponInfo;
    };
    metadata?: ItemMetadata;
}

/**
 * Full server + cache details about a specific game item.
 */
export class ItemDetails {
    extends?: string | string[];
    key: string;
    gameId: number;
    name: string = '';
    examine: string = '';
    tradable: boolean = false;
    equippable: boolean = false;
    destroy?: string | boolean;
    weight: number;
    equipmentData: EquipmentData;
    metadata: ItemMetadata = {};
    consumable?: boolean;
    stackable: boolean = false;
    value: number = 0;
    groups: string[] = [];
    members: boolean = false;
    groundOptions: string[] = [];
    inventoryOptions: string[] = [];
    teamId: number;
    bankNoteId: number;
    bankNoteTemplate: number;
    stackableIds: number[];
    stackableAmounts: number[];

    public constructor(item?: ItemDetails) {
        if (item) {
            const keys = Object.keys(item);
            keys.forEach(key => (this[key] = item[key]));
        }
    }

    get lowAlchValue(): number {
        return Math.floor(this.value * 0.4);
    }

    get highAlchValue(): number {
        return Math.floor(this.lowAlchValue * 1.5);
    }

    get minimumValue(): number {
        return Math.floor(this.lowAlchValue * 0.25);
    }
}

/**
 * An item as the server serves it, by key or game id: a game id finds the last key loaded with it, a key with no
 * entry of its own its `:0` variation, and the cache's definition is merged over the config (so the cache's name,
 * stackability and the like win). The config entry is merged into, as `findItem` always has.
 */
export const resolveItem = (
    itemKey: number | string,
    {
        items,
        itemIds,
        fromCache,
    }: { items: Record<string, ItemDetails>; itemIds: Record<number, string>; fromCache: (gameId: number) => object | null | undefined },
): ItemDetails | null => {
    let gameId: number | null = typeof itemKey === 'number' ? itemKey : null;
    const key = typeof itemKey === 'number' ? itemIds[itemKey] : itemKey;
    let item: ItemDetails | undefined;
    if (key) {
        item = items[key] ?? items[`${key}:0`];
        if (item?.gameId) {
            gameId = item.gameId;
        }
    }
    if (gameId) {
        item = _.merge(item, fromCache(gameId));
    }
    return item ? new ItemDetails(item) : null;
};

export function translateItemConfig(key: string | undefined, config: ItemConfiguration): any {
    return {
        key,
        extends: config.extends || undefined,
        gameId: config.game_id,
        examine: config.examine,
        tradable: config.tradable,
        equippable: config.equippable,
        weight: config.weight,
        destroy: config.destroy || undefined,
        groups: config.groups || [],
        consumable: config.consumable,
        equipmentData: config.equipment_data
            ? {
                  equipmentType: config.equipment_data?.equipment_type || undefined,
                  equipmentSlot: config.equipment_data?.equipment_slot || undefined,
                  requirements: config.equipment_data?.requirements || undefined,
                  offensiveBonuses: config.equipment_data?.offensive_bonuses || undefined,
                  defensiveBonuses: config.equipment_data?.defensive_bonuses || undefined,
                  skillBonuses: config.equipment_data?.skill_bonuses || undefined,
                  weaponInfo: config.equipment_data?.weapon_info || undefined,
              }
            : undefined,
        metadata: config.metadata ? { ...config.metadata } : {},
    };
}

export async function loadItemConfigurations(path: string): Promise<{
    items: { [key: string]: ItemDetails };
    itemIds: { [key: number]: string };
    itemPresets: ItemPresetConfiguration;
    itemGroups: Record<string, Record<string, boolean>>;
}> {
    const itemIds: { [key: number]: string } = {};
    const items: { [key: string]: ItemDetails } = {};
    const itemGroups: Record<string, Record<string, boolean>> = {}; // Record where key is group id, and value is an array of all itemstags in group
    let itemPresets: ItemPresetConfiguration = {};

    const files = await loadConfigurationFiles<ItemConfiguration>(path);
    const itemConfigurations: Record<string, ItemConfiguration> = {};

    files.forEach(itemConfigs => {
        const itemKeys = Object.keys(itemConfigs);
        itemKeys.forEach(key => {
            if (key === 'presets') {
                itemPresets = { ...itemPresets, ...itemConfigs[key] };
            } else {
                itemConfigurations[key] = itemConfigs[key] as ItemConfiguration;
            }
        });
    });
    Object.entries(itemConfigurations).forEach(([key, itemConfig]) => {
        if (itemConfig.game_id !== undefined && !isNaN(itemConfig.game_id)) {
            itemIds[itemConfig.game_id] = key;
            let item = { ...translateItemConfig(key, itemConfig) };
            if (item?.extends) {
                let extensions = item.extends;
                if (typeof extensions === 'string') {
                    extensions = [extensions];
                }

                extensions.forEach(extKey => {
                    const extensionItem = itemPresets[extKey];
                    if (extensionItem) {
                        const preset = translateItemConfig(undefined, extensionItem);
                        item = deepMerge(item, preset);
                    }
                });
            }
            items[key] = item;
            item.groups.forEach(group => {
                if (!itemGroups[group]) {
                    itemGroups[group] = {};
                }
                itemGroups[group][key] = true;
            });
        }

        if (itemConfig.variations) {
            for (const subItem of itemConfig.variations) {
                if (!subItem.game_id) {
                    logger.warn(`Item ${key} has a variation without a game_id. Skipping.`);
                    continue;
                }

                const subKey = subItem.suffix ? key + ':' + subItem.suffix : key;
                const baseItem = JSON.parse(JSON.stringify({ ...translateItemConfig(key, itemConfig) }));
                const subBaseItem = JSON.parse(JSON.stringify({ ...translateItemConfig(subKey, subItem) }));
                itemIds[subItem.game_id] = subKey;

                if (!items[subKey]) {
                    // The variation's own fields win; the base fills in what it leaves out.
                    let item = deepMerge(subBaseItem, baseItem);
                    if (item?.extends) {
                        let extensions = item.extends;
                        if (typeof extensions === 'string') {
                            extensions = [extensions];
                        }

                        extensions.forEach(extKey => {
                            const extensionItem = itemPresets[extKey];
                            if (extensionItem) {
                                const preset = translateItemConfig(undefined, extensionItem);
                                item = deepMerge(item, preset);
                            }
                        });
                    }
                    items[subKey] = item;
                    items[subKey].groups.forEach(group => {
                        if (!itemGroups[group]) {
                            itemGroups[group] = {};
                        }
                        itemGroups[group][subKey] = true;
                    });
                } else {
                    logger.warn(`Duplicate item key ${subKey} found - the item was not loaded.`);
                }
            }
        }
    });

    return { items, itemIds, itemPresets, itemGroups };
}
