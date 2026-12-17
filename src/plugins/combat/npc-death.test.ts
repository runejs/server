import type { DropTable } from '@engine/config/npc-config';
import type { Player } from '@engine/world/actor/player/player';
import { rollDrops } from './npc-death.plugin';

jest.mock('@engine/config/config-handler', () => ({ findItem: () => null }));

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
