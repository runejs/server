import type { EquipmentSlot, EquipmentType, ItemConfiguration } from '@engine/config/item-config';
import { deepMerge } from '@engine/util/objects';
import type { SkillName } from '@engine/world/actor/skills';
import { gameIdOwners } from './sources';
import type { CacheLookup, CombatStyles, ScanResult } from './types';

/**
 * What the server's loader accepts without a word but the game then gets wrong: a game id that belongs to two
 * keys, a key defined in two files, an id the cache does not have, a preset nobody defined, a weapon style
 * or animation key the attack style tables do not know.
 */

export interface Finding {
    level: 'error' | 'warning';
    file: string;
    key?: string;
    message: string;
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
    helmet: true,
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

const KEY_PATTERN = /^rs:[a-z0-9_]+$/;

export const validateScan = (scan: ScanResult, cache: CacheLookup, combatStyles: CombatStyles): Finding[] => {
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

    for (const [gameId, owners] of gameIdOwners(scan)) {
        if (owners.length > 1) {
            const keys = owners.map(owner => `${owner.key} (${owner.file})`).join(', ');
            for (const owner of owners) {
                error(owner.file, owner.key, `Game id ${gameId} is claimed by ${owners.length} keys: ${keys}.`);
            }
        }
    }

    for (const { key, file, config } of scan.items) {
        if (!KEY_PATTERN.test(key)) {
            warning(file, key, 'Keys are rs: followed by lower-case snake case.');
        }
        if (config.game_id === undefined && !config.variations?.length) {
            error(file, key, 'No game_id and no variations; the loader skips it.');
        }
        checkGameId(config.game_id, key, file);
        for (const preset of [config.extends ?? []].flat()) {
            if (!presetKeys.has(preset)) {
                error(file, key, `Extends ${preset}, which no presets block defines.`);
            }
        }
        // Equipment is judged as the loader will see it: the item over its presets, a variation over its base.
        const resolved = withPresets(config);
        for (const variation of config.variations ?? []) {
            const variationKey = variation.suffix ? `${key}:${variation.suffix}` : key;
            if (variation.game_id === undefined) {
                error(file, variationKey, 'Variation without a game_id; the loader skips it.');
            }
            checkGameId(variation.game_id, variationKey, file);
            checkItem(deepMerge(variation, resolved), variationKey, file);
        }
        checkItem(resolved, key, file);
    }

    for (const { key, file, config } of scan.presets) {
        checkEquipment(config, key, file);
    }

    return findings;

    function checkGameId(gameId: number | undefined, key: string, file: string): void {
        if (gameId !== undefined && !cache.get(gameId)) {
            error(file, key, `Game id ${gameId} is not in the cache, or has no name there.`);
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
        const needed = new Set(table.styles.map(style => style.animation));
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
