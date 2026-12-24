import type { ItemConfig } from '@engine/cache/item-codec';
import { type CacheRef, type RefResolver, nativeRefsOnly, refKeys } from '@engine/config/cache-refs';
import type { ItemCacheConfiguration } from '@engine/config/item-cache-config';
import { NOTED_SUFFIX, NOTE_TEMPLATE_KEY, definitionFromCacheBlock, noteDefinition } from '@engine/config/item-cache-config';
import { type ItemEdit, applyItemEdit } from '@engine/config/item-edits';
import type { ItemRegistry } from '@engine/config/item-registry';
import { type ModSource, definedKeyProblem, namedKeyProblem } from '@engine/mods/content';
import { ModError } from '@engine/mods/manifest';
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
    | 'banner'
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

/**
 * How an item is worn, where its slot has more than one way. Head items hide some of the wearer's own head: a `hat`
 * nothing, a `medium_helmet` the hair, a `helmet` hair and beard, a `mask` the beard (the cache says which, as the
 * hair and jaw slots an item takes). Torso: a `full_top` hides the arms. Main hand: a `two_handed` weapon takes the shield.
 */
export type EquipmentType = 'hat' | 'medium_helmet' | 'helmet' | 'mask' | 'torso' | 'full_top' | 'one_handed' | 'two_handed';

/** What of the wearer's own head shows under a head item of `type` (none: nothing worn). */
export const headShows = (worn: boolean, type: EquipmentType | undefined): { hair: boolean; beard: boolean } => {
    if (!worn) {
        return { hair: true, beard: true };
    }
    // An item of no type is read as a medium helmet, as it always was: hair hidden, beard shown
    return { hair: type === 'hat' || type === 'mask', beard: type !== 'helmet' && type !== 'mask' };
};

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
     * What a ranged weapon fires from the quiver: the group tag of its ammunition, e.g. `arrows`, or several, or items by key.
     */
    ammunition?: string | string[];
    /**
     * The weapon's special attack: the energy it costs, in percent, and the key of the plugin that performs it.
     */
    special_attack?: { energy: number; key: string };
    /**
     * The sound of a swing with this weapon, when it is not the one its weapon style plays (a longbow's): a sound
     * effect's id, resolved from the config's number or key (WeaponInfoConfig).
     */
    attack_sound?: number;
    /**
     * Whether the weapon is a bane of demons: its melee maximum hit is three fifths higher against an NPC whose
     * combat block says `demon` (Silverlight).
     */
    demonbane?: boolean;
}

/** A weapon's info as a config writes it: its attack sound by number (the 435's) or key (a mod's), resolved at load. */
export type WeaponInfoConfig = Omit<WeaponInfo, 'attack_sound'> & { attack_sound?: CacheRef };

export interface ItemMetadata {
    [key: string]: unknown;

    consume_effects?: {
        replaced_by?: string;
        clock: string; // Name of timer to be used for cooldown
        skills?: {
            [key in SkillName]?: number | [number, number] | { base: number; percent: number };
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
    /** What it weighs while worn, in kilograms, where that is not what it weighs in the pack. */
    wornWeight?: number;
}

export interface ItemPresetConfiguration {
    [key: string]: ItemConfiguration;
}

export interface ItemConfiguration {
    extends?: string | string[];
    examine?: string;
    tradable?: boolean;
    variations?: ({ suffix: string } & ItemConfiguration)[];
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
        worn_weight?: number;
        skill_bonuses?: SkillBonuses;
        weapon_info?: WeaponInfoConfig;
    };
    metadata?: ItemMetadata;
    /**
     * What the client sees. An entry with a cache block is an item; one without is only a base for its
     * variations, which carry their own. The block is atomic: a variation's replaces its base's whole.
     */
    cache?: ItemCacheConfiguration;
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
    /** From the cache block; 0 when the block gives none (the client itself then shows 1). */
    value: number = 0;
    groups: string[] = [];
    members: boolean = false;
    groundOptions: string[] = [];
    inventoryOptions: string[] = [];
    teamId: number;
    /** On a note: the item it is a note of. */
    bankNoteId: number;
    bankNoteTemplate: number;
    stackableIds: number[];
    stackableAmounts: number[];
    /** The definition the client reads, as the cache build encodes it. */
    definition: ItemConfig;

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
 * An item as the server serves it, by key or game id: a game id finds its key through the registry, and a key with no
 * entry of its own its `:0` variation (a base whose variations hold the ids). Everything, the client-facing fields
 * included, comes from the config's `cache` block; the game cache is never read for items.
 */
export const resolveItem = (
    itemKey: number | string,
    { items, itemIds }: { items: Record<string, ItemDetails>; itemIds: Record<number, string> },
): ItemDetails | null => {
    const key = typeof itemKey === 'number' ? itemIds[itemKey] : itemKey;
    const item = key ? (items[key] ?? items[`${key}:0`]) : undefined;
    return item ? new ItemDetails(item) : null;
};

export function translateItemConfig(key: string | undefined, config: ItemConfiguration): any {
    return {
        key,
        extends: config.extends || undefined,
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
                  wornWeight: config.equipment_data?.worn_weight,
              }
            : undefined,
        metadata: config.metadata ? { ...config.metadata } : {},
    };
}

/**
 * A key that starts with three underscores is a comment; the loader skips it.
 */
export const isCommentKey = (key: string): boolean => key.startsWith('___');

export interface LoadedItems {
    items: { [key: string]: ItemDetails };
    itemIds: { [key: number]: string };
    itemPresets: ItemPresetConfiguration;
    itemGroups: Record<string, Record<string, boolean>>;
}

interface ResolvedEntry {
    key: string;
    details: any;
    cache: ItemCacheConfiguration;
}

const withPresets = (item: any, presets: ItemPresetConfiguration): any => {
    let resolved = item;
    if (resolved?.extends) {
        const extensions = typeof resolved.extends === 'string' ? [resolved.extends] : resolved.extends;
        for (const extKey of extensions) {
            const extensionItem = presets[extKey];
            if (extensionItem) {
                resolved = deepMerge(resolved, translateItemConfig(undefined, extensionItem));
            }
        }
    }
    return resolved;
};

/**
 * Reads every item file under `path` into the server's item details, giving each item its id from the registry,
 * which assigns one to any key it has not seen. An item's server-side fields merge over its presets and a
 * variation's over its base's; the `cache` block does not merge, a variation's replaces its base's. An item
 * whose block says `noted` also yields `<key>:noted`, the note the bank hands out for it.
 */
/**
 * @param overlay Live edits by key (see item-edits.ts), laid over the configs as they are read: what the server holds
 * is then what a build from the files gives once the edits are folded into them.
 * @param additions Items added live (see item-additions.ts), read as entries beside the files' (the registry must
 * already know their ids). A key the files define too has been folded into them, and the files' entry is used.
 */
/** An item's equipment data with its weapon's attack sound resolved to an id, or nothing when it names none. */
const resolvedAttackSound = (key: string, details: any, ref: RefResolver): { equipmentData?: unknown } => {
    const weaponInfo = details.equipmentData?.weaponInfo as WeaponInfoConfig | undefined;
    if (weaponInfo?.attack_sound === undefined) {
        return {};
    }
    return {
        equipmentData: {
            ...details.equipmentData,
            weaponInfo: { ...weaponInfo, attack_sound: ref('sounds', weaponInfo.attack_sound, `${key}'s attack sound`) },
        },
    };
};

export async function loadItemConfigurations(
    path: string,
    registry: ItemRegistry,
    overlay: Record<string, ItemEdit> = {},
    additions: Record<string, ItemConfiguration> = {},
    mods: ModSource[] = [],
    /** Resolves the models a cache block names by key (cache-refs). */
    ref: RefResolver = nativeRefsOnly,
): Promise<LoadedItems> {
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
            } else if (!isCommentKey(key)) {
                itemConfigurations[key] = itemConfigs[key] as ItemConfiguration;
            }
        });
    });

    const modItemOwner = new Map<string, string>();
    // Each mod's items, in load order: its own keys only, never one the game or another mod already defines, and its
    // presets named only from the namespaces it may see.
    const problems: string[] = [];
    for (const source of mods) {
        for (const itemConfigs of await loadConfigurationFiles<ItemConfiguration>(source.dir)) {
            for (const [key, config] of Object.entries(itemConfigs)) {
                if (isCommentKey(key)) {
                    continue;
                }
                if (key === 'presets') {
                    for (const presetKey of Object.keys(config as ItemPresetConfiguration)) {
                        const problem = definedKeyProblem(source, presetKey, 'its item presets');
                        problem ? problems.push(problem) : (itemPresets[presetKey] = (config as ItemPresetConfiguration)[presetKey]);
                    }
                    continue;
                }
                // A mod's own config adds server facts to an item its import defines: the key twice in one mod, exactly
                // one of the two with the cache block, is one item (docs/MODS.md#config)
                const before = itemConfigurations[key];
                const incoming = config as ItemConfiguration;
                if (before && modItemOwner.get(key) === source.namespace && !!before.cache !== !!incoming.cache) {
                    const [cached, server] = before.cache ? [before, incoming] : [incoming, before];
                    itemConfigurations[key] = { ...cached, ...server, cache: cached.cache };
                    continue;
                }
                const problem =
                    definedKeyProblem(source, key, 'its items') ??
                    (before ? `${source.namespace} defines ${key}, which is already an item` : null);
                if (problem) {
                    problems.push(problem);
                    continue;
                }
                const { model, wear } = (config as ItemConfiguration).cache ?? {};
                const modelRefs = [
                    model?.inventory,
                    ...(wear?.male ?? []),
                    ...(wear?.female ?? []),
                    ...(wear?.male_head ?? []),
                    ...(wear?.female_head ?? []),
                ];
                for (const named of refKeys(modelRefs)) {
                    const modelProblem = namedKeyProblem(source, named, `${key}'s models`);
                    if (modelProblem) {
                        problems.push(modelProblem);
                    }
                }
                for (const named of refKeys([(config as ItemConfiguration).equipment_data?.weapon_info?.attack_sound])) {
                    const soundProblem = namedKeyProblem(source, named, `${key}'s attack sound`);
                    if (soundProblem) {
                        problems.push(soundProblem);
                    }
                }
                for (const preset of [(config as ItemConfiguration).extends ?? []].flat()) {
                    const named = namedKeyProblem(source, preset, `${key}'s extends`);
                    if (named) {
                        problems.push(named);
                    }
                }
                itemConfigurations[key] = config as ItemConfiguration;
                modItemOwner.set(key, source.namespace);
            }
        }
    }
    if (problems.length) {
        throw new ModError(problems);
    }

    for (const [key, config] of Object.entries(additions)) {
        itemConfigurations[key] ??= config;
    }

    for (const [key, edit] of Object.entries(overlay)) {
        if (!itemConfigurations[key]) {
            throw new Error(`An edit names ${key}, which is not an item's own entry in the configs.`);
        }
        itemConfigurations[key] = applyItemEdit(itemConfigurations[key], edit);
    }

    const entries: ResolvedEntry[] = [];
    const entryKeys = new Set<string>();
    const push = (key: string, details: any, cache: ItemCacheConfiguration | undefined): void => {
        if (!cache) {
            return;
        }
        if (entryKeys.has(key)) {
            logger.warn(`Duplicate item key ${key} found - the item was not loaded.`);
            return;
        }
        entries.push({ key, details, cache });
        entryKeys.add(key);
    };

    Object.entries(itemConfigurations).forEach(([key, itemConfig]) => {
        const base = withPresets(translateItemConfig(key, itemConfig), itemPresets);
        push(key, base, itemConfig.cache);

        if (!itemConfig.cache && !itemConfig.variations?.length) {
            logger.warn(`Item ${key} has no cache block and no variations; it is not an item the client can see.`);
        }

        for (const subItem of itemConfig.variations ?? []) {
            const subKey = subItem.suffix ? `${key}:${subItem.suffix}` : key;
            const baseCopy = JSON.parse(JSON.stringify(translateItemConfig(key, itemConfig)));
            const subBase = JSON.parse(JSON.stringify(translateItemConfig(subKey, subItem)));
            const details = withPresets(deepMerge(subBase, baseCopy), itemPresets);
            const cache = subItem.cache ?? itemConfig.cache;
            if (!cache) {
                logger.warn(`Item ${subKey} has no cache block on itself or its base; it is not an item the client can see.`);
                continue;
            }
            push(subKey, details, cache);
        }
    });

    // Every key gets its id before any key is looked up, so a stack variant may name an item defined later. A new key
    // takes the lowest number free (docs/MODS.md#numbering).
    for (const entry of entries) {
        registry.assign(entry.key);
        if (entry.cache.noted) {
            registry.assign(`${entry.key}${NOTED_SUFFIX}`);
        }
    }

    const resolveKey =
        (from: string) =>
        (key: string): number => {
            const id = registry.idOf(key);
            if (id === undefined || !entryKeys.has(key)) {
                throw new Error(`Item ${from} refers to ${key}, which is not a configured item.`);
            }
            return id;
        };

    const templateId = registry.idOf(NOTE_TEMPLATE_KEY);

    for (const entry of entries) {
        const gameId = registry.idOf(entry.key) as number;
        const definition = definitionFromCacheBlock(gameId, entry.cache, resolveKey(entry.key), ref);
        const item: ItemDetails = Object.assign(new ItemDetails(), {
            ...entry.details,
            ...resolvedAttackSound(entry.key, entry.details, ref),
            gameId,
            name: entry.cache.name ?? '',
            value: entry.cache.value ?? 0,
            stackable: Boolean(entry.cache.stackable),
            members: Boolean(entry.cache.members),
            groundOptions: definition.worldOptions ?? [],
            inventoryOptions: definition.widgetOptions ?? [],
            teamId: definition.teamId,
            stackableIds: definition.stackableIds,
            stackableAmounts: definition.stackableAmounts,
            definition,
        });
        items[entry.key] = item;
        itemIds[gameId] = entry.key;
        for (const group of item.groups ?? []) {
            if (!itemGroups[group]) {
                itemGroups[group] = {};
            }
            itemGroups[group][entry.key] = true;
        }

        if (entry.cache.noted) {
            if (templateId === undefined) {
                throw new Error(`Item ${entry.key} can be noted, but ${NOTE_TEMPLATE_KEY} is not a configured item.`);
            }
            const noteKey = `${entry.key}${NOTED_SUFFIX}`;
            const noteId = registry.idOf(noteKey) as number;
            const note = Object.assign(new ItemDetails(), {
                key: noteKey,
                gameId: noteId,
                name: item.name,
                examine: item.examine,
                tradable: item.tradable,
                value: item.value,
                members: item.members,
                stackable: true,
                groups: [],
                metadata: {},
                groundOptions: [],
                inventoryOptions: [],
                bankNoteId: gameId,
                bankNoteTemplate: templateId,
                definition: noteDefinition(noteId, gameId, templateId),
            });
            items[noteKey] = note;
            itemIds[noteId] = noteKey;
        }
    }

    return { items, itemIds, itemPresets, itemGroups };
}
