import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The server plans a route the length the client plans it, as rsmod's breadth-first search does both (a diagonal
 * one step, the same order of steps): from beside Lumbridge Castle's walls, to a tile five east and three north that
 * the way round reaches, the client walks a route of its own, and the server's route to talk to Hans standing there
 * is one step shorter (it stops beside him). The server used to search with diagonals costing double, and its route
 * here was a step longer.
 */
describe('a route the server plans', () => {
    const START = { x: 3222, y: 3230 };
    const TARGET = { x: 3227, y: 3233 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let clientSteps = -1;
    let serverSteps = -1;

    const self = () => scene.world.findPlayer(scene.username)!;

    /** Ticks the player takes a step on, a step a tick, until `done` or a still tick after setting off. */
    const countSteps = async (done: () => boolean): Promise<number> => {
        let steps = 0;
        let last = self().position.copy();
        for (let tick = 0; tick < 60; tick++) {
            await time.advance(1);
            const now = self().position;
            if (!now.equals(last)) {
                steps++;
                last = now.copy();
            } else if (steps > 0) {
                break;
            }
            if (done()) {
                break;
            }
        }
        return steps;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 56 });
        scene.placePlayer({ at: { ...START, level: 0 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);

        // The client's route
        await player.walkTo(TARGET.x, TARGET.y);
        clientSteps = await countSteps(() => self().position.x === TARGET.x && self().position.y === TARGET.y);

        // The server's, to Hans standing on the same tile
        await scene.world.spawnNpc('rs:hans', new Position(TARGET.x, TARGET.y, 0), 'SOUTH', 0);
        self().teleport(new Position(START.x, START.y, 0));
        await time.advance(3);
        const hans = (await player.look(12)).entities.find(e => e.type === 'npc' && e.at.x === TARGET.x && e.at.y === TARGET.y);
        await player.click(hans!.ref, 'Talk-to');
        serverSteps = await countSteps(() => false);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("walks the client's route to the tile", () => {
        expect(clientSteps).toBeGreaterThan(8);
    });

    it("plans the server's route the client's length, a step short of the tile", () => {
        expect(serverSteps).toBe(clientSteps - 1);
    });
});
