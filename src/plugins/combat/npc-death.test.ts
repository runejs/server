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
