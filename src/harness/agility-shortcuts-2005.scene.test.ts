import { SeededRandomSource } from '@engine/util/rng';
import * as obstacles from '@plugins/skills/agility/obstacles';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { keepJournal } from './util/journal';
import { trainedTo } from './util/trained-to';
import { shortcutUser } from './util/use-shortcut';

/**
 * The agility shortcuts of 2005 and 2006 that OSRS was recorded using, each from where a player comes to it: where it
 * lands them and what it pays.
 */
/** The fall off a rock face. */
const CLIMB_FALL = 739;

describe('the 2005 and 2006 agility shortcuts', () => {
    let scene: Scene;
    let shortcut: ReturnType<typeof shortcutUser>['shortcut'];
    let seen: ReturnType<typeof shortcutUser>['seen'];
    let user: ReturnType<typeof shortcutUser>;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95 });
        scene.placePlayer({ at: { x: 3240, y: 3337 }, skills: { agility: 99, hitpoints: 99 } });
        const begun = await scene.begin();
        time = begun.time;
        user = shortcutUser(scene, begun.player, time);
        ({ shortcut, seen } = user);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("crawls through Yanille's underwall tunnel", async () => {
        expect(await shortcut([2575, 3112], 9302, [2575, 3111], 'Climb-into', [2575, 3107])).toBe(0);
    });

    it("jumps Varrock's south fence", async () => {
        expect(await shortcut([3240, 3336], 9300, [3240, 3335], 'Jump-over', [3240, 3334])).toBe(0);
        // The run-up (1995, jump_blades) and then the hurdle over (1603), as recorded
        expect(seen.animations).toEqual(expect.arrayContaining([1995, 1603]));
        expect(seen.sounds).toContain(2464);
    });

    it("jumps Burgh de Rott's low fence", async () => {
        expect(await shortcut([3475, 3221], 12776, [3474, 3221], 'Jump-over', [3473, 3221])).toBe(0);
    });

    it("squeezes through Edgeville dungeon's pipe", async () => {
        expect(await shortcut([3149, 9906], 9295, [3150, 9906], 'Squeeze-through', [3155, 9906])).toBeCloseTo(10);
    });

    it("climbs the Gnome Stronghold's rocks from the tile beside them, up and down, as recorded", async () => {
        const journal = keepJournal(user.self());
        const climbs = async (from: [number, number], rock: number, at: [number, number], to: string) => {
            await user.put(from);
            journal.splice(0);
            await user.use(rock, at, 'Climb');
            for (let tick = 0; tick < 25 && user.where() !== to; tick++) {
                await time.advance(1);
            }
            await time.advance(4);
            expect(user.where()).toBe(to);
            const [{ tick: first }] = journal.filter(({ what }) => what === 'step');
            return journal
                .filter(({ what }) => ['step', 'sound', 'gesture'].includes(what))
                .map(({ tick, what, detail }) => `${tick - first} ${what} ${detail}`);
        };
        const paid = user.self().skills.agility.exp;
        // Nobody stands on the rock itself, 2487,3515. OSRS 1149 t8619 to t8629
        expect(await climbs([2486, 3515], 9316, [2487, 3515], '2489,3521,0')).toEqual([
            '0 step 2487,3515',
            '3 gesture 1148',
            '3 sound 2454',
            '7 step 2489,3517',
            '9 gesture 1148',
            '9 sound 2454',
        ]);
        // OSRS 358 t3401 to t3410
        expect(await climbs([2489, 3521], 9317, [2489, 3520], '2486,3514,0')).toEqual([
            '0 sound 2454',
            '0 step 2489,3520',
            '1 step 2489,3519',
            '2 step 2489,3518',
            '3 step 2489,3517',
            '4 step 2488,3516',
            '6 sound 2454',
            '6 step 2487,3515',
            '7 step 2486,3514',
        ]);
        expect(user.self().skills.agility.exp).toBe(paid);
    });

    it("scrambles over Trollheim's easy rocks", async () => {
        // 8 XP, as recorded on ordinary worlds
        expect(await shortcut([2872, 3671], 9303, [2871, 3671], 'Climb', [2869, 3671])).toBeCloseTo(8);
    });

    it("crosses Brimhaven dungeon's stepping stones, and back", async () => {
        expect(await shortcut([2649, 9562], 5110, [2649, 9561], 'Jump-from', [2647, 9557])).toBeCloseTo(7.5);
        expect(await shortcut([2647, 9557], 5111, [2647, 9558], 'Jump-from', [2649, 9562])).toBeCloseTo(7.5);
    });

    it("walks Brimhaven Dungeon's log to the red dragons at 30, and back at any level", async () => {
        const me = scene.world.findPlayer(scene.username)!;
        trainedTo(me, 'agility', 30);
        const footing = jest.spyOn(obstacles, 'keepsFooting').mockReturnValue(true);
        const said = jest.spyOn(me, 'sendMessage');
        const stance = jest.spyOn(me, 'overrideStance');
        try {
            expect(await shortcut([2682, 9506], 5088, [2683, 9506], 'Walk-across', [2687, 9506])).toBeCloseTo(10);
            const lines = said.mock.calls.map(([line]) => String(line));
            expect(lines).toEqual(
                expect.arrayContaining(['You walk carefully across the slippery log...', '...You make it safely to the other side.']),
            );
            // The log-balance gait on, and off again at the end
            expect(stance.mock.calls).toEqual([[obstacles.LOG_BALANCE], [null]]);
            expect(seen.sounds.filter(sound => sound === obstacles.Sound.LOG_BALANCE)).toHaveLength(2);

            trainedTo(me, 'agility', 1);
            expect(await shortcut([2687, 9506], 5090, [2686, 9506], 'Walk-across', [2682, 9506])).toBeCloseTo(10);

            trainedTo(me, 'agility', 29);
            said.mockClear();
            expect(await shortcut([2682, 9506], 5088, [2683, 9506], 'Walk-across', [2682, 9506])).toBe(0);
            expect(said).toHaveBeenCalledWith('You need an Agility level of 30 to cross the log.', true);
            me.interfaceState.closeAllSlots();
        } finally {
            [footing, said, stance].forEach(spy => spy.mockRestore());
            trainedTo(me, 'agility', 99);
        }
    });

    it("walks East Ardougne's log", async () => {
        // This can be fallen off: the lowest roll keeps the player on their feet
        const roll = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
        const paid = await shortcut([2598, 3336], 9328, [2599, 3336], 'Walk-across', [2602, 3336]).finally(() => roll.mockRestore());
        expect(paid).toBeCloseTo(4);
        // log_balance with each tick's two tiles, as recorded
        expect(seen.sounds.filter(id => id === 2470)).toHaveLength(2);
    });

    it("climbs the Slayer Tower's spiked chain", async () => {
        // The reach and 3 XP, as recorded
        expect(await shortcut([3422, 3551], 9319, [3422, 3550], 'Climb-up', [3422, 3551, 1])).toBeCloseTo(3);
        expect(seen.animations).toContain(828);
    });

    it("climbs back down the Slayer Tower's spiked chain, reaching (828) as for up", async () => {
        expect(await shortcut([3422, 3551, 1], 9320, [3422, 3550], 'Climb-down', [3422, 3551, 0])).toBeCloseTo(3);
        expect(seen.animations).toContain(828);
        expect(seen.animations).not.toContain(827);
    });

    it("leaps the Lumbridge Swamp Caves' stones: onto the stone, and off it four ticks later", async () => {
        expect(await shortcut([3221, 9557], 5949, [3221, 9554], 'Jump-across', [3221, 9552])).toBeCloseTo(3);
        expect(seen.animations.filter(id => id === 769)).toHaveLength(2);
        expect(seen.messages).toContain('You leap across with a mighty leap!');
    });

    it("squeezes through Brimhaven Dungeon's pipe both ways, as recorded", async () => {
        expect(await shortcut([2698, 9492], 5099, [2698, 9493], 'Squeeze-through', [2698, 9500])).toBeCloseTo(8.5);
        expect(seen.animations.filter(id => id === 749)).toHaveLength(2);
        expect(seen.sounds.filter(id => id === 2489)).toHaveLength(2);
        expect(await shortcut([2698, 9500], 5099, [2698, 9498], 'Squeeze-through', [2698, 9492])).toBeCloseTo(8.5);
    });

    it('keeps the Fremennik strange floor to 81 and the crevice to 62, as Jagex listed them in October 2006', async () => {
        const { self, put, use } = user;
        for (const list of Object.values(seen)) {
            list.length = 0;
        }
        try {
            trainedTo(self(), 'agility', 80);
            await put([2777, 10003]);
            await use(9326, [2774, 10003], 'Jump-over');
            await time.advance(6);
            expect(seen.messages).toContain('You need an Agility level of 81 to use this shortcut.');
            trainedTo(self(), 'agility', 61);
            await put([2735, 10008]);
            await use(9321, [2734, 10008], 'Squeeze-through');
            await time.advance(6);
            expect(seen.messages).toContain('You need an Agility level of 62 to use this shortcut.');
        } finally {
            trainedTo(self(), 'agility', 99);
        }
    });

    it("springs the Fremennik strange floor's trap with the jump, hurts a tick later and pays all the same", async () => {
        const { self, put, use } = user;
        self().skills.setLevel('agility', 81);
        const LINE = 'You trigger the trap as you jump over it.';
        let caught = false;
        for (let jump = 0; jump < 40 && !caught; jump++) {
            self().skills.setLevel('hitpoints', 99);
            await put([2776, 10003]);
            const before = self().skills.agility.exp;
            await use(9326, [2774, 10003], 'Jump-over');
            const heard = (await time.advance(12)).observations as Array<{ type: string; tick: number } & Record<string, unknown>>;
            const tickOf = (test: (o: (typeof heard)[number]) => boolean) => heard.find(test)?.tick;
            expect(self().skills.agility.exp - before).toBeCloseTo(5);
            const told = tickOf(({ message }) => message === LINE);
            if (told === undefined) {
                continue;
            }
            caught = true;
            expect(tickOf(({ type, id }) => type === 'self.animation' && id === 1603)).toBe(told);
            expect(tickOf(({ type, soundId }) => type === 'message.PlaySound' && soundId === 1383)).toBe(told);
            expect(tickOf(({ type }) => type === 'self.hit')).toBe(told + 1);
        }
        self().skills.setLevel('agility', 99);
        expect(caught).toBe(true);
    }, 300_000);

    it("climbs Trollheim's very easy rocks as recorded, or falls back hurt", async () => {
        const { self, put, use, where } = user;
        await put([2886, 3683]);
        for (const list of Object.values(seen)) {
            list.length = 0;
        }
        const before = self().skills.agility.exp;
        await use(3803, [2885, 3683], 'Climb');
        for (let tick = 0; tick < 10 && where() === '2886,3683,0'; tick++) {
            await time.advance(1);
        }
        await time.advance(4);
        if (where() === '2884,3683,0') {
            // The climb down (740), and 1 XP
            expect(seen.animations).toContain(740);
            expect(self().skills.agility.exp - before).toBeCloseTo(1);
        } else {
            // The recorded fall (739), two tiles back, hurt
            expect(where()).toBe('2888,3683,0');
            expect(seen.animations).toContain(739);
            expect(seen.messages).toContain('You fall and hurt yourself.');
        }
    });

    it.each([
        ['the pair going west and east', 3803, [2885, 3683], [2886, 3683], [2884, 3683]],
        ['its upper rock', 3804, [2885, 3684], [2886, 3684], [2884, 3684]],
        ['the pair going north and south', 3803, [2888, 3661], [2888, 3662], [2888, 3660]],
        ['its western rock', 3804, [2887, 3661], [2887, 3662], [2887, 3660]],
    ] as [string, number, [number, number], [number, number], [number, number]][])(
        "goes over Trollheim's very easy rocks, there and back: %s",
        async (_, id, rock, one, other) => {
            // The lowest roll keeps the player on their feet
            const roll = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
            try {
                expect(await shortcut(one, id, rock, 'Climb', other)).toBeCloseTo(1);
                expect(await shortcut(other, id, rock, 'Climb', one)).toBeCloseTo(1);
            } finally {
                roll.mockRestore();
            }
        },
    );

    it('slips on a slimy swamp stone as recorded: into the water, out the far side, 1 XP', async () => {
        const { self, put, use, where } = user;
        // At level 1 a slip comes four times in five; leapt until one does
        trainedTo(self(), 'agility', 1);
        let slipped = false;
        for (let attempt = 0; attempt < 8 && !slipped; attempt++) {
            await put([3221, 9557]);
            for (const list of Object.values(seen)) {
                list.length = 0;
            }
            const before = self().skills.agility.exp;
            await use(5949, [3221, 9554], 'Jump-across');
            for (let tick = 0; tick < 16 && where() !== '3221,9552,0'; tick++) {
                await time.advance(1);
            }
            await time.advance(3);
            slipped = seen.messages.includes('You slip over on the slimy stone.');
            if (slipped) {
                expect(where()).toBe('3221,9552,0');
                expect(seen.messages).toContain('You scramble out of the muddy water.');
                expect(seen.animations).toContain(764);
                expect(seen.sounds).toEqual(expect.arrayContaining([2493, 1658]));
                expect(self().skills.agility.exp - before).toBeCloseTo(1);
            }
        }
        trainedTo(self(), 'agility', 99);
        expect(slipped).toBe(true);
    });

    /** What comes of an obstacle one does not keep one's feet on, each by its ticks from the fall. */
    const slips = async (from: [number, number], id: number, at: [number, number], ends: string): Promise<string[]> => {
        const footing = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.999);
        try {
            await user.put(from);
            const journal = keepJournal(user.self());
            await user.use(id, at, 'Climb');
            const fall = () => journal.find(({ what, detail }) => what === 'gesture' && detail === CLIMB_FALL);
            for (let tick = 0; tick < 25 && !fall(); tick++) {
                await time.advance(1);
            }
            await time.advance(6);
            expect(user.where()).toBe(ends);
            return journal.map(({ tick, what, detail }) => `${tick - fall()!.tick} ${what} ${detail}`);
        } finally {
            footing.mockRestore();
        }
    };

    it("slides back down Cairn Isle's rocks as recorded, hurt twice", async () => {
        const exp = user.self().skills.agility.exp;
        // OSRS 73 t2811 to t2817: two steps up, and back at the foot with the fall in the tick after
        const hurt = await slips([2795, 2979], 2231, [2794, 2979], '2795,2979,0');
        expect(hurt).toEqual(expect.arrayContaining(['-2 step 2794,2979', '-1 step 2793,2979', '0 sound 2493', '2 gesture -1']));
        expect(hurt.filter(each => /^\S+ hurt /.test(each)).map(each => each.split(' ')[0])).toEqual(['2', '2']);
        expect(user.self().skills.agility.exp).toBe(exp);
    });

    it("falls back from Trollheim's very easy rocks, hurt two ticks on", async () => {
        const exp = user.self().skills.agility.exp;
        const hurt = await slips([2886, 3683], 3803, [2885, 3683], '2888,3683,0');
        expect(hurt).toEqual(expect.arrayContaining(['0 sound 2493', '2 gesture -1']));
        expect(hurt.filter(each => /^\S+ hurt /.test(each)).map(each => each.split(' ')[0])).toEqual(['2']);
        expect(user.self().skills.agility.exp).toBe(exp);
    });

    it("climbs over Cairn Isle's rock slide", async () => {
        // XP as the slide ends (recorded; Lost City's 1)
        // This can be fallen off: the lowest roll keeps the player on their feet
        const roll = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
        const paid = await shortcut([2795, 2979], 2231, [2794, 2979], 'Climb', [2791, 2979]).finally(() => roll.mockRestore());
        expect(paid).toBeCloseTo(1);
    });

    it("squeezes through the Salve's north railing", async () => {
        expect(await shortcut([3425, 3483], 9337, [3425, 3484], 'Squeeze-through', [3425, 3484])).toBe(0);
    });

    it("climbs up the Salve's rocks", async () => {
        expect(await shortcut([3424, 3476], 9335, [3425, 3476], 'Climb', [3427, 3477])).toBe(0);
    });

    it("climbs back down the Salve's rocks", async () => {
        expect(await shortcut([3427, 3477], 9336, [3426, 3477], 'Climb', [3424, 3476])).toBe(0);
    });

    it("squeezes out through the Salve's south railing", async () => {
        expect(await shortcut([3424, 3476], 9334, [3424, 3476], 'Squeeze-through', [3423, 3476])).toBe(0);
    });

    it("jumps down Port Phasmatys' weathered wall", async () => {
        expect(await shortcut([3670, 9888, 3], 9308, [3670, 9888], 'Jump-down', [3671, 9888, 2])).toBe(0);
    });
});
