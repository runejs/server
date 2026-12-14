import { existsSync, readFileSync } from 'fs';
import { type EquipmentSlot, equipmentIndex, equipmentIndices } from '@engine/config/item-config';
import type { SkillName } from '@engine/world/actor/skills';
import { logger } from '@runejs/common';

/**
 * Where a brand-new player starts and what they start with, read from `data/config/new-player.json`. Without the
 * file a new player starts where the game always has, with nothing. A server set up for a demo uses it to put new
 * players somewhere interesting with a useful bank.
 *
 * An item is a config key (`"rs:lobster"`) or a cache id (`2428`, for items that have no config yet), alone for one
 * of it or as `{ "item": ..., "amount": n }`.
 */
export interface NewPlayerConfig {
    position?: { x: number; y: number; level?: number };
    inventory?: KitItem[];
    bank?: KitItem[];
    equipment?: Partial<Record<EquipmentSlot, KitItem>>;
    /**
     * Levels above what the kit needs: every skill some item of the kit requires (to wield or wear it) starts at
     * that requirement plus this many levels.
     */
    skillMargin?: number;
    /** Starting levels for skills no item states a requirement for (strength, hitpoints, magic for spells). */
    skills?: Partial<Record<SkillName, number>>;
}

type KitItem = string | number | { item: string | number; amount?: number };

/** A kit with every item resolved to its game id. */
export interface NewPlayerKit {
    position: { x: number; y: number; level: number } | null;
    inventory: { itemId: number; amount: number }[];
    bank: { itemId: number; amount: number }[];
    /** By equipment container index. */
    equipment: { index: number; itemId: number; amount: number }[];
    skills: Partial<Record<SkillName, number>>;
}

export const emptyKit = (): NewPlayerKit => ({ position: null, inventory: [], bank: [], equipment: [], skills: {} });

export interface ItemResolver {
    /** The game id of a config key, or null when no config has it. */
    keyToId(key: string): number | null;
    /** Whether the cache holds an item with this id. */
    idExists(id: number): boolean;
    /** Whether the item stacks in the inventory. The bank stacks everything. */
    stackable(id: number): boolean;
    /** The skill levels needed to wield or wear the item. */
    requirements(id: number): Partial<Record<string, number>>;
}

/**
 * Reads and resolves the kit. Every problem is collected and thrown together, naming the field, so that a bad
 * kit fails at startup instead of handing a player nothing.
 */
export const resolveNewPlayerConfig = (config: NewPlayerConfig, items: ItemResolver): NewPlayerKit => {
    const problems: string[] = [];

    const resolve = (where: string, entry: KitItem): { itemId: number; amount: number } | null => {
        const item = typeof entry === 'object' ? entry.item : entry;
        const amount = typeof entry === 'object' ? (entry.amount ?? 1) : 1;
        if (!Number.isInteger(amount) || amount < 1) {
            problems.push(`${where}: amount must be a whole number of at least 1`);
            return null;
        }
        if (typeof item === 'number') {
            if (!items.idExists(item)) {
                problems.push(`${where}: no item ${item} in the cache`);
                return null;
            }
            return { itemId: item, amount };
        }
        const itemId = items.keyToId(item);
        if (itemId === null) {
            problems.push(`${where}: ${item} is not a configured item`);
            return null;
        }
        return { itemId, amount };
    };

    const list = (field: 'inventory' | 'bank', limit: number) => {
        const entries = config[field] ?? [];
        if (entries.length > limit) {
            problems.push(`${field}: ${entries.length} entries, but it holds ${limit}`);
        }
        return entries.flatMap((entry, index) => {
            const item = resolve(`${field}[${index}]`, entry);
            if (item && field === 'inventory' && item.amount > 1 && !items.stackable(item.itemId)) {
                problems.push(`${field}[${index}]: item ${item.itemId} does not stack; list it once per slot`);
                return [];
            }
            return item ?? [];
        });
    };

    const kit: NewPlayerKit = {
        position: config.position ? { x: config.position.x, y: config.position.y, level: config.position.level ?? 0 } : null,
        inventory: list('inventory', 28),
        bank: list('bank', 376),
        equipment: Object.entries(config.equipment ?? {}).flatMap(([slot, entry]) => {
            if (!(slot in equipmentIndices)) {
                problems.push(`equipment.${slot}: not an equipment slot (${Object.keys(equipmentIndices).join(', ')})`);
                return [];
            }
            const item = resolve(`equipment.${slot}`, entry as KitItem);
            return item ? [{ index: equipmentIndex(slot as EquipmentSlot), ...item }] : [];
        }),
        skills: {},
    };

    for (const [skill, level] of Object.entries(config.skills ?? {})) {
        if (!Number.isInteger(level) || level! < 1 || level! > 99) {
            problems.push(`skills.${skill}: a level from 1 to 99`);
            continue;
        }
        kit.skills[skill as SkillName] = level!;
    }

    if (config.skillMargin !== undefined) {
        if (!Number.isInteger(config.skillMargin) || config.skillMargin < 0) {
            problems.push('skillMargin: a whole number of levels, 0 or more');
        } else {
            const everything = [...kit.inventory, ...kit.bank, ...kit.equipment];
            for (const { itemId } of everything) {
                for (const [skill, required] of Object.entries(items.requirements(itemId))) {
                    const level = Math.min(99, required! + config.skillMargin);
                    kit.skills[skill as SkillName] = Math.max(kit.skills[skill as SkillName] ?? 1, level);
                }
            }
        }
    }

    if (problems.length > 0) {
        throw new Error(`new-player config:\n  ${problems.join('\n  ')}`);
    }
    return kit;
};

/** Loads the kit from a file; a missing file is the empty kit, an invalid one is logged and ignored. */
export const loadNewPlayerKit = (path: string, items: ItemResolver): NewPlayerKit => {
    if (!existsSync(path)) {
        return emptyKit();
    }
    try {
        return resolveNewPlayerConfig(JSON.parse(readFileSync(path, 'utf8')) as NewPlayerConfig, items);
    } catch (error) {
        logger.error(`${(error as Error).message}\nNew players start with nothing.`);
        return emptyKit();
    }
};
