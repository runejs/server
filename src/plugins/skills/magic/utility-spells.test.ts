import { gameId } from '@engine/config/item-keys';
import * as data from '../../../../data/config/utility-spells.json';

describe('what alchemy and Telekinetic Grab refuse', () => {
    const { alchemyRefusals, telegrabRefusals } = data;

    it('are items there are, each refused once', () => {
        const alchemy = Object.values(alchemyRefusals).filter(Array.isArray).flat();
        expect(alchemy).toHaveLength(27);
        for (const items of [alchemy, telegrabRefusals.items, [telegrabRefusals.displayTea.item]]) {
            expect(items.every(key => gameId(key) > 0)).toBe(true);
            expect(new Set(items).size).toBe(items.length);
        }
    });

    it('include the skull of the ghost in both', () => {
        expect(alchemyRefusals['You cannot use alchemy on that item.']).toContain('rs:ghosts_skull');
        expect(telegrabRefusals.items).toContain('rs:ghosts_skull');
    });
});
