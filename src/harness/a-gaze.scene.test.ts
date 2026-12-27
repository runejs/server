import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** Lumbridge's courtyard, where nothing is in the way. */
const PLAYER = { x: 3222, y: 3218 };
const BOB = { x: 3226, y: 3218 };

describe('whom a player looks at', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: PLAYER });
        await scene.spawnNpc('rs:lumbridge_bob', BOB, 'WEST');
        ({ player, time } = await scene.begin());
        await time.advance(1);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is the one they go to talk with, from the first step until the tick after the first words', async () => {
        const { entities } = await player.look(5);
        const bob = entities.find(({ type, at }) => type === 'npc' && at.x === BOB.x && at.y === BOB.y)!;
        await player.click(bob.ref, 'Talk-to');
        const looks: string[] = [];
        let stepsAt = -1;
        let speaksAt = -1;
        for (let tick = 0; tick < 12 && (speaksAt < 0 || tick < speaksAt + 4); tick++) {
            await time.advance(1);
            const { self, interfaces } = await player.look(0);
            looks.push(self.facing?.type ?? 'nobody');
            if (stepsAt < 0 && self.position.x !== PLAYER.x) {
                stepsAt = tick;
            }
            if (speaksAt < 0 && (interfaces.chatbox !== null || interfaces.dialogue !== null)) {
                speaksAt = tick;
            }
        }
        expect(speaksAt).toBeGreaterThan(stepsAt);
        expect(looks).toEqual(looks.map((_, tick) => (tick >= stepsAt && tick <= speaksAt ? 'npc' : 'nobody')));
    });
});
