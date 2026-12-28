import { gameId } from '@engine/config/item-keys';
import type { SkillName } from '@engine/world/actor/skills';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import { AXE_OVERLAY } from '@plugins/minigames/duel-arena/screens';
import { MAZES, type Maze, type Way, slideFrom } from '@plugins/minigames/mage-training-arena/mazes';
import { earn, keptOf, pointsOf } from '@plugins/minigames/mage-training-arena/points';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, talkThrough, talkUntil } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * The Mage Training Arena's way in and its Telekinetic Theatre: Jagex's manual, article 2334 (9 December 2006), and to the tick as in an OSRS
 * recording (1757).
 */
describe('the Mage Training Arena', () => {
    const HAT = 'rs:progress_hat';
    const STATUE = 'rs:guardian_statue';
    const OUTSIDE = { x: 3363, y: 3296 };
    const BY_PORTAL = { x: 3363, y: 3312 };
    const DOORWAY = { x: 3363, y: 3299 };
    const PORTAL = { x: 3363, y: 3315 };
    const THEATRE_PANEL = 198;
    const MAGIC_TAB = 6;
    const TELEGRAB_BUTTON = (192 << 16) | 16;
    const CAST = 723;
    const ENTERED = "You've entered the Telekinetic Theatre.";
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const at = (): [number, number, number] => {
        const { x, y, level } = q.me().position;
        return [x, y, level];
    };
    const setTo = (skill: SkillName, level: number): void => {
        const { skills } = q.me();
        skills.setExp(skill, skills.getExpForLevel(level));
        skills.setLevel(skill, level);
    };
    const lines = (seen: Observation[]): string[] =>
        seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    const maze = (): Maze => MAZES[keptOf(q.me()).lastMaze!];
    /** The statues that lie about the maze, whosever they are. */
    const statues = (): WorldItem[] => {
        const { corner, level } = maze();
        const found: WorldItem[] = [];
        for (let x = corner[0]; x < corner[0] + 12; x++) {
            for (let y = corner[1]; y < corner[1] + 12; y++) {
                const { mods } = q.me().instance.getTileModifications(new Position(x, y, level));
                found.push(...mods.worldItems.filter(item => item.itemId === gameId(STATUE)));
            }
        }
        return found;
    };
    /** Whether an item is on the ground still, in whichever copy of the world: with a private one goes all that lay in it. */
    const lies = (item: WorldItem): boolean => item.instance.getTileModifications(item.position).mods.worldItems.includes(item);
    const passes = (from: Position, to: Position): boolean => q.me().pathfinding.canMoveTo(from, to);
    const WAYS: Way[] = [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
    ];
    /** The shortest way through a maze from a tile, on the server's own map. */
    const solve = ({ goal, level }: Maze, [x, y]: [number, number]): Way[] | null => {
        const waiting: { tile: Position; ways: Way[] }[] = [{ tile: new Position(x, y, level), ways: [] }];
        const seen = new Set([waiting[0].tile.key]);
        for (let next = waiting.shift(); next; next = waiting.shift()) {
            const { tile, ways } = next;
            if (tile.x === goal[0] && tile.y === goal[1]) {
                return ways;
            }
            for (const way of WAYS) {
                const stop = slideFrom(tile, way, passes);
                if (!seen.has(stop.key)) {
                    seen.add(stop.key);
                    waiting.push({ tile: stop, ways: [...ways, way] });
                }
            }
        }
        return null;
    };
    /** Stands in the middle of the side the statue is to go to, as near to it as can be. */
    const standFor = async ([dx, dy]: Way): Promise<void> => {
        const [x, y] = maze().corner;
        const { position } = statues()[0];
        const side = (step: number, from: number, own: number): number => (step === 0 ? own : step < 0 ? from : from + 11);
        // Within their private map: any other teleport takes them out of it
        q.me().teleport(new Position(side(dx, x, position.x), side(dy, y, position.y), maze().level), true, true);
        await time.advance(3);
    };
    /** Picks Telekinetic Grab and casts it on the statue, turning and tilting the camera until the client has it. */
    const castsAtStatue = async (): Promise<void> => {
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${TELEGRAB_BUTTON}`);
        await time.advance(1);
        const statue = (await player.look(15)).groundItems.find(({ id }) => id === gameId(STATUE));
        if (!statue) {
            throw new Error(
                `The client shows no statue; the server has ${statues().map(({ position }) => position.key)}, the player at ${at()}`,
            );
        }
        await clickInView(player, time, statue.ref, 'Cast');
    };
    /** Whether the client shows the statue lying about. */
    const isSeen = async (): Promise<boolean> => (await player.look(15)).groundItems.some(({ id }) => id === gameId(STATUE));
    /** Casts at it and gives the ticks from the cast until it was gone and until it lay again, or was a guardian, all as seen, and what was said. */
    const sends = async (): Promise<{ gone: number; stands: number; said: string[] }> => {
        await castsAtStatue();
        let [cast, gone, stands] = [-1, -1, -1];
        const said: string[] = [];
        for (let tick = 0; tick < 30 && stands < 0; tick++) {
            const { observations } = await time.advance(1);
            said.push(...lines(observations));
            if (cast < 0 && observations.some(({ type, id }) => type === 'self.animation' && id === CAST)) {
                cast = tick;
            }
            const lies = await isSeen();
            if (cast >= 0 && gone < 0 && !lies) {
                gone = tick - cast;
            }
            if (gone >= 0 && (lies || said.some(line => line.startsWith('Congratulations!')))) {
                stands = tick - cast;
            }
        }
        return { gone, stands, said };
    };
    /** Solves the maze the player is in by clicks, and gives what was said. */
    const solvesMaze = async (): Promise<string[]> => {
        const { statue } = maze();
        const said: string[] = [];
        for (const way of solve(maze(), statue)!) {
            const { position: from } = statues()[0];
            const to = slideFrom(from, way, passes);
            await standFor(way);
            const { x, y } = q.me().position;
            const flies = Math.ceil((46 + 10 * Math.max(Math.abs(x - from.x), Math.abs(y - from.y))) / 30);
            const slides = Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / 2);
            const sent = await sends();
            expect([sent.gone, sent.stands]).toEqual([flies, flies + slides]);
            said.push(...sent.said);
        }
        return said;
    };
    const enters = async (): Promise<string[]> => {
        await q.goTo(BY_PORTAL);
        await q.clicks(10778, PORTAL, 'Enter');
        return q.told(8);
    };

    const overlay = async (): Promise<number> => (await player.interfaces()).interfaces.walkable ?? -1;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2334, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: OUTSIDE, skills: { magic: 32 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lets one in and out by its lit doorway, two tiles in a tick', async () => {
        await q.clicks(10721, DOORWAY, 'Enter');
        await q.until(() => at()[1] > DOORWAY.y);
        expect(at()).toEqual([3363, 3300, 0]);
        await q.clicks(10721, DOORWAY, 'Enter');
        await q.until(() => at()[1] < DOORWAY.y);
        expect(at()).toEqual([3363, 3298, 0]);
    }, 120_000);

    it('has a stair at either side of the hall, up and down', async () => {
        for (const [up, down, x, foot, top] of [
            [10775, 10776, 3357, [3360, 3306, 0], [3357, 3307, 1]],
            [10771, 10773, 3367, [3366, 3306, 0], [3369, 3307, 1]],
        ] as [number, number, number, number[], number[]][]) {
            await q.goTo({ x: foot[0], y: foot[1] });
            await q.clicks(up, { x, y: 3306 }, 'Climb-up');
            await q.until(() => at()[2] === 1);
            expect(at()).toEqual(top);
            await time.advance(2);
            await q.clicks(down, { x, y: 3306 }, 'Climb-down');
            await q.until(() => at()[2] === 0);
            expect(at()).toEqual(foot);
        }
    }, 180_000);

    it('lets nobody through a portal without a hat, which the Entrance Guardian gives', async () => {
        expect(await enters()).toEqual(['You need a Pizazz Progress Hat to enter the Telekinetic Theatre.']);
        await q.goTo({ x: 3363, y: 3304 });
        const said = await q.talksTo('rs:entrance_guardian', ["I'm new to this place. Where am I?", 'Thanks, bye!']);
        expect(said).toContain('You will need a special Pizazz Progress Hat!');
        expect(q.held(HAT)).toBe(1);
        // He has no second for one who has it
        expect(await q.talksTo('rs:entrance_guardian', ['About the progress hat...', 'Thanks, bye!'])).toContain("Yes. What's it for?");
        expect(q.held(HAT)).toBe(1);
    }, 240_000);

    it('asks for the level of the spell, too', async () => {
        expect(await enters()).toEqual(['You need a Magic level of 33 to enter the Telekinetic Theatre.']);
        expect(at()[1]).toBeLessThan(3400);
        setTo('magic', 33);
    }, 120_000);

    it('has ten mazes that can be solved, in ten moves or less', () => {
        expect(MAZES.map(each => solve(each, each.statue)?.length)).toEqual([7, 10, 8, 10, 8, 8, 7, 7, 9, 9]);
    });

    it("has the statue go as far as the walls let it, and pays for the maze's end", async () => {
        q.give({ 'rs:law_rune': 100, 'rs:air_rune': 100 });
        expect(await enters()).toContain(ENTERED);
        expect(at()).toEqual([...maze().arrive, maze().level]);
        expect(await overlay()).toBe(THEATRE_PANEL);
        const moves = solve(maze(), maze().statue)!.length;
        const before = { laws: q.held('rs:law_rune'), exp: q.me().skills.get('magic').exp };
        const said = await solvesMaze();
        expect(said).toContain('Congratulations! You have received 2 Telekinetic Pizazz Points!');
        expect(pointsOf(q.me()).telekinetic).toBe(2);
        expect(before.laws - q.held('rs:law_rune')).toBe(moves);
        expect(q.me().skills.get('magic').exp - before.exp).toBe(moves * 43);
    }, 600_000);

    it('has the guardian who was the statue bring one to another maze', async () => {
        const first = keptOf(q.me()).lastMaze;
        const stood = at();
        await clickInView(player, time, `npc:${q.near('rs:maze_guardian').worldIndex}`, 'Talk-to');
        await talkUntil(player, time, interfaces => dialogueLine(interfaces, 'Yes please!') !== undefined, [], 10);
        // Over the maze's walls, without a step
        expect(at()).toEqual(stood);
        await talkThrough(player, time, ['Yes please!'], 60);
        await time.advance(2);
        expect(keptOf(q.me()).lastMaze).not.toBe(first);
        expect(at()).toEqual([...maze().arrive, maze().level]);
        expect(statues()).toHaveLength(1);
    }, 180_000);

    it('puts the statue back by Reset, and shows the maze from above by Observe', async () => {
        const [begins] = statues();
        const way = WAYS.find(each => !slideFrom(begins.position, each, passes).equals(begins.position))!;
        await standFor(way);
        await sends();
        expect(statues()[0].position.equals(begins.position)).toBe(false);
        const option = async (name: string): Promise<void> => {
            const { ref } = (await player.look(15)).groundItems.find(({ id }) => id === gameId(STATUE))!;
            // On its way up the game holds the camera: the statue comes into the picture by itself
            const isOffered = async (): Promise<boolean> => !!(await player.menuFor(ref).catch(() => null))?.options.includes(name);
            for (let tick = 0; tick < 20 && q.me().camera.active && !(await isOffered()); tick++) {
                await time.advance(1);
            }
            await (q.me().camera.active ? player.click(ref, name) : clickInView(player, time, ref, name));
            await time.advance(2);
        };
        await option('Reset');
        expect(statues()).toHaveLength(1);
        expect(statues()[0].position.equals(begins.position)).toBe(true);
        await option('Observe');
        expect(q.me().camera.active).toBe(true);
        await option('Observe');
        expect(q.me().camera.active).toBe(false);
    }, 240_000);

    it('gives the bonus with the fifth maze in a row', async () => {
        keptOf(q.me()).mazes = 4;
        const before = { laws: q.held('rs:law_rune'), points: pointsOf(q.me()).telekinetic };
        const moves = solve(maze(), maze().statue)!.length;
        expect(await solvesMaze()).toEqual(
            expect.arrayContaining([
                'Congratulations on solving five mazes in a row, have 8 bonus points,',
                '10 law runes and extra magic XP!',
            ]),
        );
        expect(pointsOf(q.me()).telekinetic - before.points).toBe(10);
        expect(q.held('rs:law_rune') - before.laws).toBe(10 - moves);
        expect(keptOf(q.me()).mazes).toBe(0);
    }, 600_000);

    it('leaves nothing of it behind by the exit portal, nor by a teleport', async () => {
        await q.talksTo('rs:maze_guardian', ['Yes please!']);
        await time.advance(2);
        const [statue] = statues();
        const portal = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === 10782)!;
        await clickInView(player, time, portal.ref, 'Enter');
        await q.until(() => at()[1] < 3400);
        expect(at()).toEqual([3363, 3316, 0]);
        await time.advance(2);
        expect(lies(statue)).toBe(false);
        expect(await overlay()).toBe(AXE_OVERLAY);
        await enters();
        const [another] = statues();
        await q.goTo(OUTSIDE);
        expect(lies(another)).toBe(false);
        expect(await overlay()).toBe(AXE_OVERLAY);
    }, 240_000);

    it('has the hat tell its points, and lose them all as it is destroyed', async () => {
        await q.goTo(BY_PORTAL);
        earn(q.me(), 'graveyard', 3);
        await q.clicksItem(HAT, 'Talk-to');
        const said = await talkThrough(player, time);
        expect(said.replace(/\s+/g, ' ')).toContain('You have: 12 Telekinetic, 0 Alchemist, 0 Enchantment, and 3 Graveyard Pizazz Points.');
        await q.clicksItem(HAT, 'Destroy');
        await time.advance(2);
        await player.click(`widget:${(94 << 16) | 4}`);
        await time.advance(2);
        expect(q.held(HAT)).toBe(0);
        expect(pointsOf(q.me())).toEqual({ telekinetic: 0, alchemist: 0, enchantment: 0, graveyard: 0 });
    }, 120_000);
});
