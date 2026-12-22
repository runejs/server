import { STAT_RANDOM_ROLL, statRandomOdds } from '@engine/world/skill-util/stat-random';
import data from '../../../../data/config/thieving.json';
import { type Odds, chanceOf } from './lock';

const PORT_SARIM = 9565;
const odds = data.lockedDoors.doors.find(({ object }) => object === PORT_SARIM)!.tries as unknown as Odds;
const percent = (level: number, lockpick: boolean, failures: number): number => {
    const [low, high] = chanceOf(odds, lockpick, failures);
    return Math.floor((statRandomOdds(level, low, high) / STAT_RANDOM_ROLL) * 100);
};

describe("the cells of Port Sarim's jail (Mod Ash's odds)", () => {
    it.each([
        ['by hand', false, [0, 39], [82, 127]],
        ['with a lockpick', true, [23, 117], [106, 206]],
    ] as const)('%s, get better from the first try to the fourth, and no better after', (_, lockpick, first, last) => {
        const at = (failures: number) => [percent(1, lockpick, failures), percent(99, lockpick, failures)];
        expect(at(0)).toEqual([...first]);
        expect(at(3)).toEqual([...last]);
        expect(at(40)).toEqual([...last]);
        for (const level of [1, 99]) {
            const steps = [1, 2, 3].map(failures => percent(level, lockpick, failures) - percent(level, lockpick, failures - 1));
            expect(Math.max(...steps) - Math.min(...steps)).toBeLessThanOrEqual(1);
        }
    });

    it('always let a player of level 1 out in the end', () => {
        // Four tries in five from the fourth on: twenty of them fail once in a hundred million million
        const [low, high] = chanceOf(odds, false, 3);
        expect((1 - statRandomOdds(1, low, high) / STAT_RANDOM_ROLL) ** 20).toBeLessThan(1e-14);
        // And with a lockpick the fourth cannot fail
        expect(percent(1, true, 3)).toBeGreaterThanOrEqual(100);
    });
});
