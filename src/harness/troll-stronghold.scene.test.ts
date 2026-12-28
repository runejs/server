import * as config from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { npcSoundsOf } from '@plugins/combat/core/sounds';
import { isFree } from '@plugins/combat/core/squares';
import { Stage } from '@plugins/quests/troll-stronghold/stages';
import { ROUND_GUARDS, onRound } from '@plugins/world/trollheim/storeroom-rounds';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { onFoot } from './util/on-foot';
import { questAt } from './util/quest-at';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * The trolls' stronghold (world/trollheim/troll-stronghold.plugin.ts), walked from where Trollheim Teleport lands: in at the front, down
 * the stairs to the kitchen and the storeroom, and out again; and what its locks say to one without a key, or without the quest.
 * That world is without its trolls; they have a scene of their own below.
 */
const QUEST = 'rs:troll_stronghold';
type Tile = [x: number, y: number, level: number];

describe("the trolls' stronghold", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let foot: ReturnType<typeof onFoot>;
    const self = () => scene.world.findPlayer(scene.username)!;
    const goTo = async ([x, y, level]: Tile) => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const walk = (x: number, y: number) => walkOnFoot(player, time, { x, y });
    const lines = (seen: Observation[]) =>
        seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    /** Clicks a thing, and gives what is said until the player stands still. */
    const told = async (id: number, at: [number, number], option: string): Promise<string[]> => {
        const said: string[] = [];
        const me = self();
        const { sendMessage } = me;
        me.sendMessage = ((line: string, ...rest: []) => {
            said.push(line);
            return sendMessage.call(me, line, ...rest);
        }) as typeof me.sendMessage;
        try {
            await foot.use(id, at, option);
        } finally {
            me.sendMessage = sendMessage;
        }
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3771 });
        scene.placePlayer({ at: { x: 2890, y: 3679 }, skills: { agility: 15, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        foot = onFoot(scene, player, time);
        questAt(self(), QUEST, Stage.beatDad);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is walked into from the top of the mountain, down to its kitchen and its storeroom', async () => {
        await walk(2842, 3691);
        await foot.use(3771, [2839, 3689], 'Enter');
        expect(foot.where()).toEqual([2837, 10090, 2]);
        await walk(2845, 10052);
        await foot.use(3789, [2843, 10051], 'Climb-down');
        expect(foot.where()).toEqual([2841, 10051, 1]);
        await walk(2852, 10051);
        await foot.use(3816, [2852, 10049], 'Open');
        expect(await told(3817, [2852, 10049], 'Search')).toEqual(['You search the drawers...', "You don't find anything."]);
        await foot.use(3817, [2852, 10049], 'Close');
        expect(await foot.sees(3816, [2852, 10049])).toBe(true);
        await foot.use(3789, [2852, 10061], 'Climb-down');
        expect(foot.where()).toEqual([2852, 10064, 0]);
        await walk(2869, 10084);
        expect(await told(3810, [2869, 10085], 'Open')).toEqual(['You need to find the right key to open this door.']);
    }, 300_000);

    it('is walked out of again', async () => {
        await walk(2853, 10064);
        await foot.use(3788, [2852, 10061], 'Climb-up');
        expect(foot.where()).toEqual([2852, 10060, 1]);
        await walk(2841, 10052);
        await foot.use(3788, [2842, 10051], 'Climb-up');
        expect(foot.where()).toEqual([2845, 10051, 2]);
        await walk(2837, 10090);
        await foot.use(3774, [2838, 10090], 'Leave');
        expect(foot.where()).toEqual([2840, 3690, 0]);
        await walk(2890, 3679);
    }, 300_000);

    it.each([
        ['down the northern stairs', 3789, [2843, 10108], [2845, 10109, 2], 'Climb-down', [2841, 10108, 1]],
        ['up them', 3788, [2842, 10108], [2841, 10108, 1], 'Climb-up', [2845, 10108, 2]],
        ["down the prison's", 3789, [2852, 10107], [2852, 10109, 1], 'Climb-down', [2852, 10105, 0]],
        ['up them', 3788, [2852, 10106], [2852, 10105, 0], 'Climb-up', [2852, 10109, 1]],
        ['out by the left of the front', 3773, [2838, 10089], [2837, 10089, 2], 'Leave', [2840, 3690, 0]],
        ['and the right', 3772, [2838, 10091], [2837, 10091, 2], 'Use', [2840, 3690, 0]],
    ] as [string, number, [number, number], Tile, string, Tile][])('leads %s', async (_way, id, at, from, option, to) => {
        await goTo(from);
        await foot.use(id, at, option);
        expect(foot.where()).toEqual(to);
    });

    it.each([
        ['the prison', 3780, [2848, 10107], [2846, 10108, 1], 'Unlock', 'You need a key.'],
        ["Eadgar's cell", 3765, [2832, 10082], [2834, 10082, 0], 'Unlock', 'You need a key to unlock this door.'],
        ["Godric's cell", 3767, [2832, 10078], [2834, 10078, 0], 'Unlock', 'You need a key to unlock this door.'],
        ['the secret door', 3762, [2827, 3647], [2827, 3645, 0], 'Open', "You don't know how to open the secret door."],
    ] as [string, number, [number, number], Tile, string, string][])(
        'keeps out of %s one who has no key',
        async (_place, id, at, from, option, line) => {
            await goTo(from);
            expect(await told(id, at, option)).toEqual([line]);
            expect(foot.where()[2]).toBe(from[2]);
        },
    );

    it('lets anybody inside out at the back, who then knows the secret door', async () => {
        await goTo([2824, 10051, 0]);
        expect(await told(3761, [2823, 10048], 'Open')).toEqual(['You open the door.']);
        expect(foot.where()).toEqual([2827, 3646, 0]);
        expect(await told(3762, [2827, 3647], 'Open')).toEqual(['You open the secret door.']);
        expect(foot.where()).toEqual([2823, 10050, 0]);
    });

    describe('for whoever has not begun its quest', () => {
        beforeEach(() => questAt(self(), QUEST, Stage.notStarted));
        afterAll(() => questAt(self(), QUEST, Stage.beatDad));

        it.each([
            ['the front', 3771, [2839, 3689], [2842, 3691, 0], 'Enter'],
            ['the back', 3762, [2827, 3647], [2827, 3645, 0], 'Open'],
        ] as [string, number, [number, number], Tile, string][])(
            'lets nobody in at %s who has not begun it',
            async (_door, id, at, from, option) => {
                await goTo(from);
                expect(await told(id, at, option)).toEqual(["That looks dangerous. I'll need a good reason before I venture that way."]);
                expect(foot.where()[2]).toBe(0);
                expect(foot.where()[1]).toBeLessThan(10000);
            },
        );

        it('lets in whoever has begun it', async () => {
            questAt(self(), QUEST, Stage.started);
            await goTo([2842, 3691, 0]);
            expect(await told(3771, [2839, 3689], 'Enter')).toEqual([]);
            expect(foot.where()).toEqual([2837, 10090, 2]);
        });

        it('keeps nobody in who has not', async () => {
            await goTo([2837, 10090, 2]);
            await foot.use(3774, [2838, 10090], 'Leave');
            expect(foot.where()).toEqual([2840, 3690, 0]);
            await goTo([2824, 10051, 0]);
            await foot.use(3761, [2823, 10048], 'Open');
            expect(foot.where()).toEqual([2827, 3646, 0]);
        });
    });

    it('has cells that stand open and shut', async () => {
        await goTo([2834, 10074, 0]);
        await foot.use(3764, [2831, 10074], 'Close');
        expect(await foot.sees(3763, [2832, 10074])).toBe(true);
        await foot.use(3763, [2832, 10074], 'Open');
        expect(await foot.sees(3764, [2831, 10074])).toBe(true);
        expect(lines((await time.advance(1)).observations)).toEqual([]);
    });
});

describe('its guards', () => {
    const SLEEPS = 1159;
    const SNORE = 869;
    const ZEDS = 277;

    it.each([
        ['Mushroom, before the front, sleeps and snores', 'rs:mushroom', SLEEPS, 3, 0],
        ['Twig, by the cells, sleeps and snores', 'rs:twig:1128', SLEEPS, 3, 1],
        ['Berry, by the cells, sleeps and snores', 'rs:berry:1129', SLEEPS, 3, 1],
        ["the storeroom's guard is awake", 'rs:guard:1142', 286, 0, 0],
    ])(
        '%s',
        async (_who, key, stance, atLeast, seenBefore) => {
            const scene = await Scene.create({ seed: 3772 });
            try {
                const guard = await scene.spawnNpc(key, { x: 2857, y: 10075 });
                scene.placePlayer({ at: { x: 2857, y: 10074 } });
                const { time } = await scene.begin();
                const zeds: number[] = [];
                const { playGraphics } = guard;
                guard.playGraphics = graphics => {
                    if (typeof graphics === 'object' && graphics.id === ZEDS) zeds.push(scene.world.currentTick);
                    playGraphics.call(guard, graphics);
                };
                // Both by the world's own clock, which the observations do not count by
                const snores: number[] = [];
                const { playLocationSound } = scene.world;
                scene.world.playLocationSound = (...sound) => {
                    if (config.soundId(sound[2]) === SNORE) snores.push(scene.world.currentTick);
                    playLocationSound.call(scene.world, ...sound);
                };
                // Twig's and Berry's are for those near them alone, and from nowhere in particular
                const me = scene.world.findPlayer(scene.username)!;
                const { playSound } = me;
                me.playSound = (...sound) => {
                    if (config.soundId(sound[0]) === SNORE) snores.push(scene.world.currentTick);
                    playSound.call(me, ...sound);
                };
                const { observations } = await time.advance(60);
                // One who sleeps strikes nobody, however near
                expect(observations.filter(({ type, animation }) => type === 'npc.animation' && Number(animation) === 284)).toEqual([]);
                // Mushroom's snore is placed on his tile; those near Twig and Berry hear theirs as their own
                const heard = observations.filter(
                    ({ type, soundId }) => /^message\.PlaySound(AtPosition)?$/.test(String(type)) && Number(soundId) === SNORE,
                );
                expect(config.findNpc(guard.key).animations?.stand).toBe(stance);
                expect(heard.length).toBeGreaterThanOrEqual(atLeast);
                // Every 8 to 16 ticks; seen a tick before it is heard with Twig and Berry (OSRS 740 and 741), with Mushroom as it is heard
                expect(heard.length).toBeLessThanOrEqual(atLeast ? 8 : 0);
                expect(snores).toHaveLength(heard.length);
                expect(snores.map(tick => tick - seenBefore)).toEqual(zeds.slice(0, snores.length));
            } finally {
                await scene.destroy();
            }
        },
        120_000,
    );

    it("the storeroom's eight go their rounds as recorded, in step with one another, and nobody holds them up", async () => {
        const scene = await Scene.create({ seed: 1142, leaveOutNpcSpawns: [] });
        try {
            // On the tile where four of the rounds meet
            scene.placePlayer({ at: { x: 2859, y: 10086 } });
            const { player, time } = await scene.begin();
            const eight = ROUND_GUARDS.map(key => scene.world.npcList.find(npc => npc?.key === key)!);
            const clocks = [-1, 0, 1].filter(ahead =>
                eight.every(({ key, position: { x, y } }) => {
                    const at = onRound(key, scene.world.currentTick + ahead);
                    return at.x === x && at.y === y;
                }),
            );
            expect(clocks).toHaveLength(1);
            for (let tick = 0; tick < 50; tick++) {
                await time.advance(1);
                const at = eight.map(({ key, position: { x, y, level } }) => [key, x, y, level]);
                expect(at).toEqual(
                    eight.map(({ key }) => {
                        const { x, y } = onRound(key, scene.world.currentTick + clocks[0]);
                        return [key, x, y, 0];
                    }),
                );
            }
            // And so the client has them, a tile behind at most as it draws the step
            const drawn = (await player.look(12)).entities.filter(({ type, name }) => type === 'npc' && name === 'Guard');
            const near = eight.filter(({ position: { x, y } }) => Math.max(Math.abs(x - 2859), Math.abs(y - 10086)) <= 8);
            expect(near.length).toBeGreaterThan(2);
            for (const { position } of near) {
                expect(drawn.some(({ at }) => Math.max(Math.abs(at.x - position.x), Math.abs(at.y - position.y)) <= 1)).toBe(true);
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('Twig wakes when he is struck, as hurt as he was, and dozes off again when he is left alone', async () => {
        const scene = await Scene.create({ seed: 3773 });
        try {
            const twig = await scene.spawnNpc('rs:twig:1128', { x: 2857, y: 10075 });
            scene.placePlayer({ at: { x: 2857, y: 10073 }, skills: { hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
            const { time } = await scene.begin();
            const me = scene.world.findPlayer(scene.username)!;
            dealDamage(twig, { source: me, damage: 5 });
            await time.advance(4);
            expect([twig.key, hitpointsOf(twig)]).toEqual(['rs:twig:1126', 85]);
            // Awake he is heard as he was
            expect(npcSoundsOf(twig)).toEqual({ attack: 861, defend: 868, death: 866 });
            me.teleport(new Position(3222, 3218, 0));
            await time.advance(1);
            me.teleport(new Position(2857, 10068, 0));
            await time.advance(30);
            expect(twig.key).toBe('rs:twig:1128');
        } finally {
            await scene.destroy();
        }
    }, 120_000);
});

describe('its trolls', () => {
    const STRIKES = 284;
    const DIES = 287;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let foot: ReturnType<typeof onFoot>;
    const self = () => scene.world.findPlayer(scene.username)!;
    /** Lets time pass until a troll moves so, and gives that troll. The player eats well meanwhile. */
    const whoever = async (animation: number, atMost: number, wanted?: Npc): Promise<Npc | undefined> => {
        for (let tick = 0; tick < atMost; tick++) {
            const { observations } = await time.advance(1);
            setHitpoints(self(), 99);
            const seen = observations.find(
                ({ type, animation: moves, index }) =>
                    type === 'npc.animation' && Number(moves) === animation && (!wanted || index === wanted.worldIndex),
            );
            if (seen) {
                return scene.world.npcList[Number(seen.index)];
            }
        }
        return undefined;
    };

    const isUnder = ({ position: { x, y }, size }: Npc): boolean => {
        const me = self().position;
        return me.x >= x && me.x < x + size && me.y >= y && me.y < y + size;
    };
    /** On the ground, and in the sight, of a troll that looks a tile about its south-western one. */
    const besideOf = ({ position: { x, y, level } }: Npc): Position =>
        [
            [-1, 0],
            [0, -1],
            [-1, 1],
            [1, -1],
        ]
            .map(([dx, dy]) => new Position(x + dx, y + dy, level))
            .find(tile => isFree(self(), tile) && hasLineOfWalk(tile, new Position(x, y, level), scene.world.globalInstance))!;
    /**
     * Stands beside a troll until one of them strikes, and gives that one; goes after it when it strolls off, and out from under it. A troll two tiles
     * wide that stands over its foe takes a step a tick at random, as in Lost City, and needs two the same way: in a corner that may take a minute.
     */
    const goesUpTo = async (near: Npc, atMost: number): Promise<Npc | undefined> => {
        for (let tick = 0; tick < atMost; tick++) {
            const isAfterThem = combatStateOf(near).target === self();
            if (isUnder(near) || (!isAfterThem && !self().position.withinInteractionDistance(near.position, 1))) {
                self().teleport(besideOf(near));
            }
            const striker = await whoever(STRIKES, 1);
            if (striker) {
                return striker;
            }
        }
        return undefined;
    };
    const trollBy = (kind: RegExp, [x, y, level]: Tile): Npc =>
        scene.world.npcList.find(
            npc =>
                npc?.exists &&
                kind.test(npc.key) &&
                npc.position.level === level &&
                npc.position.withinInteractionDistance(new Position(x, y, level), 12),
        )!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1106, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2842, y: 3691 }, skills: { attack: 99, hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        foot = onFoot(scene, player, time);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each([
        ['a mountain troll', /^rs:mountain_troll/, [2836, 10086, 2]],
        ['a troll general', /^rs:troll_general/, [2831, 10088, 2]],
    ] as [string, RegExp, Tile][])(
        'fall upon whoever comes near, fight and die: %s',
        async (_troll, kind, tile) => {
            const near = trollBy(kind, tile);
            // Nobody has touched it yet
            const troll = (await goesUpTo(near, 20))!;
            expect(troll.key).toMatch(/^rs:(mountain_troll|troll_general)/);
            const { ref } = (await player.look(8)).entities.find(({ type, index }) => type === 'npc' && index === near.worldIndex)!;
            await player.click(ref, 'Attack');
            expect(await whoever(STRIKES, 40, near)).toBe(near);
            const drops = jest.spyOn(near.instance, 'spawnWorldItem');
            // The last blow, sure to land
            setHitpoints(near, 1);
            dealDamage(near, { source: self(), damage: 1 });
            expect(await whoever(DIES, 6, near)).toBe(near);
            await time.advance(8);
            const left = drops.mock.calls.map(([item]) => (typeof item === 'number' ? item : item.itemId));
            drops.mockRestore();
            expect(left).toContain(gameId('rs:bones_big'));
        },
        180_000,
    );

    it('hold nobody who walks out from among them', async () => {
        expect(await goesUpTo(trollBy(/^rs:mountain_troll/, [2836, 10086, 2]), 20)).toBeDefined();
        await walkOnFoot(player, time, { x: 2837, y: 10090 });
        await foot.use(3774, [2838, 10090], 'Leave');
        expect(foot.where()).toEqual([2840, 3690, 0]);
    }, 180_000);
});
