import { gameId } from '@engine/config/item-keys';
import * as data from '../../../../data/config/utility-spells.json';

describe('what alchemy and Telekinetic Grab refuse', () => {
    const { alchemy, telegrab } = data.refusals;

    it('are items there are, each refused once', () => {
        expect(alchemy.flatMap(({ items }) => items)).toHaveLength(27);
        for (const refusals of [alchemy, telegrab]) {
            const items = refusals.flatMap(refusal => refusal.items);
            expect(items.every(key => gameId(key) > 0)).toBe(true);
            expect(new Set(items).size).toBe(items.length);
        }
    });

    it('include the skull of the ghost in both', () => {
        for (const refusals of [alchemy, telegrab]) {
            expect(refusals.some(({ items }) => items.includes('rs:ghosts_skull'))).toBe(true);
        }
    });
});
