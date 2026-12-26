import type { DropTable } from '@engine/config/npc-config';
import type { Player } from '@engine/world/actor/player/player';
import { rollDrops } from './npc-death.plugin';

jest.mock('@engine/config/config-handler', () => ({ findItem: () => null }));
jest.mock('@engine/config/drop-tables', () => ({ sharedDropTables: () => ({}) }));

describe('drop rolls', () => {
    const killer = {} as Player;
    const table: DropTable[] = [
        { itemKey: 'rs:big_bones', frequency: 'always' },
        { itemKey: 'gwd:bandos_chestplate', frequency: '1/381', group: 'main' },
        { itemKey: 'rs:rune_platebody', frequency: '8/127', group: 'main' },
        { itemKey: 'rs:coins', frequency: '31.7/127', group: 'main' },
    ];
    const keys = (rolls: number[]) => {
        const queue = [...rolls];
        return rollDrops(table, killer, () => queue.shift()!).map(drop => drop.itemKey);
    };

    it('rolls ungrouped drops on their own and a group once, landing on the share the roll falls in', () => {
        expect(keys([0.5, 0.001])).toEqual(['rs:big_bones', 'gwd:bandos_chestplate']);
        expect(keys([0.5, 1 / 381 + 0.01])).toEqual(['rs:big_bones', 'rs:rune_platebody']);
        expect(keys([0.5, 1 / 381 + 8 / 127 + 0.1])).toEqual(['rs:big_bones', 'rs:coins']);
        // Past the group's chances added up: nothing from it
        expect(keys([0.5, 0.9])).toEqual(['rs:big_bones']);
    });

    it('gives one talisman above ground and another below it, in the same share of the roll', () => {
        const talismans: DropTable[] = [
            { itemKey: 'rs:nature_talisman', frequency: '4/128', ground: 'above', group: 'main' },
            { itemKey: 'rs:chaos_talisman', frequency: '4/128', ground: 'below', group: 'main' },
        ];
        const at = (y: number, roll: number) => rollDrops(talismans, { position: { y } } as Player, () => roll).map(drop => drop.itemKey);
        expect([at(3500, 0.01), at(9900, 0.01)]).toEqual([['rs:nature_talisman'], ['rs:chaos_talisman']]);
        expect([at(3500, 5 / 128), at(9900, 5 / 128)]).toEqual([[], []]);
    });
});

describe("the gem table's roll and the ring of wealth", () => {
    const gems = {
        'rs:gem_drop_table': {
            source: 'test',
            drops: [
                { itemKey: 'rs:uncut_sapphire', frequency: '32/128', group: 'main' },
                { itemKey: 'rs:nature_talisman', frequency: '33/128', group: 'main' },
            ],
            denserFor: { worn: 'rs:ring_of_wealth', outOf: 65 },
        },
    };
    const dropped = (ring: boolean, part: number, outOf: number) =>
        rollDrops(
            [{ table: 'rs:gem_drop_table', frequency: 'always' }],
            { isItemEquipped: (item: string) => ring && item === 'rs:ring_of_wealth' } as unknown as Player,
            () => (part + 0.5) / outOf,
            () => gems,
        ).map(drop => drop.itemKey);

    it('is out of 128, and half of it nothing, without the ring', () => {
        const all = Array.from({ length: 128 }, (_, part) => dropped(false, part, 128)[0]);
        expect([32, 33, 63]).toEqual(
            ['rs:uncut_sapphire', 'rs:nature_talisman', undefined].map(key => all.filter(one => one === key).length),
        );
    });

    it('is out of 65, and never nothing, with it', () => {
        const all = Array.from({ length: 65 }, (_, part) => dropped(true, part, 65)[0]);
        expect([32, 33]).toEqual(['rs:uncut_sapphire', 'rs:nature_talisman'].map(key => all.filter(one => one === key).length));
    });
});

describe('shared drop tables', () => {
    const killer = {} as Player;
    const tables = {
        'rs:herb_drop_table': {
            source: 'test',
            drops: [
                { itemKey: 'rs:grimy_guam', frequency: '1/2', group: 'main' },
                { itemKey: 'rs:grimy_ranarr', frequency: '1/2', group: 'main' },
            ],
        },
        'rs:rare_drop_table': {
            source: 'test',
            drops: [
                { itemKey: 'rs:coins', frequency: '1/2', amount: 3000, group: 'main' },
                { table: 'rs:herb_drop_table', frequency: '1/2', group: 'main' },
            ],
        },
    };
    const table: DropTable[] = [
        { itemKey: 'rs:bones', frequency: 'always' },
        { itemKey: 'rs:coins', frequency: '1/4', group: 'main' },
        { table: 'rs:rare_drop_table', frequency: '1/4', group: 'main' },
    ];
    const keys = (rolls: number[]) => {
        const queue = [...rolls];
        return rollDrops(
            table,
            killer,
            () => queue.shift()!,
            () => tables,
        ).map(drop => drop.itemKey);
    };

    it('gives what a roll of the named table gives, through a table it names in turn', () => {
        expect(keys([0.5, 0.1])).toEqual(['rs:bones', 'rs:coins']);
        // The NPC's own roll lands on the rare drop table, which lands on the herb table, which lands on ranarr
        expect(keys([0.5, 0.3, 0.7, 0.9])).toEqual(['rs:bones', 'rs:grimy_ranarr']);
    });

    it('drops nothing for a table that is not shared', () => {
        const queue = [0.5, 0.01];
        const missing: DropTable[] = [{ table: 'rs:no_such_table', frequency: '1/1', group: 'main' }];
        expect(
            rollDrops(
                missing,
                killer,
                () => queue.shift()!,
                () => tables,
            ),
        ).toEqual([]);
    });
});

describe("a quest drop, as the rat's tail for Witch's Potion", () => {
    const tail: DropTable[] = [
        {
            itemKey: 'rs:rats_tail',
            frequency: 'always',
            questRequirement: { questId: 'rs:witchs_potion', stages: [50, 75] },
            unlessHeld: true,
        },
    ];
    const killer = (stage: number | 'complete' | null, holds: { inventory?: boolean; bank?: boolean } = {}) =>
        ({
            quests: stage === null ? [] : [{ questId: 'rs:witchs_potion', progress: stage, complete: stage === 'complete', metadata: {} }],
            inventory: { has: () => holds.inventory === true },
            bank: { has: () => holds.bank === true },
        }) as unknown as Player;
    const drops = (player: Player) => rollDrops(tail, player, () => 0).map(drop => drop.itemKey);

    it('drops at either stage the quest names', () => {
        expect(drops(killer(50))).toEqual(['rs:rats_tail']);
        expect(drops(killer(75))).toEqual(['rs:rats_tail']);
    });

    it('drops nothing before the quest or after it', () => {
        expect(drops(killer(null))).toEqual([]);
        expect(drops(killer('complete'))).toEqual([]);
    });

    it('drops nothing to a player who already has one, carried or banked', () => {
        expect(drops(killer(50, { inventory: true }))).toEqual([]);
        expect(drops(killer(50, { bank: true }))).toEqual([]);
    });
});
