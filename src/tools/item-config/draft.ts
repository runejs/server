import type { EquipmentSlot, EquipmentType, ItemConfiguration, WeaponAnimations, WeaponStyle } from '@engine/config/item-config';
import type { CacheItem, WikiEquipmentSlot, WikiItem, WikiWeaponType } from './types';

/**
 * Turns an OSRS wiki record into the item config the server reads, following data/config/items/EQUIPMENT.md:
 * every bonus written including zeros, the wiki's two-handed slot expressed as main_hand + two_handed, the
 * bonuses ranged and magic will read later filled in now. The mapping tables are the ones the item-config-generator
 * web app used, corrected where they disagreed with the server.
 */

export interface DraftInput {
    wiki: WikiItem;
    /** The configured item with the wiki's id, or null when no item has that id, which after the import means the 435 cache had none. */
    cache: CacheItem | null;
    /** The entry configured with this id, which the draft starts from and is meant to replace. */
    existing: { key: string; file: string; config?: ItemConfiguration }[];
    /** Attack and block animations another configured weapon of the same style already uses. */
    styleAnimations?: (style: WeaponStyle) => { source: string; animations: WeaponAnimations } | null;
    key?: string;
    extends?: string | string[];
}

export interface Draft {
    key: string;
    config: ItemConfiguration;
    /** What a person has to decide or check before the draft is written. */
    notes: string[];
}

const SLOT_BY_WIKI_SLOT: Record<WikiEquipmentSlot, EquipmentSlot> = {
    '2h': 'main_hand',
    ammo: 'quiver',
    body: 'torso',
    cape: 'back',
    feet: 'feet',
    hands: 'hands',
    head: 'head',
    legs: 'legs',
    neck: 'neck',
    ring: 'ring',
    shield: 'off_hand',
    weapon: 'main_hand',
};

const STYLE_BY_WIKI_TYPE: Partial<Record<WikiWeaponType, WeaponStyle>> = {
    '2h_sword': '2h_sword',
    axe: 'axe',
    banner: 'banner',
    blunt: 'hammer',
    bow: 'bow',
    claw: 'claws',
    crossbow: 'crossbow',
    gun: 'gun',
    pickaxe: 'pickaxe',
    polearm: 'halberd',
    polestaff: 'polestaff',
    scythe: 'scythe',
    slash_sword: 'slash_sword',
    spear: 'spear',
    spiked: 'mace',
    stab_sword: 'dagger',
    staff: 'magical_staff',
    thrown: 'darts',
    unarmed: 'unarmed',
    whip: 'whip',
};

const METALS = ['bronze', 'iron', 'steel', 'black', 'white', 'mithril', 'adamant', 'rune', 'dragon'];
/**
 * Words that make an item metal equipment, so that "Black platebody" is black metal and "Black d'hide body" or
 * "Black robe" is not.
 */
const METAL_CLASSES = [
    'helm',
    'platebody',
    'chainbody',
    'platelegs',
    'plateskirt',
    'shield',
    'kiteshield',
    'boots',
    'gauntlets',
    'dagger',
    'sword',
    'scimitar',
    'longsword',
    'mace',
    'battleaxe',
    'warhammer',
    '2h',
    'spear',
    'halberd',
    'claws',
    'pickaxe',
    'axe',
    'hatchet',
    'arrow',
    'arrows',
    'arrowtips',
    'dart',
    'darts',
    'knife',
    'knives',
    'javelin',
    'javelins',
    'bolts',
    'thrownaxe',
    'brutal',
    'hasta',
    'sickle',
];

export const itemKey = (name: string): string => {
    const words = name
        .toLowerCase()
        .replace(/\+/g, ' plus ')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return `rs:${words}`;
};

export const wikiId = (wikiUrl: string): string | undefined => {
    const match = /\/w\/([^#?]+)/.exec(wikiUrl);
    return match ? decodeURIComponent(match[1]) : undefined;
};

export const draftItem = (input: DraftInput): Draft => {
    const { wiki, cache, existing } = input;
    const notes: string[] = [];
    const key = input.key ?? existing[0]?.key ?? itemKey(wiki.name);

    if (!cache) {
        notes.push(`No item has id ${wiki.id}: it was not in the 435 cache, so this item did not exist in this revision. Do not write it.`);
    } else if (cache.name && cache.name.toLowerCase() !== wiki.name.toLowerCase()) {
        notes.push(`Id ${wiki.id} is named "${cache.name}" here but the wiki calls it "${wiki.name}". Check the id.`);
    }
    for (const owner of existing) {
        notes.push(`Id ${wiki.id} is ${owner.key} in ${owner.file}; the draft keeps its cache block and is meant to replace it there.`);
    }
    if (wiki.incomplete) {
        notes.push('The wiki marks this record incomplete; check every number against the wiki page.');
    }
    if (wiki.duplicate) {
        notes.push('The wiki marks this record a duplicate of another id; make sure this is the id the server uses.');
    }

    const base = existing[0]?.config;
    const config: ItemConfiguration = {
        ...(base?.extends ? { extends: base.extends } : {}),
        examine: wiki.examine,
        tradable: wiki.tradeable,
        weight: wiki.weight,
        ...(base?.cache ? { cache: base.cache } : {}),
    };
    if (input.extends) {
        config.extends = input.extends;
        notes.push('The preset is merged under the item; fields the preset already sets can be removed from the item.');
    }
    if (wiki.equipable_by_player && wiki.equipment) {
        config.equippable = true;
        const equipment = wiki.equipment;
        const slot = SLOT_BY_WIKI_SLOT[equipment.slot];
        const type = equipmentType(equipment.slot, notes);
        config.groups = groups(wiki, slot);
        config.equipment_data = {
            equipment_slot: slot,
            ...(type ? { equipment_type: type } : {}),
            ...(equipment.requirements ? { requirements: { skills: equipment.requirements } } : {}),
            offensive_bonuses: {
                ...(wiki.weapon ? { speed: wiki.weapon.attack_speed } : {}),
                stab: equipment.attack_stab,
                slash: equipment.attack_slash,
                crush: equipment.attack_crush,
                magic: equipment.attack_magic,
                ranged: equipment.attack_ranged,
            },
            defensive_bonuses: {
                stab: equipment.defence_stab,
                slash: equipment.defence_slash,
                crush: equipment.defence_crush,
                magic: equipment.defence_magic,
                ranged: equipment.defence_ranged,
            },
            skill_bonuses: {
                strength: equipment.melee_strength,
                prayer: equipment.prayer,
                ranged_strength: equipment.ranged_strength,
                magic_damage: equipment.magic_damage,
            },
        };
        if (wiki.weapon) {
            const style = STYLE_BY_WIKI_TYPE[wiki.weapon.weapon_type];
            if (!style) {
                notes.push(
                    `The wiki weapon type "${wiki.weapon.weapon_type}" has no server style; pick one from combat-styles.json and add weapon_info by hand.`,
                );
            } else {
                config.equipment_data.weapon_info = { style };
                const shared = input.styleAnimations?.(style);
                if (shared) {
                    config.equipment_data.weapon_info.animations = shared.animations;
                    notes.push(`Animations copied from ${shared.source}, the configured ${style} nearest to hand; watch them on a player.`);
                } else {
                    notes.push(
                        `No configured ${style} has animations yet; take starting ids from EQUIPMENT.md and watch them on a player.`,
                    );
                }
            }
        }
    } else if (wiki.equipable) {
        notes.push('The wiki marks this equipable but gives no equipment stats; equipment_data has to be written by hand.');
    }

    const id = wikiId(wiki.wiki_url);
    if (id) {
        config.metadata = { wikiId: id };
    }

    return { key, config, notes };
};

const equipmentType = (slot: WikiEquipmentSlot, notes: string[]): EquipmentType | undefined => {
    switch (slot) {
        case '2h':
            return 'two_handed';
        case 'weapon':
            return 'one_handed';
        case 'head':
            notes.push(
                'Set equipment_type by what it hides of the head: "hat" nothing, "medium_helmet" the hair (med helms, coifs), "helmet" hair and beard (full helms), "mask" the beard.',
            );
            return undefined;
        case 'body':
            notes.push('Set equipment_type: "full_top" if it hides the arms (platebodies), "torso" if not (chainbodies, leather).');
            return undefined;
        default:
            return undefined;
    }
};

/**
 * The tags EQUIPMENT.md asks for: `equipment`, `weapon` for weapons, the slot, the metal, and the class, which
 * for most names is the last word.
 */
const groups = (wiki: WikiItem, slot: EquipmentSlot): string[] => {
    const words = wiki.name
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean);
    const tags = ['equipment'];
    if (wiki.weapon) {
        tags.push('weapon');
    }
    tags.push(slot);
    if (METALS.includes(words[0]) && words.some(word => METAL_CLASSES.includes(word))) {
        tags.push(`${words[0]}_metal`);
    }
    const cls = words[words.length - 1];
    if (cls && !tags.includes(cls)) {
        tags.push(cls);
    }
    return tags;
};
