import { gameId } from '@engine/config/item-keys';
import { runeMultiplier } from './runecrafting-constants';

describe('how many runes a piece of essence makes', () => {
    it.each([
        ['rs:air_rune', [11, 22, 33, 44, 55, 66, 77, 88, 99]],
        ['rs:mind_rune', [14, 28, 42, 56, 70, 84, 98]],
        ['rs:water_rune', [19, 38, 57, 76, 95]],
        ['rs:earth_rune', [26, 52, 78]],
        ['rs:fire_rune', [35, 70]],
        ['rs:body_rune', [46, 92]],
        ['rs:cosmic_rune', [59]],
        ['rs:chaos_rune', [74]],
        ['rs:nature_rune', [91]],
    ])('%s: one more from each of the levels %j (the RuneScape wiki, Runecrafting, 31 October 2006, rev 34710)', (rune, levels) => {
        const id = gameId(rune);
        expect(runeMultiplier(id, 1)).toBe(1);
        levels.forEach((level, more) => {
            expect([level, runeMultiplier(id, level - 1), runeMultiplier(id, level)]).toEqual([level, more + 1, more + 2]);
        });
        expect(runeMultiplier(id, 99)).toBe(levels.length + 1);
    });
});
