import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal } from './util/journal';
import { shortcutUser } from './util/use-shortcut';

/**
 * Leaps, ledges and ladders tick by tick, each beside its recording: every step, movement, sound, line and experience, counted from the first
 * movement (plans/server/review/moments-replayed.md).
 */
describe('obstacles, to the tick', () => {
    let scene: Scene;
    let time: Lockstep;
    let user: ReturnType<typeof shortcutUser>;
    let journal: Entry[];

    /** What comes of a click, from the first movement of the number given on, and the steps before it. */
    const course = async (
        from: [number, number, number?],
        [id, at, option]: [number, [number, number], string],
        first: number,
        ticks = 22,
    ): Promise<string[]> => {
        await user.put(from);
        journal.splice(0);
        await user.use(id, at, option);
        await time.advance(ticks);
        const start = journal.find(({ what, detail }) => what === 'gesture' && detail === first)?.tick ?? Number.NaN;
        return journal
            .filter(({ what }) => ['step', 'sound', 'gesture', 'line', 'experience', 'hurt'].includes(what))
            .filter(({ what, detail }) => what !== 'gesture' || detail !== -1)
            .map(({ tick, what, detail }) => `${tick - start} ${what} ${detail}`);
    };
    const saw = (seen: string[], ...expected: string[]): void => {
        expect(expected.filter(entry => !seen.includes(entry))).toEqual([]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 97 });
        scene.placePlayer({ at: { x: 3240, y: 3337 }, skills: { agility: 99, hitpoints: 99 } });
        const begun = await scene.begin();
        time = begun.time;
        user = shortcutUser(scene, begun.player, time);
        journal = keepJournal(user.self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each<[string, [number, number], number, [number, number], string, string]>([
        // OSRS 349 t1617 to t1621, 349 t1934 to t1938, 3063 t56 to t62, 1846 t5895 to t5900
        ["Varrock's fence southwards", [3240, 3337], 9300, [3240, 3335], '3240,3338', '3240,3334'],
        ["Varrock's fence northwards", [3240, 3332], 9300, [3240, 3335], '3240,3331', '3240,3335'],
        ["Burgh de Rott's fence westwards", [3475, 3221], 12776, [3474, 3221], '3477,3221', '3473,3221'],
        ["Burgh de Rott's fence eastwards", [3472, 3221], 12776, [3474, 3221], '3471,3221', '3475,3221'],
    ])('runs up to %s three ticks after stepping back, and jumps the tick after', async (_, from, id, at, runsFrom, lands) => {
        const seen = await course(from, [id, at, 'Jump-over'], 1995);
        saw(seen, `-3 step ${runsFrom}`, '0 sound 2464', '1 gesture 1603');
        expect(user.where()).toBe(`${lands},0`);
    });

    it("leaps Taverley's strange floor with its line and its XP as it lands, or springs its trap and is hurt the tick after", async () => {
        const outcomes = new Set<string>();
        for (let tries = 0; tries < 40 && outcomes.size < 2; tries++) {
            // OSRS 358 t1388 to t1393
            const seen = await course([2881, 9813], [9294, [2879, 9813], 'Jump-over'], 1995);
            saw(seen, '-3 step 2882,9813', '0 sound 2464', '1 gesture 1603');
            expect(user.where()).toBe('2877,9813,0');
            if (seen.includes('1 line You make the jump easily.')) {
                outcomes.add('cleared');
                saw(seen, '1 experience agility');
            } else {
                outcomes.add('caught');
                // As at the Fremennik floor, OSRS 1862 t14754 to t14756
                saw(seen, '1 line You trigger the trap as you jump over it.', '1 sound 1383', '2 experience agility');
                expect(seen.some(entry => entry.startsWith('2 hurt'))).toBe(true);
            }
        }
        expect([...outcomes].sort()).toEqual(['caught', 'cleared']);
    }, 600_000);

    it("tells of the Dwarven Mine's crevice the tick after the player is out of it", async () => {
        // OSRS 4001 t2058 to t2061
        const seen = await course([3028, 9806], [9325, [3029, 9806], 'Squeeze-through'], 2594);
        saw(
            seen,
            '0 sound 2489',
            '1 gesture 2590',
            '2 gesture 2595',
            '2 sound 2490',
            '3 line You climb your way through the narrow crevice.',
        );
    });

    it("edges along the pyramid's ledge from the tick of the first line, five tiles, and is done two ticks after", async () => {
        // OSRS 2932 t217 to t223, and t323 to t329 with the ledge that is left the other way
        const first = await course([3363, 2851, 1], [10860, [3364, 2851], 'Cross'], 753);
        saw(
            first,
            '0 step 3364,2851',
            '4 step 3368,2851',
            '6 gesture 759',
            '6 line You skillfully edge across the gap.',
            '6 experience agility',
        );
        const second = await course([3364, 2832, 1], [10886, [3362, 2831], 'Cross'], 753);
        saw(second, '0 step 3363,2832', '4 step 3359,2832', '6 gesture 758', '6 experience agility');
    });

    it("hangs over the pyramid's gap three tiles and then two at once, and lands two ticks after", async () => {
        // OSRS 2932 t314 to t320
        const seen = await course([3372, 2832, 1], [10882, [3370, 2831], 'Cross'], 3057);
        saw(
            seen,
            '0 sound 2450',
            '1 step 3371,2832',
            '3 step 3369,2832',
            '4 step 3367,2832',
            '6 gesture 3058',
            '6 sound 2455',
            '6 experience agility',
        );
    });

    it("walks the pyramid's plank from the tick of its line, and is paid the tick after the last step", async () => {
        // OSRS 2932 t256 to t261: no movement of its own, so counted from the line
        await user.put([3375, 2845, 1]);
        journal.splice(0);
        await user.use(10868, [3375, 2845], 'Cross');
        await time.advance(14);
        const at = (what: Entry['what'], detail: string) => journal.find(entry => entry.what === what && entry.detail === detail)!.tick;
        const line = at('line', 'You walk carefully across the slippery plank...');
        expect(['3375,2844', '3375,2840'].map(tile => at('step', tile) - line)).toEqual([0, 4]);
        expect(at('experience', 'agility') - line).toBe(5);
    });

    it("climbs out of Draynor's sewer with its line as one is up", async () => {
        // OSRS 321 t3964 to t3965
        const seen = await course([3118, 9644], [6436, [3118, 9643], 'Climb-up'], 828);
        saw(seen, '1 line You climb up the ladder.');
        expect(user.where()).toBe('3118,3243,0');
    });
});
