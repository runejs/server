import type { Player } from '@engine/world/actor/player/player';
import { mixDough } from './dough';

const cookWith = (...items: string[]) => {
    const held = [...items];
    const player = {
        inventory: { has: (item: string) => held.includes(item) },
        removeFirstItem: (item: string) => held.splice(held.indexOf(item), 1),
        giveItem: (item: string) => held.push(item),
    } as unknown as Player;
    return { player, held };
};

describe('mixing dough', () => {
    it.each([
        ['rs:bucket_of_water', 'rs:bucket'],
        ['rs:jug_of_water', 'rs:jug'],
        ['rs:bowl_of_water', 'rs:bowl'],
    ])('leaves the pot and what %s was in', (water, empty) => {
        const { player, held } = cookWith('rs:pot_of_flour', water);
        expect(mixDough(player, 'rs:pot_of_flour', water, 'rs:pastry_dough')).toBe(true);
        expect(held).toEqual(['rs:pot', empty, 'rs:pastry_dough']);
    });

    it('takes nothing when one of the two is gone', () => {
        const { player, held } = cookWith('rs:pot_of_flour');
        expect(mixDough(player, 'rs:pot_of_flour', 'rs:jug_of_water', 'rs:bread_dough')).toBe(false);
        expect(held).toEqual(['rs:pot_of_flour']);
    });
});
