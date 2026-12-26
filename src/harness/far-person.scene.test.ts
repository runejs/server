import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { told } from './util/told';

/**
 * Somebody whom the way round to runs far from the player: before the Magic Guild's west doors, clicked from the far side of the garden fence,
 * three tiles off and some fifty steps away, by a route that strays 21 tiles east. A player's way to somebody is searched as far as one to an
 * object (far-reach.scene.test.ts has the doors themselves): it used to be 16 tiles each way, and ended at the fence.
 */
describe('somebody the way round to whom runs far', () => {
    const FROM = { x: 2581, y: 3087 };
    const BEFORE_THE_DOORS = { x: 2584, y: 3087 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let man: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 64 });
        man = await scene.spawnNpc('rs:man', BEFORE_THE_DOORS);
        scene.placePlayer({ at: { ...FROM, level: 0 } });
        ({ player, time } = await scene.begin());
        man.haltRandomMovement();
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is walked round to, and spoken to there', async () => {
        const self = scene.world.findPlayer(scene.username)!;
        const lines = told(self);
        await clickInView(player, time, `npc:${man.worldIndex}`, 'Talk-to');
        const isBeside = () => Math.abs(self.position.x - man.position.x) + Math.abs(self.position.y - man.position.y) === 1;
        let ticks = 0;
        for (; ticks < 90 && !isBeside(); ticks++) {
            await time.advance(1);
        }
        await time.advance(2);
        expect({ isBeside: isBeside(), lines }).toEqual({ isBeside: true, lines: [] });
        // Not over the fence
        expect(ticks).toBeGreaterThan(30);
        expect(self.interfaceState.widgetOpen('chatbox')).toBeTruthy();
    }, 240_000);
});
