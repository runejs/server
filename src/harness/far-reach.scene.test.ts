import { Position } from '@engine/world/position';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An object whose way round runs far from the player: the Magic Guild's west doors, clicked from the far side of the
 * garden fence at 2581,3087, are 53 steps away by a route that strays 21 tiles east. The server routes to an object
 * within the square rsmod's pathfinder searches (2004Scape's engine, 64 tiles each way), as the client's own
 * pathfinder finds the way from there; it used to search 16 and answer "I can't reach that!".
 */
describe('a door the way round to which runs far', () => {
    const FROM = { x: 2581, y: 3087 };
    const DOOR = { x: 2584, y: 3087 };
    const INSIDE = { x: 2585, y: 3087 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let look: Look;
    let clientReaches: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 45 });
        scene.placePlayer({ at: { ...FROM, level: 0 }, skills: { magic: 66 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);

        clientReaches = (await player.walkTo(DOOR.x, DOOR.y)).targetReachable;
        await time.advance(1);
        // Back where it started: the client's walk was only asked about
        const self = scene.world.findPlayer(scene.username)!;
        self.walkingQueue.clear();
        self.teleport(new Position(FROM.x, FROM.y, 0));
        await time.advance(3);

        const door = (await player.look(12)).entities.find(
            e => e.type === 'object' && e.id === 1601 && e.at.x === DOOR.x && e.at.y === DOOR.y,
        );
        await player.click(door!.ref, 'Open');
        for (let tick = 0; tick < 80; tick++) {
            await time.advance(1);
            look = await player.look(0);
            if (look.self.position.x === INSIDE.x && look.self.position.y === INSIDE.y) {
                break;
            }
        }
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is reached from there by the client's own pathfinder", () => {
        expect(clientReaches).toBe(true);
    });

    it('is walked round to and gone through, never answered with "I can\'t reach that!"', () => {
        expect(look.self.position).toEqual(INSIDE);
        expect(look.chat.map(line => line.text)).not.toContain("I can't reach that!");
    });
});
