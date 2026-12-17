import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { Scene } from './scene';

/**
 * A player going after an NPC that moves walks on along the route they planned until they are on its last leg, and
 * only then plans for where the NPC is now, as 2004Scape's engine re-plans a player's chase (isLastOrNoWaypoint).
 * It used to plan again the tick the NPC moved, cutting corners the game does not. Hans stands still on open ground
 * east of Lumbridge, two tiles east and five north, so the route has a turn in it; once the player has taken a step
 * he is put four tiles east of them, away from the turn.
 */
describe('going after an NPC that moves', () => {
    const START = { x: 3253, y: 3266 };
    const HANS = { x: 3255, y: 3271 };

    let scene: Scene;
    let hans: Npc;
    let planned: { x: number; y: number }[] = [];
    let turnAhead = false;
    let stepAfterTheMove: { x: number; y: number };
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
        planned = [...(self.walkingQueue as unknown as { queue: Position[] }).queue].map(({ x, y }) => ({ x, y }));
        turnAhead = !self.walkingQueue.onLastLeg();

        // Off to the east of the player, away from the turn the route still has ahead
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

    it('takes the next step of the old route rather than turning after him at once', () => {
        expect(stepAfterTheMove).toEqual(planned[0]);
    });

    it('still gets to him and talks', () => {
        expect(talking).toBe(true);
    });
});
