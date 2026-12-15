import { readFileSync } from 'fs';
import {
    DynamicItemLedger,
    DynamicItems,
    ProvisionalItemIds,
    applyEquipment,
    equipmentProblems,
    resolveDynamicItem,
} from './dynamic-items';
import { type EquipmentLimits, computeEquipmentLimits } from './equipment-limits';
import { type ItemDetails, loadItemConfigurations } from './item-config';
import { ItemRegistry } from './item-registry';

/** A quest item's own stats, over its clone's, judged against what the game's own items allow. */
describe("a quest item's stats", () => {
    let items: Record<string, ItemDetails>;
    let limits: EquipmentLimits;
    const SWORD = { key: 'dq:test/excalibur_replica', clone: 'rs:steel_longsword', name: 'Replica of Excalibur' };

    beforeAll(async () => {
        ({ items } = await loadItemConfigurations(
            'data/config/items',
            ItemRegistry.load('data/config/item-registry.json', { readonly: true }),
        ));
        limits = computeEquipmentLimits(Object.values(items), JSON.parse(readFileSync('data/config/combat-styles.json', 'utf8')), 7000);
    });

    it("are the clone's where none are declared", () => {
        const sword = resolveDynamicItem(SWORD, items['rs:steel_longsword'], 30000);
        expect(sword.equipmentData).toEqual(items['rs:steel_longsword'].equipmentData);
    });

    it("are the clone's with the declared ones over them, the clone untouched", () => {
        const before = JSON.stringify(items['rs:steel_longsword'].equipmentData);
        const sword = resolveDynamicItem(
            {
                ...SWORD,
                equipment: { offensive: { slash: 30, speed: 4 }, skill: { strength: 28 }, requirements: { skills: { attack: 20 } } },
            },
            items['rs:steel_longsword'],
            30000,
        );
        const data = sword.equipmentData;
        expect(data.offensiveBonuses?.slash).toBe(30);
        expect(data.offensiveBonuses?.speed).toBe(4);
        expect(data.offensiveBonuses?.stab).toBe(items['rs:steel_longsword'].equipmentData.offensiveBonuses?.stab);
        expect(data.skillBonuses?.strength).toBe(28);
        expect(data.requirements?.skills?.attack).toBe(20);
        expect(data.equipmentSlot).toBe('main_hand');
        expect(JSON.stringify(items['rs:steel_longsword'].equipmentData)).toBe(before);
    });

    it('may change a weapon style, with every attack the new style plays and the block it had', () => {
        const base = items['rs:steel_longsword'].equipmentData;
        const changed = applyEquipment(base, { weapon: { style: 'dagger', animations: { attack: { stab: 412, slash: 451 } } } });
        expect(changed.weaponInfo?.style).toBe('dagger');
        expect(changed.weaponInfo?.animations?.attack).toEqual({ stab: 412, slash: 451 });
        expect(changed.weaponInfo?.animations?.block).toBe(base.weaponInfo?.animations?.block);
    });

    it('are refused outside the range the game has for the slot, naming the range', () => {
        const { errors } = equipmentProblems({ ...SWORD, equipment: { offensive: { slash: 500 } } }, items['rs:steel_longsword'], limits);
        expect(errors.join()).toMatch(/offensive.slash 500 is outside what the game's main_hand items have \(-?\d+ to \d+\)/);
    });

    it('are refused for an item not worn, or declared not wearable', () => {
        const equipment = { defensive: { slash: 5 } };
        expect(equipmentProblems({ ...SWORD, clone: 'rs:bowl', equipment }, items['rs:bowl'], limits).errors.join()).toMatch(
            /only a wearable item/,
        );
        expect(equipmentProblems({ ...SWORD, wearable: false, equipment }, items['rs:steel_longsword'], limits).errors.join()).toMatch(
            /only a wearable item/,
        );
    });

    it('are refused with unknown skills, levels past 99, unknown bonuses or fractions', () => {
        const check = (equipment: object) => equipmentProblems({ ...SWORD, equipment }, items['rs:steel_longsword'], limits).errors.join();
        expect(check({ requirements: { skills: { sailing: 50 } } })).toMatch(/not a skill/);
        expect(check({ requirements: { skills: { attack: 120 } } })).toMatch(/1 to 99/);
        expect(check({ offensive: { luck: 3 } })).toMatch(/not a bonus/);
        expect(check({ offensive: { slash: 2.5 } })).toMatch(/whole number/);
    });

    it('are refused weapon data on something not a weapon, an unknown style, a style missing attacks, an animation the game lacks', () => {
        const helm = items['rs:steel_med_helm'];
        expect(
            equipmentProblems(
                { ...SWORD, clone: 'rs:steel_med_helm', equipment: { weapon: { attack_range: 2 } } },
                helm,
                limits,
            ).errors.join(),
        ).toMatch(/only a weapon/);
        const sword = items['rs:steel_longsword'];
        expect(equipmentProblems({ ...SWORD, equipment: { weapon: { style: 'lance' } } }, sword, limits).errors.join()).toMatch(
            /not a weapon style/,
        );
        expect(equipmentProblems({ ...SWORD, equipment: { weapon: { style: 'dagger' } } }, sword, limits).errors.join()).toMatch(
            /also needs attack animations/,
        );
        expect(
            equipmentProblems(
                { ...SWORD, equipment: { weapon: { animations: { attack: { slash: 99999 } } } } },
                sword,
                limits,
            ).errors.join(),
        ).toMatch(/animation 99999/);
    });

    it('above the best item of the slot are allowed, with a warning for the keeper naming it', () => {
        const strongest = limits.slots.main_hand;
        // Every bonus at the highest any main-hand item has: past the best single item, within every range.
        const highest = (group: string) =>
            Object.fromEntries(
                Object.entries(strongest.ranges)
                    .filter(([name]) => name.startsWith(`${group}.`) && name !== 'offensive.speed')
                    .map(([name, [, max]]) => [name.slice(group.length + 1), max]),
            );
        const declaration = {
            ...SWORD,
            equipment: { offensive: highest('offensive'), defensive: highest('defensive'), skill: highest('skill') },
        };
        const { errors, warnings } = equipmentProblems(declaration, items['rs:steel_longsword'], limits);
        expect(errors).toEqual([]);
        expect(warnings.join()).toContain(strongest.bestKey);
    });

    it('are checked when declared: an item with bad stats is not declared', () => {
        const copy = { ...items };
        const ids: Record<number, string> = {};
        const dynamic = new DynamicItems(
            new DynamicItemLedger(null),
            new ProvisionalItemIds(),
            () => ({ items: copy, itemIds: ids }),
            () => limits,
        );
        expect(dynamic.declare({ ...SWORD, equipment: { offensive: { slash: 500 } } }, true).problems.join()).toMatch(/outside/);
        expect(copy[SWORD.key]).toBeUndefined();
        expect(
            dynamic.declare({ ...SWORD, equipment: { offensive: { slash: 30 } } }, true).item?.equipmentData.offensiveBonuses?.slash,
        ).toBe(30);
    });
});
