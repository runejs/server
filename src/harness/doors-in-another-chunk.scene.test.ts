import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A walk-through door puts the player through and swings in the same tick. The client's map is still the one from where
 * it was last loaded, chunks away when the player walked up from there, and the door has to swing where it stands.
 */
describe('a walk-through door reached from another chunk', () => {
    /** The Crafting Guild's door, left from two chunks into the guild, where the client's map was loaded. */
    const DOOR = { id: 2647, x: 2933, y: 3289 };
    const FAR_INSIDE = { x: 2933, y: 3279 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let before: string[];
    let after: string[];
    /** The ticks the client showed the doorway without its shut door; the open leaf has no name, so it lists none. */
    const open: number[] = [];

    const objects = (look: Look): string[] =>
        look.entities
            .filter(e => e.type === 'object' && Math.abs(e.at.x - DOOR.x) < 12 && Math.abs(e.at.y - DOOR.y) < 12)
            .map(e => e.ref)
            .sort();

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7 });
        scene.placePlayer({ at: FAR_INSIDE });
        ({ player, time } = await scene.begin());
        await time.advance(3);
        const self = scene.world.findPlayer(scene.username)!;
        expect(self.lastMapRegionUpdatePosition.y).toBe(FAR_INSIDE.y);

        before = objects(await player.look(24));
        const door = (await player.look(24)).entities.find(e => e.type === 'object' && e.id === DOOR.id)!;
        await player.click(door.ref, 'open');
        for (let tick = 0; tick < 20; tick++) {
            await time.advance(1);
            const shut = (await player.look(24)).entities.some(e => e.ref === door.ref);
            if (!shut) {
                open.push(tick);
            }
        }
        after = objects(await player.look(24));
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('lets the player out', async () => {
        const { position } = scene.world.findPlayer(scene.username)!;
        expect([position.x, position.y]).toEqual([DOOR.x, DOOR.y]);
    });

    it('stands open for three ticks and shuts', () => {
        expect(open).toHaveLength(3);
        expect(open[2] - open[0]).toBe(2);
    });

    it('leaves everything around it as it was', () => {
        expect(after).toEqual(before);
    });
});
