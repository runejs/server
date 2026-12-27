import { EXPERIENCE, chanceOf } from './deeds';
import { OUTER_DOORS_CHANGE_TICKS, TrueDoors } from './doors';
import { CHAMBERS, chamberOf, levelFor } from './rooms';
import { TombsTreasures, inUrn } from './treasures';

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

    it('shuffles the four tombs behind the four doors outside, for 25 minutes at a time', () => {
        const doors = new TrueDoors();
        const behind = (tick: number): number[] => [0, 1, 2, 3].map(door => doors.tombBehind(door, tick));
        const first = behind(1);
        expect([...first].sort()).toEqual([0, 1, 2, 3]);
        expect(behind(OUTER_DOORS_CHANGE_TICKS - 1)).toEqual(first);
        const later = new Set(Array.from({ length: 60 }, (_, nth) => behind((nth + 1) * OUTER_DOORS_CHANGE_TICKS).indexOf(0)));
        expect(later.size).toBe(4);
    });

    it('has one draw for all chests, which goes up a step every two chambers, as recorded', () => {
        // OSRS 1857 from t19393 and from t20826, 549 from t1555 and 1857 from t19896
        const RECORDED = [
            'stone_seal stone_scarab stone_scarab stone_statuette stone_statuette gold_seal gold_seal golden_scarab',
            'stone_scarab stone_scarab stone_statuette stone_statuette gold_seal gold_seal golden_scarab golden_scarab',
            'stone_scarab stone_statuette stone_statuette gold_seal gold_seal golden_scarab golden_scarab golden_statuette',
            'stone_statuette stone_statuette gold_seal gold_seal golden_scarab golden_scarab golden_statuette golden_statuette',
        ];
        const tomb = new TombsTreasures();
        const seen = new Set<string>();
        for (let begun = 0; begun < 80; begun++) {
            tomb.drawnAnew();
            seen.add(CHAMBERS.map((_, chamber) => tomb.inChest(chamber).replace('rs:', '')).join(' '));
        }
        expect([...seen].sort()).toEqual([...RECORDED].sort());
    });

    it('has the least in the first sarcophagus and a gold seal at most in the last', () => {
        const tomb = new TombsTreasures();
        const found = [0, 7].map(chamber => {
            const all = new Set<string>();
            for (let begun = 0; begun < 80; begun++) {
                tomb.drawnAnew();
                all.add(tomb.inSarcophagus(chamber));
            }
            return [...all].sort();
        });
        expect(found).toEqual([
            ['rs:pottery_scarab', 'rs:pottery_statuette', 'rs:stone_seal'],
            ['rs:gold_seal', 'rs:stone_statuette'],
        ]);
    });

    it('has in its urns what was recorded in the seventh and eighth chambers', () => {
        const shares = (chamber: number): Record<string, number> => {
            const counts: Record<string, number> = {};
            for (let roll = 0; roll < 1_000; roll++) {
                const treasure = inUrn(chamber, roll / 1_000);
                counts[treasure] = (counts[treasure] ?? 0) + 1;
            }
            return counts;
        };
        // 146 stone scarabs of 325, 102 stone statuettes of 221
        expect(Math.abs(shares(6)['rs:stone_scarab'] / 1_000 - 146 / 325)).toBeLessThan(0.03);
        expect(Math.abs(shares(7)['rs:stone_statuette'] / 1_000 - 102 / 221)).toBeLessThan(0.05);
        expect(Object.keys(shares(0))[0]).toBe('rs:ivory_comb');
        expect(Object.keys(shares(7)).at(-1)).toBe('rs:golden_statuette');
    });
});
