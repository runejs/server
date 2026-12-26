import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { curePoison } from '@plugins/combat/core/poison';
import { isFree } from '@plugins/combat/core/squares';
import { setMode } from '@plugins/skills/construction/dungeon';
import { homeOf } from '@plugins/skills/construction/home';
import { visit } from '@plugins/skills/construction/visits';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';
import { clickInView } from './util/click-in-view';
import { type Line, countedFromFirst, writesDown } from './util/listen';
import { oneByOne } from './util/one-by-one';

/**
 * The rest of a house as its owner's client hears it, beside OSRS's recordings (plans/server/review/house-sounds.md, "Right, by recording"; the lists are the
 * recordings' own, by wt/music-tools/house/rows.py): house-heard has the twenty that were wrong. A sound placed on a tile has an @, a delay stands after a colon.
 */
describe('a house, heard throughout', () => {
    const SECOND = 'harness2';
    const FRONT = { x: 2953, y: 3224 };
    const ROOM = { x: 0, y: 1 };
    const BELOW = { ...ROOM, level: -1 };
    const CORRIDOR = { x: 0, y: 2, level: -1 };
    const TREASURE = { x: 0, y: 3, level: -1 };
    const Id = {
        portal: 15478,
        exit: 13405,
        lever: 13674,
        trapdoor: { shut: 13675, open: 13678 },
        ladder: 13328,
        door: { shut: 13344, open: 13350 },
        crate: 13283,
        prizeChest: 13385,
        ropes: 13129,
    };
    const Moves = { pulls: 'moves 3611', aside: 'moves 3627', builds: 'moves 3676', buildsFloor: 'moves 3683', reaches: 'moves 828' };
    const Tab = { INVENTORY: 3 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;
    let other: AtHome;
    let friend: PlayerChannel;

    type Rooms = Parameters<AtHome['settle']>[0];
    /** All the client is told while this lasts, and in the tick after it. */
    const hears = (during: () => Promise<unknown>): Promise<Line[]> => writesDown(time, () => during().then(() => time.advance(1)));
    const whats = (lines: Line[]): string[] => lines.map(([, what]) => what);
    const sounds = (lines: Line[]): string[] => whats(lines).filter(what => !what.startsWith('moves'));
    /** What was heard, and of the movements these, counted from the first of them all; `within` that many ticks. */
    const counted = (lines: Line[], movements: string[] = [], within = 99): Line[] =>
        countedFromFirst(lines, [...new Set([...sounds(lines), ...movements])]).filter(([tick]) => tick <= within);
    /** In one line, so that a part among many says what was heard. */
    const same = (got: unknown, wanted: unknown): void => expect(JSON.stringify(got)).toBe(JSON.stringify(wanted));
    const settle = async (rooms: Rooms, building = false): Promise<void> => {
        home.self.inventory.clear();
        home.self.equipment.clear();
        home.self.equipmentChanged();
        await home.settle(rooms, building);
        // The kalphite's, from the part before
        curePoison(home.self);
        setHitpoints(home.self, maxHitpointsOf(home.self));
        await player.openTab(Tab.INVENTORY);
        await time.advance(1);
    };
    const give = async (...items: (string | { key: string; amount: number })[]): Promise<void> => {
        items.forEach(item => home.self.giveItem(typeof item === 'string' ? item : { itemId: gameId(item.key), amount: item.amount }));
        await time.advance(1);
    };
    const wield = (key: string): void => {
        home.self.equipment.set(3, { itemId: gameId(key), amount: 1 });
        home.self.equipmentChanged();
    };
    const npc = async (name: string): Promise<EntityView | undefined> =>
        (await player.look(15)).entities.find(({ type, name: called }) => type === 'npc' && called === name);
    const throne = (floor?: string): Rooms[number] => ({
        kind: 'throne_room',
        ...ROOM,
        turn: 0,
        pieces: { lever: 'oak_lever', trapdoor: 'oak_trapdoor', ...(floor ? { floor } : {}) },
    });
    const oubliette = (pieces: Record<string, string> = {}): Rooms[number] => ({
        kind: 'oubliette',
        ...BELOW,
        turn: 0,
        pieces: { prison: 'oak_cage', ladder: 'oak_ladder', ...pieces },
    });
    const games = (pieces: Record<string, string>): Rooms => [{ kind: 'games_room', ...ROOM, turn: 0, pieces }];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 9301 });
        const skills = {
            attack: 99,
            strength: 99,
            defence: 99,
            hitpoints: 99,
            ranged: 99,
            magic: 99,
            agility: 99,
            construction: 99,
        };
        scene.placePlayer({ at: FRONT, skills, settings: { autoRetaliateEnabled: false } });
        scene.placeSecondPlayer({ at: { x: FRONT.x + 1, y: FRONT.y }, skills, settings: { autoRetaliateEnabled: false } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        friend = begun.second!;
        home = new AtHome(scene, player, time);
        other = new AtHome(scene, friend, time, SECOND);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('goes in by the portal, out by the other, and home by a tablet', async () => {
        await settle([]);
        const out = await hears(async () => {
            await home.use(Id.exit, 'Enter');
            await home.until(() => homeOf(home.self) === undefined);
        });
        same(counted(out), [[0, '984']]);
        home.self.teleport(new Position(FRONT.x, FRONT.y, 0));
        await time.advance(3);
        await home.use(Id.portal, 'Enter');
        const into = await hears(async () => {
            await home.choose('Go to your house');
            await home.until(() => homeOf(home.self) !== undefined);
            await time.advance(3);
        });
        // The jingle of a house of this style
        same(counted(into), [
            [0, '984'],
            [0, 'jingle 20'],
        ]);
        await give('rs:teleport_to_house');
        const smashed = await hears(async () => {
            await player.click(`item:${home.self.inventory.findIndex('rs:teleport_to_house')}`, 'Break');
            await time.advance(6);
        });
        same(counted(smashed, ['moves 4069', 'moves 4071']), [
            [0, '965:15'],
            [0, 'moves 4069'],
            [2, 'moves 4071'],
        ]);
    }, 300_000);

    it('builds a chair and a floor, and takes the chair out without a sound', async () => {
        await settle(
            [
                { kind: 'parlour', ...ROOM, turn: 0, pieces: {} },
                { ...throne(), ...{ x: 0, y: 2 }, pieces: {} },
            ],
            true,
        );
        await give('rs:hammer', 'rs:saw', 'rs:oak_plank', 'rs:oak_plank', ...Array.from({ length: 5 }, () => 'rs:mahogany_plank'));
        await home.standIn(ROOM, { x: 3, y: 4 });
        await home.use(15411, 'Build');
        const chair = await hears(async () => {
            // The oak chair, in the fourth row of two
            await home.pick(396, 6);
            await time.advance(5);
        });
        same(counted(chair, [Moves.builds]), [
            [0, '938'],
            [0, Moves.builds],
        ]);
        await home.use(13584, 'Remove');
        const gone = await hears(async () => {
            await home.choose('Yes');
            await time.advance(4);
        });
        expect(sounds(gone)).toEqual([]);
        await home.standIn({ x: 0, y: 2 }, { x: 3, y: 2 });
        await home.use(15427, 'Build');
        const floor = await hears(async () => {
            await home.pick(396, 0);
            await time.advance(5);
        });
        same(counted(floor, [Moves.buildsFloor]), [
            [0, '938'],
            [0, Moves.buildsFloor],
        ]);
    }, 300_000);

    it('opens and shuts a door of the dungeon and the trapdoor, goes down it, and up without a sound', async () => {
        await settle([throne(), oubliette(), { kind: 'corridor', ...CORRIDOR, turn: 0, pieces: { door_1: 'oak_door' } }]);
        await home.standIn(CORRIDOR, { x: 3, y: 6 });
        for (const [door, option] of [
            [Id.door.shut, 'Open'],
            [Id.door.open, 'Close'],
        ] as const) {
            const swung = await hears(() => home.use(door, option).then(() => time.advance(4)));
            same([option, counted(swung)], [option, [[0, '81']]]);
        }
        await home.standIn(ROOM, { x: 1, y: 4 });
        for (const [trapdoor, option] of [
            [Id.trapdoor.shut, 'Open'],
            [Id.trapdoor.open, 'Close'],
            [Id.trapdoor.shut, 'Open'],
        ] as const) {
            const swung = await hears(() => home.use(trapdoor, option).then(() => time.advance(4)));
            same([option, counted(swung)], [option, [[0, '91']]]);
        }
        const down = await hears(() => home.use(Id.trapdoor.open, 'Go-down').then(() => time.advance(5)));
        same(counted(down, [Moves.reaches]), [
            [0, '91'],
            [0, Moves.reaches],
        ]);
        const up = await hears(() => home.use(Id.ladder, 'Climb').then(() => time.advance(5)));
        expect(sounds(up)).toEqual([]);
        expect(home.self.position.level).toBe(1);
    }, 300_000);

    it('works its lever: three cages, the floor, who is expelled, and challenge mode', async () => {
        const { tries, judged } = oneByOne();
        for (const [floor, sound] of [
            ['steel_cage', '@945'],
            ['lesser_magic_cage', '@972'],
            ['greater_magic_cage', '@934'],
        ]) {
            await tries(floor, async () => {
                await settle([throne(floor), oubliette()]);
                void visit(other.self, homeOf(home.self)!, () => true);
                await time.advance(4);
                await home.standIn(ROOM, { x: 5, y: 6 });
                await other.standIn(ROOM, { x: 3, y: 3 });
                const shuts = await hears(() => home.use(Id.lever, 'Pull').then(() => time.advance(3)));
                same(counted(shuts, [Moves.pulls]), [
                    [0, sound],
                    [0, Moves.pulls],
                ]);
                const expels = floor === 'greater_magic_cage';
                const opens = await hears(async () => {
                    await home.choose(expels ? 'Expel from house' : 'Release');
                    await time.advance(3);
                });
                same(counted(opens, [Moves.pulls]), [...(expels ? [[0, '@984'] as Line] : []), [0, Moves.pulls]]);
            });
        }
        await tries('trapdoor', async () => {
            await settle([throne('trapdoor'), oubliette()]);
            await home.standIn(ROOM, { x: 5, y: 6 });
            const falls = await hears(() => home.use(Id.lever, 'Pull').then(() => time.advance(4)));
            // Four holes; five to eight at once are recorded
            same(counted(falls, [Moves.pulls]), [[0, '@91'], ...Array.from({ length: 4 }, (): Line => [0, '2475:8']), [0, Moves.pulls]]);
        });
        await tries('challenge mode', async () => {
            await home.use(Id.lever, 'Challenge-mode');
            const on = await hears(async () => {
                await home.choose('Challenge mode');
                await time.advance(3);
            });
            const off = await hears(() => home.use(Id.lever, 'Challenge-mode').then(() => time.advance(3)));
            for (const thrown of [on, off]) {
                same(counted(thrown, [Moves.pulls]), [
                    [0, '@2400'],
                    [0, Moves.pulls],
                ]);
            }
        });
        judged();
    }, 600_000);

    it('has five traps, each heard as it is leapt aside from and as it springs', async () => {
        const { tries, judged } = oneByOne();
        for (const [trap, avoided, sprung] of [
            [
                'spike_trap',
                '@1381',
                [
                    [0, '@1383'],
                    [0, 'moves 3626'],
                ],
            ],
            [
                'man_trap',
                '@954',
                [
                    [0, '@931'],
                    [0, 'moves 3630'],
                ],
            ],
            [
                'tangle_vine',
                '@980',
                [[0, '@981'], [0, 'moves 3634'], ...[1, 2, 3, 4].map((tick): Line => [tick, 'moves 3636']), [5, '@980'], [5, 'moves 3635']],
            ],
            [
                'marble_trap',
                '@957',
                [
                    [0, '@956'],
                    [0, 'moves 3639'],
                ],
            ],
            ['teleport_trap', '@2469', undefined],
        ] as [string, string, Line[] | undefined][]) {
            await settle([throne(), oubliette(), { kind: 'corridor', ...CORRIDOR, turn: 0, pieces: { trap_1: trap } }]);
            // By hand: the lever is heard above
            setMode(homeOf(home.self)!, 'challenge');
            for (const [agility, wanted, pattern] of [
                [
                    99,
                    avoided,
                    [
                        [0, avoided],
                        [0, Moves.aside],
                    ] as Line[],
                ],
                [1, sprung?.[0][1], sprung],
            ] as const) {
                if (!pattern) {
                    continue;
                }
                await tries(`${trap}, agility ${agility}`, async () => {
                    for (let more = 0; more < 40; more++) {
                        await home.standIn(CORRIDOR, { x: 3, y: 4 });
                        await time.advance(6);
                        home.self.skills.setLevel('agility', agility);
                        setHitpoints(home.self, maxHitpointsOf(home.self));
                        const heard = await hears(async () => {
                            await home.standIn(CORRIDOR, { x: 3, y: 5 });
                            await time.advance(5);
                        });
                        if (sounds(heard)[0] === wanted) {
                            // Its own cry, where it hurts, is the fight's
                            const mine = heard.filter(([, what]) => what.startsWith('@') || what.startsWith('moves'));
                            same(counted(mine, whats(pattern as Line[]), 5), pattern);
                            return;
                        }
                    }
                    throw new Error('It never came to that');
                });
            }
        }
        home.self.skills.setLevel('agility', 99);
        judged();
    }, 900_000);

    it('has one come down on each floor of the oubliette', async () => {
        const { tries, judged } = oneByOne();
        for (const [floor, lands] of [
            [undefined, ['@963', '@964']],
            ['spikes', ['@959', '@964']],
            ['flame_pit', ['@962', '@964']],
            ['tentacle_pool', ['@966']],
        ] as const) {
            await tries(floor ?? 'bare', async () => {
                await settle([
                    throne(),
                    oubliette(floor ? { floor } : {}),
                    { kind: 'corridor', ...CORRIDOR, turn: 0, pieces: { trap_1: 'teleport_trap' } },
                ]);
                setMode(homeOf(home.self)!, 'challenge');
                home.self.skills.setLevel('agility', 1);
                let heard: Line[] = [];
                let isDown = false;
                for (let more = 0; more < 20 && !isDown; more++) {
                    setHitpoints(home.self, maxHitpointsOf(home.self));
                    await home.standIn(CORRIDOR, { x: 3, y: 4 });
                    heard = await hears(async () => {
                        await home.standIn(CORRIDOR, { x: 3, y: 5 });
                        await time.advance(7);
                    });
                    isDown = home.self.position.y < GARDEN.y + CORRIDOR.y * 8;
                }
                expect(isDown).toBe(true);
                const landing = counted(heard.filter(([, what]) => /^@9[56]/.test(what)));
                same(
                    landing,
                    lands.map((sound): Line => [0, sound]),
                );
                if (floor === 'tentacle_pool') {
                    const pool = await hears(async () => {
                        for (let tick = 0; tick < 60; tick++) {
                            await time.advance(1);
                            setHitpoints(home.self, maxHitpointsOf(home.self));
                        }
                    });
                    // One comes and one goes; what they strike with is not heard
                    expect([...new Set(whats(pool).filter(what => what.startsWith('@')))].sort()).toEqual(['@982', '@986']);
                }
            });
        }
        home.self.skills.setLevel('agility', 99);
        judged();
    }, 900_000);

    it("hears the dungeon's other monsters strike, and die", async () => {
        const { tries, judged } = oneByOne();
        for (const [name, rooms, attack, dies] of [
            ['Rocnar', [throne(), oubliette({ floor: 'rocnar' })], '936', '960'],
            ['Troll', [throne(), oubliette({ guard: 'troll_guard' })], '861', '866'],
            ['Baby red dragon', [throne(), oubliette({ guard: 'baby_red_dragon' })], '405', '406'],
            [
                'Kalphite Soldier',
                [throne(), { kind: 'treasure_room', ...BELOW, turn: 0, pieces: { monster: 'kalphite_soldier', treasure: 'wooden_crate' } }],
                '567',
                '568',
            ],
        ] as [string, Rooms, string, string][]) {
            await tries(name, async () => {
                await settle(rooms);
                setMode(homeOf(home.self)!, 'challenge');
                await home.standIn(BELOW, { x: 1, y: 1 });
                const { index, at, ref } = (await npc(name))!;
                const beside = [
                    [1, 0],
                    [-1, 0],
                    [0, 1],
                    [0, -1],
                ].map(([dx, dy]) => new Position(at.x + dx, at.y + dy, home.self.position.level));
                home.self.teleport(beside.find(tile => isFree(home.self, tile))!, true, true);
                const moved: number[] = [];
                const watch = async (ticks: number, done = (): boolean => false): Promise<void> => {
                    for (let tick = 0; tick < ticks && !done(); tick++) {
                        const { observations } = await time.advance(1);
                        moved.push(...observations.filter(o => o.type === 'npc.animation' && o.index === index).map(o => Number(o.tick)));
                        setHitpoints(home.self, maxHitpointsOf(home.self));
                    }
                };
                const fought = await writesDown(time, () => watch(30));
                const strikes = fought.filter(([, what]) => what === attack).map(([tick]) => tick);
                expect(strikes.length).toBeGreaterThan(2);
                expect(strikes.filter(tick => !moved.includes(tick))).toEqual([]);
                const one = scene.world.npcList.find(each => each?.worldIndex === index)!;
                setHitpoints(one, 1);
                moved.length = 0;
                const ends = await writesDown(time, async () => {
                    await player.click(ref, 'Attack');
                    await watch(60, () => !one.exists);
                });
                const told = JSON.stringify(ends.slice(-12));
                // To the fighter alone in the recordings, to everybody near in ours, as Lost City 377 has it (MT-69)
                const deaths = ends.filter(([, what]) => what.replace('@', '') === dies).map(([tick]) => tick);
                same([deaths.length, isDying(one) || !one.exists, told], [1, true, told]);
                expect(moved).toContain(deaths[0]);
            });
        }
        judged();
    }, 900_000);

    it('puts coins in both chests, and takes them out', async () => {
        await settle([
            throne(),
            { kind: 'corridor', ...BELOW, turn: 0, pieces: {} },
            { kind: 'treasure_room', ...CORRIDOR, turn: 0, pieces: { monster: 'demon', treasure: 'wooden_crate' } },
        ]);
        await give({ key: 'rs:coins', amount: 1000 });
        await home.standIn(CORRIDOR, { x: 2, y: 5 });
        const asks = async (id: number, option: string, line: string): Promise<void> => {
            await home.use(id, option);
            await home.choose('Click here to continue');
            await home.choose(line);
        };
        await asks(Id.crate, 'Open', 'Add coins');
        await time.advance(1);
        const added = await hears(async () => {
            await player.say('500');
            await time.advance(3);
        });
        same(counted(added), [[0, '2114']]);
        await home.choose('Click here to continue');
        await home.until(async () => (await home.see(Id.crate)).length === 1);
        const taken = await hears(async () => {
            await asks(Id.crate, 'Open', 'Take coins');
            await time.advance(3);
        });
        same(counted(taken, ['moves 537']), [
            [0, '2419'],
            [0, 'moves 537'],
        ]);

        await settle(games({ stone: 'clay_attack_stone', storage: 'oak_prize_chest' }));
        await give({ key: 'rs:coins', amount: 1000 });
        wield('rs:rune_scimitar');
        await home.standIn(ROOM, { x: 4, y: 4 });
        await asks(Id.prizeChest, 'Open', 'Yes');
        const prize = await hears(async () => {
            await player.say('100');
            await time.advance(3);
        });
        same(counted(prize, ['moves 536']), [
            [0, '@2114'],
            [0, '@52'],
            [0, 'moves 536'],
        ]);
    }, 400_000);

    it('has three stones to strike, each with a sound of its own, and a key for who shatters one', async () => {
        const { tries, judged } = oneByOne();
        for (const [stone, id, blow] of [
            ['clay_attack_stone', 13393, '@940'],
            ['attack_stone', 13392, '@953'],
            ['marble_attack_stone', 13394, '@955'],
        ] as const) {
            await tries(stone, async () => {
                await settle(games({ stone, storage: 'oak_prize_chest' }));
                homeOf(home.self)!.house.prize = 100;
                wield('rs:rune_scimitar');
                await home.standIn(ROOM, { x: 4, y: 4 });
                await home.use(id, 'Set-up');
                const up = await hears(async () => {
                    await home.choose('Yes');
                    await home.until(async () => (await npc('Combat stone')) !== undefined);
                    await time.advance(2);
                });
                same(counted(up), [[0, '@971']]);
                const shattered = async (): Promise<number> => (await home.chat()).filter(line => line === 'You shatter the stone!').length;
                const before = await shattered();
                let last: Line[] = [];
                for (let blows = 0; blows < 200 && (await shattered()) === before; blows++) {
                    last = await hears(async () => {
                        await clickInView(player, time, (await npc('Combat stone'))!.ref, 'Hit');
                        await time.advance(5);
                    });
                    setHitpoints(home.self, maxHitpointsOf(home.self));
                }
                // The weapon a tick before
                same(
                    counted(last.filter(([, what]) => [blow, '@977', '933'].includes(what))),
                    (
                        [
                            [0, '933'],
                            [0, '@977'],
                            [0, blow],
                        ] as Line[]
                    ).sort(([, a], [, b]) => a.localeCompare(b)),
                );
            });
        }
        judged();
    }, 900_000);

    it('summons the jester and the fairy, throws a hoop, and has a sphere up and brought to rest', async () => {
        const { tries, judged } = oneByOne();
        await tries('jester', async () => {
            await settle(games({ game: 'jester' }));
            await home.standIn(ROOM, { x: 4, y: 4 });
            const comes = await hears(() => home.use(13390, 'Activate').then(() => time.advance(6)));
            same(counted(comes), [[0, '@952']]);
        });
        await tries('fairy', async () => {
            await settle(games({ game: 'treasure_hunt' }));
            await home.standIn(ROOM, { x: 4, y: 4 });
            const comes = await hears(() => home.use(13379, 'Activate').then(() => time.advance(20)));
            same(counted(comes), [[0, '@946']]);
        });
        await tries('hoop', async () => {
            await settle(games({ ranging_game: 'hoop_and_stick' }));
            await home.standIn(ROOM, { x: 3, y: 4 });
            const heard: Record<string, number> = {};
            for (let throws = 0; throws < 10; throws++) {
                // Not while the last one is still round it
                await home.until(async () => (await home.see(13398)).length === 1);
                const [stick] = await home.see(13398);
                const thrown = counted(await hears(() => clickInView(player, time, stick.ref, 'Hoop').then(() => time.advance(4))));
                expect(thrown).toHaveLength(2);
                expect([thrown[0], thrown[1][0]]).toEqual([[0, '@2708'], 2]);
                heard[thrown[1][1]] = (heard[thrown[1][1]] ?? 0) + 1;
            }
            expect(Object.keys(heard).filter(what => !['@976', '@951'].includes(what))).toEqual([]);
            expect(heard['@976']).toBeGreaterThan(0);
        });
        await tries('sphere', async () => {
            await settle(games({ balance: 'magical_balance_1' }));
            await give(...['air', 'water', 'earth', 'fire', 'mind'].map(rune => ({ key: `rs:${rune}_rune`, amount: 1000 })));
            await home.standIn(ROOM, { x: 4, y: 4 });
            const up = await hears(async () => {
                await home.use(13395, 'Activate');
                await home.until(async () => (await npc('Elemental balance')) !== undefined);
                await time.advance(2);
            });
            same(counted(up), [[0, '@975']]);
            // Red, blue, green and cyan, six of each after the white one, and the strike against each
            const AGAINST = [2, 6, 0, 4];
            let last: Line[] = [];
            for (let casts = 0; casts < 60 && !(await home.chat()).includes('You have put the sphere in perfect balance!'); casts++) {
                const sphere = (await npc('Elemental balance'))!;
                await player.openTab(6);
                await time.advance(1);
                await player.click(`widget:${(192 << 16) | AGAINST[Math.floor((sphere.id! - 4022) / 6)]}`);
                last = await hears(() => player.click(sphere.ref, 'Cast').then(() => time.advance(5)));
            }
            same(counted(last.filter(([, what]) => /^@97/.test(what))), [
                [0, '@973'],
                [0, '@974'],
            ]);
        });
        judged();
    }, 900_000);

    it('boxes', async () => {
        await settle([{ kind: 'combat_room', ...ROOM, turn: 0, pieces: { ring: 'boxing_ring', storage: 'extra_weapons_rack' } }]);
        void visit(other.self, homeOf(home.self)!, () => true);
        await time.advance(4);
        for (const [who, x] of [
            [home, 2],
            [other, 4],
        ] as const) {
            who.self.equipment.clear();
            who.self.equipment.set(3, { itemId: gameId('rs:boxing_gloves'), amount: 1 });
            who.self.equipmentChanged();
            await who.standIn(ROOM, { x, y: 1 });
            await who.use(Id.ropes, 'Climb-over');
            await time.advance(6);
        }
        const { entities } = await player.look(15);
        const foe = entities.find(({ type, name }) => type === 'player' && name?.toLowerCase().includes(SECOND))!;
        const jabs = await writesDown(time, async () => {
            await player.click(foe.ref, 'Attack');
            for (let tick = 0; tick < 30; tick++) {
                await time.advance(1);
                [home, other].forEach(({ self }) => setHitpoints(self, maxHitpointsOf(self)));
            }
        });
        const at = (one: string): number[] => jabs.filter(([, what]) => what === one).map(([tick]) => tick);
        expect(at('moves 3678').length).toBeGreaterThan(3);
        // The recordings have it placed on who strikes, as OSRS has every blow between players; ours is the fight's own
        expect(at('2513')).toEqual(at('moves 3678'));
    }, 400_000);
});
