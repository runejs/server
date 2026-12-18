import { additionFile, isModNamespace, keyNamespace } from '@engine/config/item-additions';
import { NOTE_TEMPLATE_KEY } from '@engine/config/item-cache-config';
import type { EquipmentSlot, EquipmentType, ItemConfiguration } from '@engine/config/item-config';
import { deepMerge } from '@engine/util/objects';
import type { SkillName } from '@engine/world/actor/skills';
import { configuredKeys } from './sources';
import type { CombatStyles, ScanResult } from './types';

/**
 * What the server's loader accepts without a word but the game then gets wrong: a key defined in two files, an
 * item with no cache block, a cache block that names an item nobody configured, a preset nobody defined, a
 * weapon style or animation key the attack style tables do not know.
 */

export interface Finding {
    level: 'error' | 'warning';
    file: string;
    key?: string;
    message: string;
}

/**
 * What validate needs to know about the registry: whether a key has an id yet.
 */
export interface RegistryView {
    has(key: string): boolean;
}

// Records rather than arrays so that adding a member to the union type fails to compile here until it is listed.
const EQUIPMENT_SLOTS: Record<EquipmentSlot, true> = {
    head: true,
    back: true,
    neck: true,
    main_hand: true,
    off_hand: true,
    torso: true,
    legs: true,
    hands: true,
    feet: true,
    ring: true,
    quiver: true,
    '2h': true,
};

const EQUIPMENT_TYPES: Record<EquipmentType, true> = {
    hat: true,
    medium_helmet: true,
    helmet: true,
    mask: true,
    torso: true,
    full_top: true,
    one_handed: true,
    two_handed: true,
};

const SKILL_NAMES: Record<SkillName, true> = {
    attack: true,
    defence: true,
    strength: true,
    hitpoints: true,
    ranged: true,
    prayer: true,
    magic: true,
    cooking: true,
    woodcutting: true,
    fletching: true,
    fishing: true,
    firemaking: true,
    crafting: true,
    smithing: true,
    mining: true,
    herblore: true,
    agility: true,
    thieving: true,
    slayer: true,
    farming: true,
    runecrafting: true,
    construction: true,
};

/** `rs:` and snake case, with `:suffix` segments for variations, notes, stack sizes and same-name items. */
export const KEY_PATTERN = /^rs:[a-z0-9_]+(:[a-z0-9_]+)*$/;

/**
 * Whether `key` is an item added live and folded into its namespace's file (`added/<namespace>.json` holds
 * `<namespace>:…` keys, and only those).
 */
export const isFoldedNamespaceKey = (key: string, file: string): boolean => {
    const namespace = keyNamespace(key);
    return (
        isModNamespace(namespace) && file === additionFile(namespace) && /^[a-z0-9_]+(:[a-z0-9_]+)*$/.test(key.slice(namespace.length + 1))
    );
};

export const validateScan = (scan: ScanResult, registry: RegistryView, combatStyles: CombatStyles): Finding[] => {
    const findings: Finding[] = [];
    const error = (file: string, key: string | undefined, message: string) => findings.push({ level: 'error', file, key, message });
    const warning = (file: string, key: string | undefined, message: string) => findings.push({ level: 'warning', file, key, message });

    for (const problem of scan.problems) {
        error(problem.file, undefined, problem.message);
    }

    const presetKeys = new Set(scan.presets.map(preset => preset.key));
    const seen = new Map<string, string>();
    for (const entry of [...scan.presets, ...scan.items]) {
        const previous = seen.get(entry.key);
        if (previous) {
            error(entry.file, entry.key, `Also defined in ${previous}; the loader keeps whichever file it reads last.`);
        }
        seen.set(entry.key, entry.file);
    }

    const keys = configuredKeys(scan);
    const hasTemplate = keys.has(NOTE_TEMPLATE_KEY);

    for (const { key, file, config } of scan.items) {
        if (!KEY_PATTERN.test(key) && !isFoldedNamespaceKey(key, file)) {
            warning(
                file,
                key,
                'Keys are rs: followed by lower-case snake case, with :suffix segments; an item added live is <namespace>: in added/<namespace>.json.',
            );
        }
        if (!config.cache && !config.variations?.length) {
            error(file, key, 'No cache block and no variations; the loader skips it. Every item the client can see needs a cache block.');
        }
        for (const preset of [config.extends ?? []].flat()) {
            if (!presetKeys.has(preset)) {
                error(file, key, `Extends ${preset}, which no presets block defines.`);
            }
        }
        if (config.cache) {
            checkCacheBlock(config, key, file);
        }
        // Equipment is judged as the loader will see it: the item over its presets, a variation over its base.
        const resolved = withPresets(config);
        for (const variation of config.variations ?? []) {
            const variationKey = variation.suffix ? `${key}:${variation.suffix}` : key;
            if (!variation.cache && !config.cache) {
                error(file, variationKey, 'Variation without a cache block, on itself or its base; the loader skips it.');
            }
            if (variation.cache) {
                checkCacheBlock(variation, variationKey, file);
            }
            checkItem(deepMerge(variation, resolved), variationKey, file);
        }
        checkItem(resolved, key, file);
    }

    for (const { key, file, config } of scan.presets) {
        if (config.cache) {
            error(file, key, 'A preset cannot carry a cache block; blocks are atomic and belong on the item.');
        }
        checkEquipment(config, key, file);
    }

    return findings;

    function checkCacheBlock(config: ItemConfiguration, key: string, file: string): void {
        const cache = config.cache;
        if (!cache) {
            return;
        }
        if (!registry.has(key)) {
            warning(file, key, 'Not in the item registry yet; the next server boot assigns it an id and saves the registry.');
        }
        for (const [field, options] of [
            ['inventory_options', cache.inventory_options],
            ['ground_options', cache.ground_options],
        ] as const) {
            if (!options) {
                continue;
            }
            if (options.length > 5) {
                error(file, key, `${field} has ${options.length} slots; the client has five.`);
            }
            if (options.some(option => typeof option === 'string' && option.toLowerCase() === 'hidden')) {
                error(file, key, `${field} spells a slot "Hidden"; write null for an empty slot.`);
            }
        }
        if (cache.noted && !hasTemplate) {
            error(file, key, `Can be noted, but ${NOTE_TEMPLATE_KEY} is not a configured item.`);
        }
        for (const variant of cache.stack_variants ?? []) {
            if (variant && !keys.has(variant.item)) {
                error(file, key, `stack_variants names ${variant.item}, which no file configures.`);
            }
        }
        if (cache.stack_variants && cache.stack_variants.length > 10) {
            error(file, key, `stack_variants has ${cache.stack_variants.length} slots; the client has ten.`);
        }
    }

    function withPresets(config: ItemConfiguration): ItemConfiguration {
        let resolved = config;
        for (const presetKey of [config.extends ?? []].flat()) {
            const preset = scan.presets.find(entry => entry.key === presetKey);
            if (preset) {
                resolved = deepMerge(resolved, preset.config);
            }
        }
        return resolved;
    }

    function checkItem(config: ItemConfiguration, key: string, file: string): void {
        if (config.equippable && !config.equipment_data) {
            warning(file, key, 'Equippable without equipment_data; equipping it puts it in no slot.');
        }
        checkEquipment(config, key, file);
    }

    function checkEquipment(config: ItemConfiguration, key: string, file: string): void {
        const equipment = config.equipment_data;
        if (!equipment) {
            return;
        }
        if (equipment.equipment_slot !== undefined && !EQUIPMENT_SLOTS[equipment.equipment_slot]) {
            error(file, key, `Unknown equipment_slot "${equipment.equipment_slot}".`);
        }
        if (equipment.equipment_slot === '2h') {
            warning(file, key, 'Slot 2h has no equipment index; two-handed weapons are main_hand with equipment_type two_handed.');
        }
        if (equipment.equipment_type !== undefined && !EQUIPMENT_TYPES[equipment.equipment_type]) {
            error(file, key, `Unknown equipment_type "${equipment.equipment_type}".`);
        }
        for (const skill of Object.keys(equipment.requirements?.skills ?? {})) {
            if (!SKILL_NAMES[skill as SkillName]) {
                error(file, key, `Requirement names unknown skill "${skill}".`);
            }
        }
        const weapon = equipment.weapon_info;
        if (!weapon) {
            return;
        }
        if (weapon.style === undefined) {
            error(file, key, 'weapon_info without a style, on the item or a preset.');
            return;
        }
        const table = combatStyles[weapon.style];
        if (!table) {
            error(file, key, `Weapon style "${weapon.style}" is not in combat-styles.json.`);
            return;
        }
        // A staff's Spell style casts with the spellbook's animation (combat-spells.json), not one on the weapon
        const needed = new Set(table.styles.map(style => style.animation).filter(animation => animation !== 'cast'));
        const written = Object.keys(weapon.animations?.attack ?? {});
        for (const animation of written) {
            if (!needed.has(animation)) {
                warning(
                    file,
                    key,
                    `Animation key "${animation}" is not one the ${weapon.style} style table uses (${[...needed].join(', ')}).`,
                );
            }
        }
        if (weapon.animations) {
            const missing = [...needed].filter(animation => !written.includes(animation));
            if (missing.length) {
                warning(file, key, `The ${weapon.style} style table also needs attack animations for: ${missing.join(', ')}.`);
            }
            if (weapon.animations.block === undefined) {
                warning(file, key, 'No block animation.');
            }
        }
    }
};
