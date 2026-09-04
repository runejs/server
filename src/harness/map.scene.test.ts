import { type PlayerChannel, type WalkResult, type WorldMap } from './player';
import { Scene } from './scene';

/**
 * The world as the client models it: a text map read from its collision map, and walking by its own pathfinder.
 * The player starts in the Lumbridge Castle courtyard; the castle's outer wall runs a few tiles east of the start,
 * and the kitchen beyond the great hall sits behind a door.
 */
describe('the world map and walking by the client pathfinder', () => {
    const SEED = 17;
    const START = { x: 3222, y: 3218 };
    const ACROSS_COURTYARD = { x: 3218, y: 3222 };
    const INSIDE_KITCHEN = { x: 3209, y: 3214 };

    let scene: Scene;
    let player: PlayerChannel;
    let map: WorldMap;
    let centreRow: string;
    let acrossWalk: WalkResult;
    let arrivedClient: { x: number; y: number };
    let arrivedServer: { x: number; y: number; level: number };
    let kitchenWalk: WalkResult;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START });
        const begun = await scene.begin();
        player = begun.player;
        map = await player.map(10);
        centreRow = map.lines[10].slice(6);

        acrossWalk = await player.walkTo(ACROSS_COURTYARD.x, ACROSS_COURTYARD.y);
        await begun.time.advance(8);
        arrivedClient = (await player.look()).self.position;
        arrivedServer = scene.truth().player.position;

        kitchenWalk = await player.walkTo(INSIDE_KITCHEN.x, INSIDE_KITCHEN.y);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    describe('the map', () => {
        it('is centred on the player', () => {
            expect(map.self).toEqual(START);
            expect(centreRow.charAt(10)).toBe('@');
            expect(map.lines[10].trimStart().startsWith(String(START.y))).toBe(true);
        });

        it('has one row per tile of the window, north first', () => {
            expect(map.lines).toHaveLength(21);
            expect(map.lines[0].trimStart().startsWith(String(START.y + 10))).toBe(true);
        });

        it('shows a wall somewhere on the row through the player', () => {
            expect(centreRow).toMatch(/[|+#-]/);
        });

        it('finds the courtyard reachable and the kitchen not, from the courtyard', () => {
            expect(acrossWalk.targetReachable).toBe(true);
            expect(kitchenWalk.targetReachable).toBe(false);
        });
    });

    describe('walking across the courtyard', () => {
        it('sends the exact route', () => {
            expect(acrossWalk.sent).toBe(true);
            expect(acrossWalk.exact).toBe(true);
            expect(acrossWalk.destination).toEqual(ACROSS_COURTYARD);
        });

        it('arrives where the server says it arrived', () => {
            expect(arrivedClient).toEqual(ACROSS_COURTYARD);
            expect({ x: arrivedServer.x, y: arrivedServer.y }).toEqual(ACROSS_COURTYARD);
        });
    });

    describe('walking toward a tile behind a closed door', () => {
        it('does not claim the target', () => {
            expect(kitchenWalk.exact).toBe(false);
        });

        it('names a closed door the player can get to', () => {
            expect(kitchenWalk.blockedBy).not.toBeNull();
            expect(kitchenWalk.blockedBy?.name).toMatch(/door/i);
            expect(kitchenWalk.blockedBy?.ref).toMatch(/^object:/);
        });
    });
});
