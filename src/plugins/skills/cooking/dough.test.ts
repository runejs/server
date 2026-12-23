import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { mixDough } from './dough';

const cookWith = (...keys: string[]) => {
    const items: (number | null)[] = keys.map(gameId);
    const inventory = {
        has: (key: string) => items.includes(gameId(key)),
        findIndex: (key: string) => items.indexOf(gameId(key)),
        amountInStack: () => 1,
        remove: (slot: number) => (items[slot] = null),
    };
    const giveItem = ({ itemId }: { itemId: number }) => items.push(itemId);
    return { player: { inventory, giveItem } as unknown as Player, held: () => items.filter(item => item !== null) };
};

describe('mixing dough', () => {
    it.each([
        ['rs:bucket_of_water', 'rs:bucket'],
        ['rs:jug_of_water', 'rs:jug'],
        ['rs:bowl_of_water', 'rs:bowl'],
        ['rs:waterskin_3', 'rs:waterskin_2'],
    ])('leaves the pot and what %s was in', (water, left) => {
        const { player, held } = cookWith('rs:pot_of_flour', water);
        expect(mixDough(player, 'rs:pot_of_flour', water, 'rs:pastry_dough')).toBe(true);
        expect(held()).toEqual(['rs:pot', left, 'rs:pastry_dough'].map(gameId));
    });

    it('takes nothing when one of the two is gone', () => {
        const { player, held } = cookWith('rs:pot_of_flour');
        expect(mixDough(player, 'rs:pot_of_flour', 'rs:jug_of_water', 'rs:bread_dough')).toBe(false);
        expect(held()).toEqual([gameId('rs:pot_of_flour')]);
    });
});
