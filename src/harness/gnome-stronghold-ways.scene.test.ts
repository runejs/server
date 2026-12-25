import { Position } from '@engine/world/position';
import { ESSENCE_MINE_EXITS } from '@plugins/skills/runecrafting/essence-mine.plugin';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { leadsTo } from './util/leads-to';

/**
 * The Tree Gnome Stronghold's ways, each clicked in the client: the Grand Tree's doors by the tick as OSRS records them, and
 * Brimstail's cave, in and out again.
 */
type Tile = [x: number, y: number];

describe("the Tree Gnome Stronghold's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = (): Tile => [self().position.x, self().position.y];
    const put = async (to: Tile) => {
        self().teleport(new Position(to[0], to[1], 0));
        await time.advance(4);
    };
    /** Clicks it, and gives the moves and sounds by the tick, counted from the last tick they stood on `near`. */
    const click = async (id: number, option: string, near?: Tile) => {
        const way = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id);
        expect([id, !!way]).toEqual([id, true]);
        await clickInView(player, time, way!.ref, option);
        const seen: Observation[][] = [];
        for (let i = 0; i < 14; i++) {
            seen.push((await time.advance(1)).observations);
        }
        const all = <T>(type: string, value: (o: Observation) => T) =>
            seen.flatMap((observations, i) => observations.filter(o => o.type === type).map(o => [i, value(o)] as [number, T]));
        const moves = all('self.moved', o => [(o.to as { x: number }).x, (o.to as { y: number }).y] as Tile);
        const arrived = near ? moves.find(([, to]) => to[0] === near[0] && to[1] === near[1])![0] : 0;
        const since = <T>(events: [number, T][]) => events.filter(([i]) => i > arrived).map(([i, what]) => [i - arrived, what]);
        return { moves: since(moves), sounds: since(all('message.PlaySound', o => o.soundId)) };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 97 });
        scene.placePlayer({ at: { x: 2465, y: 3488 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        [1967, 2465],
        [1968, 2466],
    ])("goes through the Grand Tree's door %i as recorded, in and out", async (door, x) => {
        await put([x, 3488]);
        const entering = await click(door, 'Open', [x, 3491]);
        expect(entering.moves).toEqual([
            [2, [x, 3492]],
            [3, [x, 3493]],
        ]);
        expect(entering.sounds).toEqual([[1, 62]]);
        await put([x, 3496]);
        const leaving = await click(door, 'Open', [x, 3493]);
        expect(leaving.moves).toEqual([
            [2, [x, 3492]],
            [3, [x, 3491]],
        ]);
        expect(leaving.sounds).toEqual([[1, 62]]);
        expect(scene.world.findObjectAtLocation(self(), door, new Position(door === 1967 ? 2464 : 2466, 3492, 0)).cacheOriginal).toBe(true);
    });

    it("goes into Brimstail's cave, and out by either side of its tunnel", async () => {
        for (const tunnel of [17222, 17223]) {
            await put([2401, 3421]);
            await click(17209, 'Enter');
            expect(where()).toEqual([2409, 9812]);
            await click(tunnel, 'Exit');
            expect(where()).toEqual([2402, 3419]);
        }
        expect(leadsTo(self().instance, [2402, 3419], [2465, 3491])).toBe(true);
    });

    it('lets out a player whom Brimstail brings back from the essence mine', async () => {
        await put([ESSENCE_MINE_EXITS.brimstail.x, ESSENCE_MINE_EXITS.brimstail.y]);
        expect(leadsTo(self().instance, where(), [2409, 9812])).toBe(true);
        await put([2407, 9813]);
        await click(17222, 'Exit');
        expect(where()).toEqual([2402, 3419]);
    });

    it.each([
        ['here', 1293, [2461, 3442]],
        ['in the Tree Gnome Village', 1294, [2543, 3166]],
        ['north of Varrock', 1317, [3178, 3504]],
        ['by the Battlefield of Khazard', 1317, [2554, 3258]],
    ] as [string, number, Tile][])('has the spirit tree %s turn away whoever has done nothing for the gnomes', async (_, tree, near) => {
        await put(near);
        const { ref } = (await player.look(10)).entities.find(e => e.type === 'object' && e.id === tree)!;
        await clickInView(player, time, ref, 'Talk-to');
        expect(await new Conversation(player, time).through([])).toContain("The tree doesn't feel like talking.");
    });
});
