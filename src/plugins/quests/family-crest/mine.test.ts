import { DOORS, LEVER_IDS } from './mine';

type Levers = Parameters<(typeof DOORS)[number]>[0];

/** The doors of the crest's mine, by their numbers in the 435 cache. */
const Door = { north: 2431, southWest: 2427, southEast: 2429, gold: 2430 } as const;

describe("the crest's mine", () => {
    const opens = (levers: Levers): string[] =>
        Object.entries(Door)
            .filter(([, id]) => DOORS[id](levers))
            .map(([name]) => name);

    /**
     * tip.it's guide of 7 August 2006, lever by lever, with the door it goes through next: "First go to the north wall and pull that lever (up),
     * then the south room and pull that lever (up), back to the north wall and pull the lever (down), then go in the north room and pull that
     * lever (up), go outside and pull the lever on the north wall (up), and then last you'll need to go to the south room and pull that lever down."
     */
    it.each<[keyof Levers, boolean, string]>([
        ['northUp', true, 'southEast'],
        ['southUp', true, 'southWest'],
        ['northUp', false, 'north'],
        ['northRoomUp', true, 'north'],
        ['northUp', true, 'southWest'],
        ['southUp', false, 'gold'],
    ])('lets the guide of August 2006 through: %s to %s, and the %s door', (lever, isUp, door) => {
        const done: Levers = { northUp: false, southUp: false, northRoomUp: false };
        const guide: [keyof Levers, boolean][] = [
            ['northUp', true],
            ['southUp', true],
            ['northUp', false],
            ['northRoomUp', true],
            ['northUp', true],
            ['southUp', false],
        ];
        // The guide pulls the north lever up twice: the second time with the north room's up
        const from = door === 'southWest' && lever === 'northUp' ? 3 : 0;
        const last = guide.findIndex(([name, up], at) => at >= from && name === lever && up === isUp);
        guide.slice(0, last + 1).forEach(([name, up]) => (done[name] = up));
        expect(opens(done)).toContain(door);
    });

    it('is shut to whoever has pulled nothing, and never opens every door at once', () => {
        expect(opens({ northUp: false, southUp: false, northRoomUp: false })).toEqual([]);
        for (let set = 0; set < 8; set++) {
            const open = opens({ northUp: !!(set & 1), southUp: !!(set & 2), northRoomUp: !!(set & 4) });
            expect(open.length).toBeLessThanOrEqual(2);
        }
    });

    it('has each lever pulled whether it is up or down', () => {
        expect([...LEVER_IDS].sort()).toEqual([2421, 2422, 2423, 2424, 2425, 2426]);
    });
});
