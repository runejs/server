import type { ItemConfiguration } from '@engine/config/item-config';

/**
 * One entry of one file under data/config/items: an item, or a preset from the file's `presets` block.
 */
export interface ConfiguredEntry {
    key: string;
    /** Path relative to the items folder, e.g. `equipment/daggers.json`. */
    file: string;
    config: ItemConfiguration;
    preset: boolean;
}

export interface ScanResult {
    items: ConfiguredEntry[];
    presets: ConfiguredEntry[];
    /** Files the server's loader would fail on, or would try to parse although they are not JSON. */
    problems: { file: string; message: string }[];
}

/**
 * The client-facing facts of a configured item, as the loader resolves them from its cache block.
 */
export interface CacheItem {
    gameId: number;
    /** The configured key the id belongs to. */
    key: string;
    name: string | null;
    stackable?: boolean;
    /** Absent when the file has no value opcode; the client then uses 1. */
    value?: number;
    members?: boolean;
    tradable?: boolean;
    widgetOptions?: (string | null)[];
    worldOptions?: (string | null)[];
    bankNoteId?: number;
    bankNoteTemplate?: number;
}

export interface CacheLookup {
    get(id: number): CacheItem | null;
}

/**
 * The osrsreboxed-db item record, trimmed to the fields the draft reads.
 * @see https://github.com/0xNeffarion/osrsreboxed-db
 */
export interface WikiItem {
    id: number;
    name: string;
    incomplete: boolean;
    members: boolean;
    tradeable: boolean;
    stackable: boolean;
    noted: boolean;
    equipable: boolean;
    equipable_by_player: boolean;
    equipable_weapon: boolean;
    cost: number;
    weight: number;
    quest_item: boolean;
    release_date: string | null;
    duplicate: boolean;
    examine: string;
    wiki_name: string;
    wiki_url: string;
    equipment?: WikiEquipment | null;
    weapon?: {
        attack_speed: number;
        weapon_type: WikiWeaponType;
    } | null;
}

export interface WikiEquipment {
    attack_stab: number;
    attack_slash: number;
    attack_crush: number;
    attack_magic: number;
    attack_ranged: number;
    defence_stab: number;
    defence_slash: number;
    defence_crush: number;
    defence_magic: number;
    defence_ranged: number;
    melee_strength: number;
    ranged_strength: number;
    magic_damage: number;
    prayer: number;
    slot: WikiEquipmentSlot;
    requirements: Record<string, number> | null;
}

export type WikiEquipmentSlot =
    | 'weapon'
    | 'head'
    | 'body'
    | 'ammo'
    | 'neck'
    | 'feet'
    | 'legs'
    | 'ring'
    | 'hands'
    | '2h'
    | 'cape'
    | 'shield';

export type WikiWeaponType =
    | 'slash_sword'
    | 'stab_sword'
    | 'thrown'
    | 'crossbow'
    | 'blunt'
    | 'bow'
    | 'spear'
    | 'pickaxe'
    | '2h_sword'
    | 'axe'
    | 'staff'
    | 'scythe'
    | 'spiked'
    | 'claw'
    | 'polearm'
    | 'unarmed'
    | 'banner'
    | 'whip'
    | 'gun'
    | 'polestaff'
    | 'chinchompas'
    | 'salamander'
    | 'bladed_staff'
    | 'powered_staff'
    | 'bludgeon'
    | 'bulwark'
    | 'partisan';

export interface WikiSearchEntry {
    id: number;
    name: string;
    type: 'normal' | 'noted' | 'placeholder';
    duplicate: boolean;
}

/**
 * The attack style tables in data/config/combat-styles.json, as far as validation reads them.
 */
export type CombatStyles = Record<
    string,
    {
        animations?: { attack?: Record<string, number>; block?: number };
        styles: { name: string; animation: string }[];
    }
>;
