import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A single door turns the same way whatever door it is: 2004Scape's door scripts open every one a quarter turn
 * clockwise onto the tile beyond its edge, and close it back a quarter turn the other way. Lumbridge castle's
 * doors (1536, opening as 1537) are watched through the client, which is told the turned door's orientation.
 */
describe('a single door in Lumbridge castle', () => {
    // Closing the north edge of its tile (orientation 1); the castle's south wing is to the south
    const DOOR = { id: 1536, x: 3215, y: 3211 };
    const DOOR_OPEN = 1537;
    // Orientations as the map stores them: west, north, east, south
    const NORTH = 1;
    const EAST = 2;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let opened: { id: number; orientation: number } | undefined;
    let closed: { id: number; orientation: number } | undefined;
    let stoodOn: { x: number; y: number };
    let walkedThrough: { x: number; y: number };

    const created = (observations: Observation[], id: number) =>
        observations
            .filter(o => o.type === 'message.CreateObject' && (o as { id?: number }).id === id)
            .map(o => ({ id, orientation: Number((o as { orientation?: number }).orientation) }))[0];

    /** Clicks the object and advances until the client is told of the one it turns into. */
    const swing = async (id: number, at: { x: number; y: number }, option: string, becomes: number) => {
        const entity = (await player.look(10)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!entity) {
            return undefined;
        }
        await player.click(entity.ref, option);
        for (let tick = 0; tick < 10; tick++) {
            const seen = created((await time.advance(1)).observations, becomes);
            if (seen) {
                return seen;
            }
        }
        return undefined;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 33 });
        scene.placePlayer({ at: { x: 3215, y: 3209 } });
        ({ player, time } = await scene.begin());

        opened = await swing(DOOR.id, DOOR, 'Open', DOOR_OPEN);
        stoodOn = (await player.look(0)).self.position;
        await player.walkTo(3215, 3213);
        await time.advance(4);
        walkedThrough = (await player.look(0)).self.position;
        closed = await swing(DOOR_OPEN, { x: 3215, y: 3212 }, 'Close', DOOR.id);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is opened from the south standing in the doorway', () => {
        expect(stoodOn).toEqual({ x: DOOR.x, y: DOOR.y });
    });

    it("turns a quarter clockwise onto the tile beyond, closing that tile's east edge", () => {
        expect(opened).toEqual({ id: DOOR_OPEN, orientation: EAST });
    });

    it('lets the player through', () => {
        expect(walkedThrough).toEqual({ x: 3215, y: 3213 });
    });

    it('closes back the way it came', () => {
        expect(closed).toEqual({ id: DOOR.id, orientation: NORTH });
    });
});
