import { resolve } from 'path';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';

/**
 * Spears struck every six ticks until 9 May 2005, every five until 21 April 2021 and every four since; maces every five until that same
 * day in 2021 (the OSRS wiki, each weapon's changes). The plain spears had the older speed here; the poisoned and the black ones, and
 * the white mace, had today's.
 */
const TICKS = 5;

// Slower than the others from its first day to this (the OSRS wiki)
const SLOWER = { 'rs:bone_spear': 6 };

describe('the attack speed of 2006', () => {
    let items: ItemDetails[];

    beforeAll(async () => {
        const registry = ItemRegistry.load(resolve('data/config/item-registry.json'), { readonly: true });
        items = Object.values((await loadItemConfigurations(resolve('data/config/items'), registry)).items);
    });

    it.each([
        ['spear', /spear/],
        ['mace', /mace/],
    ])('of every %s', (_name, kind) => {
        const speeds = items.flatMap(({ key, equipmentData }) => {
            const speed = equipmentData?.offensiveBonuses?.speed;
            return kind.test(key) && speed ? [{ key, speed }] : [];
        });
        expect(speeds.length).toBeGreaterThan(5);
        expect(speeds.filter(({ key, speed }) => speed !== ((SLOWER as Record<string, number>)[key] ?? TICKS))).toEqual([]);
    });
});
