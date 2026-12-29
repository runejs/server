import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { Scene } from './scene';

/**
 * A player going after an NPC that moves plans again for where it is now the tick it moves, wherever they are on
 * their route: OSRS capture (research MOVEMENT.md §7: 97 of 138 approaches ended by the NPC's current tile and two
 * or more from the clicked one). 2004scape re-plans on the last leg only (isLastOrNoWaypoint). Hans stands still on
 * open ground east of Lumbridge, two tiles east and five north, so the route has a turn in it; once the player has
 * taken a step he is put four tiles east of them, away from the turn.
 */
describe('going after an NPC that moves', () => {
    const START = { x: 3253, y: 3266 };
    const HANS = { x: 3255, y: 3271 };

    let scene: Scene;
    let hans: Npc;
    let planned: { x: number; y: number }[] = [];
    let turnAhead = false;
    let stepAfterTheMove: { x: number; y: number };
    let stepBeforeTheMove: { x: number; y: number };
    let talking = false;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 47 });
        hans = await scene.spawnNpc('rs:hans', HANS);
        scene.placePlayer({ at: { ...START, level: 0 } });
        const { player, time } = await scene.begin();
        await time.advance(2);
        const self = scene.world.findPlayer(scene.username)!;

        const view = (await player.look(10)).entities.find(e => e.type === 'npc' && e.at.x === HANS.x && e.at.y === HANS.y);
        await player.click(view!.ref, 'Talk-to');
        await time.advance(1);
        planned = (self.walkingQueue as unknown as { queue: { to: Position }[] }).queue.map(({ to: { x, y } }) => ({ x, y }));
        // A turn still ahead: the planned steps do not all go the same way
        turnAhead =
            new Set(
                planned.map((step, i) => {
                    const from = i === 0 ? self.position : planned[i - 1];
                    return `${Math.sign(step.x - from.x)},${Math.sign(step.y - from.y)}`;
                }),
            ).size > 1;

        // Off to the east of the player, away from the turn the route still has ahead
        stepBeforeTheMove = { x: self.position.x, y: self.position.y };
        hans.teleport(new Position(self.position.x + 4, self.position.y, 0));
        await time.advance(1);
        stepAfterTheMove = { x: self.position.x, y: self.position.y };

        for (let tick = 0; tick < 20 && !talking; tick++) {
            await time.advance(1);
            const look = await player.look(0);
            talking = look.interfaces.chatbox !== null || look.interfaces.dialogue !== null;
        }
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a turn still ahead on its route when Hans moves', () => {
        expect(turnAhead).toBe(true);
    });

    it('turns after him at once rather than walking on along the old route', () => {
        expect(stepAfterTheMove).not.toEqual(planned[0]);
        // East, towards where he is now
        expect(stepAfterTheMove.x).toBeGreaterThan(stepBeforeTheMove.x);
    });

    it('still gets to him and talks', () => {
        expect(talking).toBe(true);
    });
});
