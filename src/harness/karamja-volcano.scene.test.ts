import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

type Tile = [number, number];

/**
 * Karamja's volcano, on foot from the jungle by Musa Point: over its rim, down the rocks on its top into Karamja Dungeon, past
 * its skeletons to the lesser demons and the deadly red spiders, and up the rope again (Lost City 377; the line on the way
 * down on film, 18 July 2006).
 */
describe("Karamja's volcano", () => {
    const ROCKS = 492;
    const ROPE = 1764;
    const JUNGLE: Tile = [2892, 3155];
    const RIM: Tile = [2856, 3166];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): Tile => [self().position.x, self().position.y];
    const near = (key: string, tiles = 15): boolean =>
        scene.world.npcList.some(
            npc => npc?.key === key && npc.position.level === 0 && npc.position.distanceBetween(self().position) <= tiles,
        );

    /** Walks there on the client's own path, however long it takes. */
    const walk = async (to: Tile): Promise<void> => {
        await player.walkTo(...to);
        for (let tick = 0; tick < 120 && at().join() !== to.join(); tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual(to);
    };
    const click = async (id: number, option: string): Promise<void> => {
        const target = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === id);
        if (!target) {
            throw new Error(`no object ${id} in view from ${at()}`);
        }
        await clickInView(player, time, target.ref, option);
    };
    /** From a click on: the lines the client was sent and the tick of each, and the tick of the jump and where from and to. */
    const watch = async (ticks: number) => {
        const lines: [number, unknown][] = [];
        let jump: { tick: number; from: Tile; to: Tile } | undefined;
        for (let tick = 0; tick < ticks; tick++) {
            const from = at();
            const { observations } = await time.advance(1);
            lines.push(
                ...observations
                    .filter((seen: Observation) => seen.type === 'message.ReceiveChatboxMessage')
                    // The dungeon's own song, unlocked on arrival
                    .filter((seen: Observation) => !String(seen.message).startsWith('You have unlocked a new music track'))
                    .map((seen: Observation): [number, unknown] => [tick, seen.message]),
            );
            if (Math.abs(at()[1] - from[1]) > 100) {
                jump = { tick, from, to: at() };
            }
        }
        return { lines, jump };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 492, leaveOutNpcSpawns: [] });
        // Strong enough for the lesser demons, and nobody's supper on the way
        scene.placePlayer({
            at: { x: JUNGLE[0], y: JUNGLE[1] },
            skills: { defence: 99, hitpoints: 99, attack: 99, strength: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is climbed on foot, and the rocks lead straight down into the dungeon', async () => {
        await walk([2856, 3166]);
        await click(ROCKS, 'Climb-down');
        const { lines, jump } = await watch(8);
        expect(lines.map(([, line]) => line)).toEqual(['You climb down through the pot hole.']);
        expect(jump?.to).toEqual([jump!.from[0], jump!.from[1] + 6400]);
        expect(near('rs:skeleton') || near('rs:skeleton:92') || near('rs:skeleton:93')).toBe(true);
    }, 300_000);

    it('has its lesser demons and deadly red spiders within a walk, and its rope to come back to', async () => {
        const stands = (key: string): Tile => {
            const npc = scene.world.npcList.find(
                each =>
                    each?.key === key &&
                    each.position.y >= 9536 &&
                    each.position.y < 9600 &&
                    each.position.x >= 2816 &&
                    each.position.x < 2880,
            )!;
            return [npc.position.x, npc.position.y];
        };
        for (const key of ['rs:lesser_demon', 'rs:deadly_red_spider']) {
            const [x, y] = stands(key);
            await player.walkTo(x, y);
            for (let tick = 0; tick < 120 && !near(key, 3); tick++) {
                await time.advance(1);
            }
            expect([key, near(key, 3)]).toEqual([key, true]);
        }
        await walk([2857, 9570]);
    }, 300_000);

    it('lets out one who logged off below: up the rope to the rim, three ticks after the first line, and away', async () => {
        await scene.relog(time);
        await time.advance(3);
        expect(at()).toEqual([2857, 9570]);
        await click(ROPE, 'Climb');
        const { lines, jump } = await watch(12);
        expect(lines.map(([, line]) => line)).toEqual(['You climb up the hanging rope...', 'You appear on the volcano rim.']);
        expect(jump?.to).toEqual(RIM);
        expect(jump!.tick - lines[0][0]).toBe(3);
        await walk(JUNGLE);
    }, 300_000);
});
