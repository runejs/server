import { existsSync, readFileSync } from 'fs';
import type { ItemDetails } from '@engine/config/item-config';
import { type Item, type ItemData, cleanData } from './item';

/**
 * Items whose look follows what a stack carries (the operator doc's resolver, for the families 435 has). The client
 * is only ever told ids, so a stack is always held under the id its data shows: a Barrows piece's points pick one of
 * the stage items the cache already has. A family is one item with data, however many ids show it.
 */

export interface DegradesConfig {
    /** What the game calls it when it tells of its wear: "Torag's helmet". */
    called: string;
    points: number;
    /** The items shown once used, at each quarter from full: 100, 75, 50, 25. */
    stages: string[];
    /** The item shown at 0 points. */
    broken: string;
    /** Coins a missing point costs to repair. */
    repair: number;
}

export interface DegradingFamily {
    key: string;
    called: string;
    baseId: number;
    stageIds: number[];
    brokenId: number;
    points: number;
    repair: number;
}

export class ItemFamilies {
    private readonly byId = new Map<number, DegradingFamily>();

    public constructor(public readonly families: DegradingFamily[] = []) {
        for (const family of families) {
            for (const id of [family.baseId, ...family.stageIds, family.brokenId]) {
                if (this.byId.has(id)) {
                    throw new Error(`Item ${id} is in two item families (${this.byId.get(id)!.key} and ${family.key}).`);
                }
                this.byId.set(id, family);
            }
        }
    }

    public familyOf(id: number): DegradingFamily | undefined {
        return this.byId.get(id);
    }

    /** Every id a family shows, for checks that go over them all. */
    public ids(): number[] {
        return [...this.byId.keys()];
    }

    /** The id a family's stack shows: fresh (no points written) its own item, then a stage per quarter, broken at 0. */
    public display(family: DegradingFamily, data: ItemData | undefined): number {
        const points = data?.durability;
        if (points === undefined) {
            return family.baseId;
        }
        if (points <= 0) {
            return family.brokenId;
        }
        const quarter = family.points / family.stageIds.length;
        const used = family.points - points;
        return family.stageIds[Math.min(family.stageIds.length - 1, Math.floor(used / quarter))];
    }

    /**
     * What an id stands for in its family: the fresh item has no data; a stage the points at its top (as an older
     * save holding the stage id with no data is read); broken, 0.
     */
    public decode(id: number): { family: DegradingFamily; data: ItemData } | undefined {
        const family = this.byId.get(id);
        if (!family) {
            return undefined;
        }
        if (id === family.baseId) {
            return { family, data: {} };
        }
        if (id === family.brokenId) {
            return { family, data: { durability: 0 } };
        }
        const quarter = family.points / family.stageIds.length;
        return { family, data: { durability: family.points - family.stageIds.indexOf(id) * quarter } };
    }

    /** The stack under the id its data shows; one with a family's id and no points gets the points that id stands for. */
    public settle(item: Item): Item {
        const decoded = this.decode(item.itemId);
        if (!decoded) {
            return item;
        }
        const data = cleanData(item.data?.durability !== undefined ? item.data : { ...item.data, ...decoded.data });
        const settled: Item = { ...item, itemId: this.display(decoded.family, data) };
        if (data) {
            settled.data = data;
        } else {
            delete settled.data;
        }
        return settled;
    }

    /** The stack with `points` fewer; a fresh one starts from full. */
    public wear(item: Item, points: number): Item {
        const family = this.byId.get(item.itemId);
        if (!family) {
            return item;
        }
        const left = Math.max(0, (item.data?.durability ?? family.points) - points);
        return this.settle({ ...item, data: { ...item.data, durability: left } });
    }

    /** What a stack becomes when it leaves its holder's hands for the floor: a used piece breaks. */
    public dropped(item: Item): Item {
        const family = this.byId.get(item.itemId);
        if (!family || item.data?.durability === undefined) {
            return item;
        }
        return this.settle({ ...item, data: { ...item.data, durability: 0 } });
    }

    public isBroken(id: number): boolean {
        const family = this.byId.get(id);
        return family !== undefined && family.brokenId === id;
    }

    /** Coins to make a stack fresh again; 0 for a fresh one or one not in a family. */
    public repairCost(item: Item): number {
        const family = this.byId.get(item.itemId);
        if (!family || item.data?.durability === undefined) {
            return 0;
        }
        return (family.points - item.data.durability) * family.repair;
    }

    /** The stack fresh again. */
    public repaired(item: Item): Item {
        const family = this.byId.get(item.itemId);
        if (!family) {
            return item;
        }
        const { durability: _spent, ...rest } = item.data ?? {};
        const data = cleanData(rest);
        return data ? { ...item, itemId: family.baseId, data } : { itemId: family.baseId, amount: item.amount };
    }
}

/**
 * Reads the families file and fits the items it names: a stage shows the family's own item, so it gets its stats and
 * equipment, and is not tradeable; broken, it keeps its slot with no bonuses (a piece that breaks while worn stays on
 * until removed, and does nothing) and is tradeable again.
 */
export const loadItemFamilies = (path: string, items: Record<string, ItemDetails>): ItemFamilies => {
    if (!existsSync(path)) {
        return new ItemFamilies();
    }
    const config = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { degrades?: DegradesConfig } | string>;
    const families: DegradingFamily[] = [];
    const idOf = (key: string, family: string): number => {
        const item = items[key];
        if (!item) {
            throw new Error(`Item family ${family} names ${key}, which is not a configured item.`);
        }
        return item.gameId;
    };
    for (const [key, entry] of Object.entries(config)) {
        if (key.startsWith('___') || typeof entry === 'string' || !entry.degrades) {
            continue;
        }
        const { degrades } = entry;
        const base = items[key];
        if (!base) {
            throw new Error(`Item family ${key} is not a configured item.`);
        }
        if (degrades.points <= 0 || degrades.points % degrades.stages.length !== 0) {
            throw new Error(`Item family ${key}: ${degrades.points} points do not split into ${degrades.stages.length} stages.`);
        }
        families.push({
            key,
            called: degrades.called,
            baseId: base.gameId,
            stageIds: degrades.stages.map(stage => idOf(stage, key)),
            brokenId: idOf(degrades.broken, key),
            points: degrades.points,
            repair: degrades.repair,
        });
        for (const stage of degrades.stages) {
            Object.assign(items[stage], {
                equipmentData: base.equipmentData,
                equippable: base.equippable,
                weight: base.weight,
                tradable: false,
            });
        }
        if (base.equipmentData) {
            const { offensiveBonuses: _o, defensiveBonuses: _d, skillBonuses: _s, ...slot } = base.equipmentData;
            Object.assign(items[degrades.broken], { equipmentData: slot, equippable: false, weight: base.weight, tradable: true });
        }
    }
    return new ItemFamilies(families);
};
