import type { Npc } from '@engine/world/actor/npc';
import type { Position } from '@engine/world/position';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An imp left alone teleports now and then, as 2004Scape's imp script has it (Imp Catcher): its timer fires 70
 * ticks after it appears and every 50 to 200 after, and each time there is an even chance it vanishes in a puff of
 * smoke and lands on a free tile within 20. An imp near Lumbridge, watched for 600 ticks.
 */
describe('an imp left alone', () => {
    const SMOKEPUFF = 86;
    const AT = { x: 3222, y: 3230 };

    let scene: Scene;
    let time: Lockstep;
    let imp: Npc;
    /** The imp's own turns, from its first, and what its timer counts. */
    let firstJumpOn = 0;
    const jumps: { tick: number; from: { x: number; y: number }; to: { x: number; y: number } }[] = [];
    const smoke: { tick: number; x: number; y: number }[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 57 });
        imp = await scene.spawnNpc('rs:imp', AT);
        scene.placePlayer({ at: { x: AT.x, y: AT.y - 4, level: 0 } });
        ({ time } = await scene.begin());
        // Every puff, one that lands out of the player's sight too
        const play = imp.instance.playGraphic.bind(imp.instance);
        imp.instance.playGraphic = (position: Position, id: number, ...rest) => {
            if (id === SMOKEPUFF) {
                smoke.push({ tick: time.tick, x: position.x, y: position.y });
            }
            return play(position, id, ...rest);
        };
        let last = { x: imp.position.x, y: imp.position.y };
        for (let tick = 0; tick < 600; tick++) {
            await time.advance(1);
            const now = { x: imp.position.x, y: imp.position.y };
            if (Math.max(Math.abs(now.x - last.x), Math.abs(now.y - last.y)) > 1) {
                jumps.push({ tick: time.tick, from: last, to: now });
                firstJumpOn ||= imp.tickQueue.currentTick;
            }
            last = now;
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('teleports, but not before its timer first fires 70 ticks after it appears', () => {
        expect(jumps.length).toBeGreaterThan(0);
        expect(firstJumpOn).toBeGreaterThanOrEqual(70);
    });

    it('lands within 20 tiles of where it vanished', () => {
        for (const { from, to } of jumps) {
            expect(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))).toBeLessThanOrEqual(20);
        }
    });

    it('puffs smoke where it vanished and where it lands', () => {
        for (const { tick, from, to } of jumps) {
            const puffs = smoke.filter(puff => Math.abs(puff.tick - tick) <= 1);
            expect(puffs).toEqual(expect.arrayContaining([expect.objectContaining(from), expect.objectContaining(to)]));
        }
    });
});
