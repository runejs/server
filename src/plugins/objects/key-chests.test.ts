import type { Player } from '@engine/world/actor/player/player';
import { CRYSTAL_LOOT, CRYSTAL_ROLLS, crystalLoot } from './key-chests.plugin';

const roll = { next: 0 };
jest.mock('@engine/util/rng', () => ({ ...jest.requireActual('@engine/util/rng'), random: () => roll.next }));

/** The crystal chest's odds, of 128, as Lost City 377 and the OSRS wiki both have them. */
describe('the crystal chest', () => {
    const player = (gender: number) => ({ appearance: { gender } }) as unknown as Player;
    const at = (number: number, gender = 0) => {
        roll.next = number / CRYSTAL_ROLLS;
        return crystalLoot(player(gender)).map(([key, amount]) => `${amount} ${key.replace('rs:', '')}`);
    };

    it('leaves 17 rolls of 128 with the dragonstone alone', () => {
        expect(CRYSTAL_ROLLS - CRYSTAL_LOOT.reduce((sum, { of }) => sum + of, 0)).toBe(17);
        for (const number of [111, 127]) {
            expect(at(number)).toEqual(['1 uncut_dragonstone']);
        }
    });

    it.each([
        [0, '1 spinach_roll', '2000 coins'],
        [33, '1 spinach_roll', '2000 coins'],
        [46, '2 ruby', '2 diamond'],
        [58, '3 runite_bar'],
        [80, '150 iron_ore:noted'],
        [90, '100 coal:noted'],
        [100, '5 raw_swordfish', '1000 coins'],
        [108, '1 adamant_sq_shield'],
    ])('rolls %i', (number, ...loot) => {
        expect(at(number)).toEqual(['1 uncut_dragonstone', ...loot]);
    });

    it('has runes of eleven kinds, half a key, and legs by who opens it', () => {
        expect(at(34)).toHaveLength(12);
        expect(at(70)).toEqual(['1 uncut_dragonstone', '750 coins', expect.stringContaining('half_of_a_key')]);
        expect(at(110, 0)).toContain('1 rune_platelegs');
        expect(at(110, 1)).toContain('1 rune_plateskirt');
    });
});
