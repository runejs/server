import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from './tick-driver';
import { World } from './world';

const HERE = new Position(3222, 3218, 1);
const GLOBAL = 'global';

/** Who is found about a tile: the square is as many tiles wide as it says, and on one floor. */
describe('who stands about a position', () => {
    let world: World;
    const key = (dx: number, dy: number, level = HERE.level) => ({ x: HERE.x + dx, y: HERE.y + dy, level });
    const player = (dx: number, dy: number, level?: number, instances = { own: 'their own', shared: GLOBAL }): Player => {
        const { x, y, level: floor } = key(dx, dy, level);
        const actor = {
            position: new Position(x, y, floor),
            personalInstance: { instanceId: instances.own },
            instance: { instanceId: instances.shared },
        } as unknown as Player;
        world.playerTree.push({ x, y, actor });
        return actor;
    };
    const npc = (dx: number, dy: number, level?: number, id = 1): Npc => {
        const { x, y, level: floor } = key(dx, dy, level);
        const actor = { id, position: new Position(x, y, floor), instanceId: GLOBAL, visibleTo: () => true } as unknown as Npc;
        world.npcTree.push({ x, y, actor });
        return actor;
    };
    /** Puts one on every tile from so many west and south to so many east and north, and says how far the found ones reach each way. */
    const reach = (stand: (dx: number, dy: number) => unknown, find: () => { position: Position }[]): number[] => {
        for (let dx = -20; dx <= 20; dx++) {
            for (let dy = -20; dy <= 20; dy++) {
                stand(dx, dy);
            }
        }
        const found = find().map(({ position }) => [position.x - HERE.x, position.y - HERE.y]);
        const [xs, ys] = [found.map(([x]) => x), found.map(([, y]) => y)];
        const edges = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        expect(found).toHaveLength((edges[1] - edges[0] + 1) * (edges[3] - edges[2] + 1));
        return edges;
    };

    beforeEach(() => {
        world = new World(new ManualTickDriver());
    });

    it.each([
        // An odd side: as far each way
        [1, [0, 0, 0, 0]],
        [3, [-1, 1, -1, 1]],
        [21, [-10, 10, -10, 10]],
        [31, [-15, 15, -15, 15]],
        // An even one: as wide as it says, the odd tile to the west and south
        [4, [-2, 1, -2, 1]],
        [32, [-16, 15, -16, 15]],
    ])('fills a square of %i tiles a side, to its last tile and no further', (side, edges) => {
        expect(reach(player, () => world.findNearbyPlayers(HERE, side, GLOBAL))).toEqual(edges);
        expect(reach(npc, () => world.findNearbyNpcs(HERE, side, GLOBAL))).toEqual(edges);
        expect(world.findNearbyNpcsById(HERE, 1, side, GLOBAL)).toHaveLength(side ** 2);
        expect(world.findNpcsVisibleTo({ position: HERE } as Player, side)).toHaveLength(side ** 2);
    });

    it('is on the floor of the position, and on no other', () => {
        const [below, here, above] = [0, 1, 2].map(level => player(1, 0, level));
        const [cellarRat, rat, atticRat] = [0, 1, 2].map(level => npc(1, 0, level));
        expect(world.findNearbyPlayers(HERE, 5, GLOBAL)).toEqual([here]);
        expect(world.findNearbyPlayers(new Position(HERE.x, HERE.y, 0), 5, GLOBAL)).toEqual([below]);
        expect(world.findNearbyPlayers(new Position(HERE.x, HERE.y, 2), 5, GLOBAL)).toEqual([above]);
        expect(world.findNearbyNpcs(HERE, 5, GLOBAL)).toEqual([rat]);
        expect(world.findNearbyNpcsById(new Position(HERE.x, HERE.y, 0), 1, 5, GLOBAL)).toEqual([cellarRat]);
        expect(world.findNpcsVisibleTo({ position: new Position(HERE.x, HERE.y, 2) } as Player, 5)).toEqual([atticRat]);
    });

    it('is of the instance asked for, shared or their own', () => {
        const here = player(1, 0);
        const elsewhere = player(1, 0, undefined, { own: 'another', shared: 'a copy' });
        expect(world.findNearbyPlayers(HERE, 5, GLOBAL)).toEqual([here]);
        expect(world.findNearbyPlayers(HERE, 5, 'a copy')).toEqual([elsewhere]);
        expect(world.findNearbyPlayers(HERE, 5, 'another')).toEqual([elsewhere]);
        expect(world.findNearbyNpcsById(HERE, 2, 5, GLOBAL)).toEqual([]);
    });
});
