import { EXPERIENCE, chanceOf } from './deeds';
import { OUTER_DOORS_CHANGE_TICKS, TrueDoors } from './doors';
import { CHAMBERS, chamberOf, levelFor } from './rooms';

describe('Pyramid Plunder', () => {
    it('has eight chambers, each a level of ten harder, with its own things in it', () => {
        expect(CHAMBERS.map((_, chamber) => levelFor(chamber))).toEqual([21, 31, 41, 51, 61, 71, 81, 91]);
        CHAMBERS.forEach(({ chest, sarcophagus, doors }, chamber) => {
            expect(doors).toHaveLength(4);
            for (const [x, y] of [chest, sarcophagus, ...doors]) {
                expect(chamberOf({ x, y })).toBe(chamber);
            }
        });
        const doors = CHAMBERS.flatMap(chamber => chamber.doors.map(String));
        expect(new Set(doors).size).toBe(32);
    });

    it('opens doors as often as they were recorded to open', () => {
        // OSRS 1857, at levels 78 to 89: 341 of 426 without a lockpick; 552, at 95 to 99: 248 of 260 with one
        const onAverage = (deed: 'door' | 'doorWithLockpick', level: number): number =>
            [0, 1, 2, 3, 4, 5, 6].reduce((sum, chamber) => sum + chanceOf(deed, chamber, level), 0) / 7;
        expect(Math.abs(onAverage('door', 84) * 426 - 341)).toBeLessThan(8);
        expect(Math.abs(onAverage('doorWithLockpick', 97) * 260 - 248)).toBeLessThan(6);
    });

    it('is harder further in, but for the traps, and never surer than sure', () => {
        expect(chanceOf('urn', 7, 91)).toBeLessThan(chanceOf('urn', 0, 91));
        expect(chanceOf('trap', 7, 91)).toBe(chanceOf('trap', 0, 91));
        expect(chanceOf('doorWithLockpick', 0, 99)).toBeLessThanOrEqual(1);
    });

    it('gives for an urn searched straight away what looking for its snake and searching it give together, but in the fourth', () => {
        const together = EXPERIENCE.snake.map((experience, chamber) => experience + EXPERIENCE.urnWithSnakeSeen[chamber]);
        // 215 and not 210: so it is in October 2006, in the recordings and today
        expect(EXPERIENCE.urn.map((experience, chamber) => experience - together[chamber])).toEqual([0, 0, 0, 5, 0, 0, 0, 0]);
    });

    it('has one true door in each chamber but the last, the same until somebody begins, and then another', () => {
        const doors = new TrueDoors();
        const trueOnes = (): number[][] => CHAMBERS.map((_, chamber) => [0, 1, 2, 3].filter(door => doors.leadsOn(chamber, door)));
        const first = trueOnes();
        expect(first.map(each => each.length)).toEqual([1, 1, 1, 1, 1, 1, 1, 0]);
        expect(trueOnes()).toEqual(first);
        const seen = new Set<string>();
        for (let begun = 0; begun < 40; begun++) {
            doors.begun();
            seen.add(String(trueOnes()));
        }
        expect(seen.size).toBeGreaterThan(20);
    });

    it('has the mummy behind one of the four doors outside, for 25 minutes at a time', () => {
        const doors = new TrueDoors();
        const behind = (tick: number): number[] => [0, 1, 2, 3].filter(door => doors.hasMummy(door, tick));
        const first = behind(1);
        expect(first).toHaveLength(1);
        expect(behind(OUTER_DOORS_CHANGE_TICKS - 1)).toEqual(first);
        const later = new Set(Array.from({ length: 40 }, (_, nth) => String(behind((nth + 1) * OUTER_DOORS_CHANGE_TICKS))));
        expect(later.size).toBe(4);
    });
});
