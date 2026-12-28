import { SeededRandomSource } from '@engine/util/rng';
import { canStandAt } from '@engine/world/map/standing';
import * as obstacles from '@plugins/skills/agility/obstacles';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';
import { shortcutUser } from './util/use-shortcut';

/**
 * The shortcuts that can go wrong, with the dice against the player: the stuck pipe and Cairn Isle's slide as OSRS records
 * them (cap1437 t146, cap73 t2811 to t2817), the Brimhaven Dungeon stones as Lost City 289 has them, and the logs
 * over rivers with the fall Lost City 377 gives Shilo Village's. The Wilderness course's stones and ridge too (cap449 t363, cap451 t15).
 */
type Tile = [number, number];
const SHILO_LOG = 2332;
/** A lit bullseye lantern, for the stones in the swamp's caves: water does not put it out. */
const LANTERN = 4550;
/** Taverley's pipe needs it, the highest of them. */
const LEVEL = 70;
/** human_walk_logbalance_stumble, and its line. */
const STUMBLE = 764;
const LAVA = '...You lose your footing and fall into the lava.';
/** human_hit2 to _4, female_hit and _hit2 (hit-sounds.plugin.ts): one for each hit, and no more. */
const CRIES = [514, 515, 516, 506, 508];
/** The stones are sure from 70 up. */
const STONES_LEVEL = 60;

describe('falling off agility shortcuts', () => {
    let scene: Scene;
    let time: Lockstep;
    let user: ReturnType<typeof shortcutUser>;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** Uses the object with the worst of luck: each tick's messages, sounds and tile, the hitpoints lost and the XP paid. */
    const unlucky = async (from: Tile, id: number, at: Tile, option: string, ticks = 24, hitpoints = 99) => {
        self().skills.setLevel('hitpoints', hitpoints);
        await user.put(from);
        const xp = self().skills.agility.exp;
        const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.999);
        const seen: Observation[][] = [];
        // The lowest they come to: a hitpoint may heal back before the end
        let lowest = hitpoints;
        try {
            await user.use(id, at, option);
            for (let i = 0; i < ticks; i++) {
                seen.push((await time.advance(1)).observations);
                lowest = Math.min(lowest, self().skills.getLevel('hitpoints'));
            }
        } finally {
            dice.mockRestore();
        }
        const all = (type: string, value: (o: Observation) => unknown) =>
            seen.flatMap((observations, i) => observations.filter(o => o.type === type).map(o => [i, value(o)] as [number, unknown]));
        return {
            messages: all('message.ReceiveChatboxMessage', o => String(o.message)),
            sounds: all('message.PlaySound', o => o.soundId),
            animations: all('self.animation', o => o.id),
            hits: all('self.hit', o => o.damage),
            cries: all('message.PlaySound', o => o.soundId).filter(([, sound]) => CRIES.includes(Number(sound))),
            moves: all('self.moved', o => [(o.to as { x: number }).x, (o.to as { y: number }).y]),
            at: [self().position.x, self().position.y],
            lost: hitpoints - lowest,
            xp: self().skills.agility.exp - xp,
        };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 72 });
        scene.placePlayer({ at: { x: 3149, y: 9906 }, skills: { agility: LEVEL, hitpoints: 99 }, inventory: [LANTERN] });
        const begun = await scene.begin();
        time = begun.time;
        user = shortcutUser(scene, begun.player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ["Edgeville Dungeon's", [3149, 9906], 9295, [3150, 9906], [3155, 9906]],
        ["Taverley Dungeon's", [2886, 9799], 9293, [2887, 9799], [2892, 9799]],
    ] as [string, Tile, number, Tile, Tile][])('sticks in %s pipe, and comes through hurt and paid', async (_, from, id, at, out) => {
        const stuck = await unlucky(from, id, at, 'Squeeze-through');
        const line = stuck.messages.find(([, text]) => text === 'You get stuck...and have to force yourself through the pipe.');
        expect(line).toBeDefined();
        // With the second squeeze's sound, as recorded
        expect(stuck.sounds.filter(([, sound]) => sound === 2489).pop()![0]).toBe(line![0]);
        // The hurt too (cap1437 t146)
        expect(stuck.hits).toEqual([[line![0], 6]]);
        expect(stuck.cries.map(([tick]) => tick)).toEqual([line![0]]);
        expect(stuck).toMatchObject({ at: out, lost: 6 });
        expect(stuck.xp).toBeCloseTo(10);
    });

    it('is not hurt by a pipe at six hitpoints', async () => {
        const stuck = await unlucky([3149, 9906], 9295, [3150, 9906], 'Squeeze-through', 24, 6);
        expect(stuck.messages.map(([, text]) => text)).toContain('You get stuck...and have to force yourself through the pipe.');
        expect(stuck).toMatchObject({ at: [3155, 9906], lost: 0 });
    });

    it("slides back down Cairn Isle's rocks, hurt twice and unpaid", async () => {
        const slid = await unlucky([2795, 2979], 2231, [2794, 2979], 'Climb');
        const line = slid.messages.find(([, text]) => text === 'You fall and hurt yourself.')!;
        // The slide (739, stumble_loop) two ticks before the line
        expect(slid.animations).toContainEqual([line[0] - 2, 739]);
        expect(slid.sounds).toContainEqual([line[0] - 2, 2493]);
        // Twice a twentieth of 99 and one, with the line (cap73 t2817)
        expect(slid.hits.map(([tick]) => tick)).toEqual([line[0], line[0]]);
        expect(slid.cries.map(([tick]) => tick)).toEqual([line[0], line[0]]);
        expect(slid).toMatchObject({ at: [2795, 2979], lost: 10, xp: 0 });
    });

    it.each([
        ['north', [2400, 4402], [2400, 4404], 3279, 2592],
        ['south', [2400, 4404], [2400, 4402], 3278, 2593],
    ] as [string, Tile, Tile, number, number][])(
        "is caught in Zanaris' jutting wall going %s, and comes through hurt twice",
        async (_, from, out, isCaught, struggles) => {
            const caught = await unlucky(from, 12127, [2400, 4403], 'Squeeze-past');
            const line = caught.messages.find(([, text]) => text === 'You try to squeeze past.')![0];
            // Tick by tick as recorded (cap359 t5599 to t5605)
            expect(caught.animations.filter(([, id]) => [isCaught, struggles, 1115].includes(Number(id)))).toEqual([
                [line, isCaught],
                [line + 2, struggles],
                [line + 3, struggles],
                [line + 4, struggles],
                [line + 5, 1115],
            ]);
            expect(caught.sounds).toContainEqual([line, 2489]);
            expect(caught.hits).toEqual([
                [line + 6, 5],
                [line + 6, 5],
            ]);
            expect(caught).toMatchObject({ at: out, lost: 10 });
            expect(caught.xp).toBeCloseTo(6);
        },
    );

    it.each([
        ['north', [2649, 9562], 5110, [2649, 9561], [2648, 9562]],
        ['south', [2647, 9557], 5111, [2647, 9558], [2648, 9557]],
    ] as [string, Tile, number, Tile, Tile][])(
        "falls into the lava off Brimhaven Dungeon's stones, back out where they came from: %s",
        async (_, from, id, at, out) => {
            trainedTo(self(), 'agility', STONES_LEVEL);
            const fell = await unlucky(from, id, at, 'Jump-from');
            trainedTo(self(), 'agility', LEVEL);
            // Told so as they stumble, two ticks before the landing (cap449 t363)
            const line = fell.messages.find(([, text]) => text === LAVA)![0];
            expect(fell.animations).toContainEqual([line, STUMBLE]);
            expect(fell.moves.at(-1)![0]).toBe(line + 2);
            // The hurt in the landing's own tick (WR-18, cap449 t365)
            expect(fell.hits.map(([tick]) => tick)).toEqual([fell.moves.at(-1)![0]]);
            expect(fell.cries.map(([tick]) => tick)).toEqual([fell.moves.at(-1)![0]]);
            expect(fell.sounds.map(([, sound]) => sound)).toContain(2412);
            expect(fell).toMatchObject({ at: out, lost: 10, xp: 0 });
        },
    );

    it.each([
        ['east', [2682, 9506], 5088, [2683, 9506], [2681, 9507]],
        ['west', [2687, 9506], 5090, [2686, 9506], [2688, 9508]],
    ] as [string, Tile, number, Tile, Tile][])(
        "falls into the lava off Brimhaven Dungeon's log, back out where they came from: going %s",
        async (_, from, id, at, out) => {
            trainedTo(self(), 'agility', STONES_LEVEL);
            const fell = await unlucky(from, id, at, 'Walk-across');
            trainedTo(self(), 'agility', LEVEL);
            // Told so as they stumble, two ticks before the landing (cap449 t363)
            const line = fell.messages.find(([, text]) => text === LAVA)![0];
            expect(fell.animations).toContainEqual([line, STUMBLE]);
            expect(fell.moves.at(-1)![0]).toBe(line + 2);
            // The hurt in the landing's own tick (WR-18, cap449 t365)
            expect(fell.hits.map(([tick]) => tick)).toEqual([fell.moves.at(-1)![0]]);
            expect(fell.cries.map(([tick]) => tick)).toEqual([fell.moves.at(-1)![0]]);
            expect(fell.sounds.map(([, sound]) => sound)).toContain(2412);
            expect(fell).toMatchObject({ at: out, lost: 10, xp: 0 });
            expect(canStandAt(self().instance, self().position)).toBe(true);
        },
    );

    it("falls into the lava off the Wilderness course's stones, told so as they stumble", async () => {
        const fell = await unlucky([3002, 3960], 2311, [3001, 3960], 'Cross');
        const line = fell.messages.find(([, text]) => text === LAVA)![0];
        expect(fell.animations).toContainEqual([line, STUMBLE]);
        expect(fell.moves.find(([tick]) => tick > line)).toEqual([line + 2, [3002, 3963]]);
        // A skeleton may strike there as well
        expect(fell.hits[0][0]).toBe(line + 2);
        expect(fell.sounds).toContainEqual([line + 2, 2412]);
    });

    it("falls off the Wilderness course's ridge, in the wolf pit a tick after the stumble", async () => {
        const glides = jest.spyOn(self(), 'exactMove');
        const fell = await unlucky([2998, 3916], 2309, [2998, 3917], 'Open');
        const line = fell.messages.find(([, text]) => text === 'You lose your footing and fall into the wolf pit.')![0];
        expect(fell.animations).toContainEqual([line, STUMBLE]);
        expect(fell.moves.find(([tick]) => tick > line)).toEqual([line + 1, [3001, 3923]]);
        expect(glides).not.toHaveBeenCalled();
        glides.mockRestore();
    });

    it.each([
        ["East Ardougne's, going east", [2598, 3336], 9328, [2599, 3336], [2603, 3330], 6],
        ["East Ardougne's, going west", [2602, 3336], 9330, [2601, 3336], [2598, 3330], 6],
        ["the Sinclair Mansion's, going north", [2722, 3592], 9324, [2722, 3593], [2727, 3597], 6],
        ["the Sinclair Mansion's, going south", [2722, 3596], 9322, [2722, 3595], [2727, 3590], 6],
        ["Shilo Village's, going west", [2910, 3049], SHILO_LOG, [2909, 3049], [2903, 3057], 6],
    ] as [string, Tile, number, Tile, Tile, number][])('is washed down the river off the log: %s', async (_, from, id, at, bank, lost) => {
        const fell = await unlucky(from, id, at, id === SHILO_LOG ? 'Cross' : 'Walk-across', 32);
        const said = fell.messages.map(([, text]) => text).filter(text => !String(text).includes('music track'));
        expect(said).toEqual([
            'You attempt to walk across the slippery log.',
            'You lose your footing and fall into the water.',
            "You're being washed down the river.",
            "You feel like you're drowning...",
            'You finally come to shore.',
        ]);
        expect(fell).toMatchObject({ at: bank, lost });
        expect(fell.xp).toBeCloseTo(2);
        expect(canStandAt(self().instance, self().position)).toBe(true);
    });

    it("misses a hold on Yanille's bars at OSRS's odds", async () => {
        const footing = jest.spyOn(obstacles, 'keepsFooting');
        const fell = await unlucky([2598, 9488], 2321, [2598, 9489], 'Swing across');
        expect(footing).toHaveBeenCalledWith(self(), 45, 325);
        footing.mockRestore();
        expect(fell.messages.map(([, text]) => text)).toContain('You miss the hand hold and fall to the level below.');
        expect(fell.xp).toBe(0);
    });

    it.each([
        [5948, [3208, 9572], [3206, 9572], [3206, 9571], [3204, 9572]],
        [5949, [3221, 9556], [3221, 9554], [3222, 9554], [3221, 9552]],
    ] as [number, Tile, Tile, Tile, Tile][])(
        'slips off the slimy stone %i into the water with a splash, and out beyond, as recorded',
        async (id, from, stone, water, out) => {
            const sent = jest.spyOn(self().outgoingPackets, 'sendStationaryGraphic');
            const slipped = await unlucky(from, id, stone, 'Jump-across');
            const splashes = sent.mock.calls.map(([position, graphic, , delay]) => [position.x, position.y, graphic, delay]);
            sent.mockRestore();
            expect(splashes).toEqual([[...water, 68, 1]]);
            const line = slipped.messages.find(([, text]) => text === 'You slip over on the slimy stone.')![0];
            // cap1441 t38 to t43: in a tick after the line, out two ticks on, and the last line two after that
            const moved = slipped.moves.filter(([tick]) => tick >= line).map(([tick, to]) => [tick - line, to]);
            expect(moved).toEqual([
                [1, water],
                [3, out],
            ]);
            expect(slipped.messages).toContainEqual([line + 5, 'You scramble out of the muddy water.']);
            expect(slipped).toMatchObject({ at: out, lost: 0 });
            expect(slipped.xp).toBeCloseTo(1);
        },
    );

    it('puts whoever leaves the world caught in the jutting wall on its far side', async () => {
        await user.put([2400, 4402]);
        const footing = jest.spyOn(obstacles, 'keepsFooting').mockReturnValue(false);
        try {
            await user.use(12127, [2400, 4403], 'Squeeze-past');
            for (let waited = 0; self().position.y !== 4403 && waited < 8; waited++) {
                await time.advance(1);
            }
            expect(self().position.y).toBe(4403);
            await scene.relog(time);
        } finally {
            footing.mockRestore();
        }
        await time.advance(2);
        expect([self().position.x, self().position.y]).toEqual([2400, 4404]);
    });
});
