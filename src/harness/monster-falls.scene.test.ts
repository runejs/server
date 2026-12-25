import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * How long after the last blow a monster falls, as the player's client has it: one tick, and one more if it was walking (combat/core/death.ts,
 * by 612 recorded deaths). It lies two ticks then, and what it drops is there as it goes.
 */
describe('a goblin killed', () => {
    const AT = { x: 3236, y: 3226 };
    const GOBLIN = 'rs:goblin';
    const GOBLIN_DEATH = 313;
    const BONES = 526;

    let scene: Scene;
    let time: Lockstep;
    let look: () => Promise<number[]>;

    const spawn = (x: number, y: number): Promise<Npc> =>
        scene.world.spawnNpc(GOBLIN, new Position(x, y, 0), 'WEST', 0, null, { respawn: false });
    /** Strikes it dead in the coming tick, and tells how many ticks later it fell and was gone, with its bones. */
    const killed = async (goblin: Npc) => {
        const { worldIndex } = goblin;
        dealDamage(goblin, { damage: hitpointsOf(goblin), source: scene.world.findPlayer(scene.username)! });
        const seen: Observation[] = [];
        let gone = -1;
        let bones = -1;
        for (let tick = 0; tick < 12 && gone < 0; tick++) {
            const now = (await time.advance(1)).observations;
            seen.push(...now);
            gone = goblin.exists ? -1 : tick;
            bones = (await look()).includes(BONES) ? tick : -1;
        }
        const first = seen[0].tick;
        const blow = seen.find(({ type, index, hitpoints }) => type === 'npc.hit' && index === worldIndex && hitpoints === 0)!.tick;
        const fall = seen.find(
            ({ type, index, animation }) => type === 'npc.animation' && index === worldIndex && animation === GOBLIN_DEATH,
        )!;
        return { falls: fall.tick - blow, gone: first + gone - fall.tick, bones: first + bones - fall.tick };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 313 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        const begun = await scene.begin();
        ({ time } = begun);
        look = async () => (await begun.player.look(12)).groundItems.map(({ id }) => id);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('falls the tick after the blow when it stands still', async () => {
        const goblin = await spawn(AT.x + 1, AT.y);
        await time.advance(4);
        expect(await killed(goblin)).toEqual({ falls: 1, gone: 2, bones: 2 });
    }, 60_000);

    it('falls a tick later still when it was on its way', async () => {
        const goblin = await spawn(AT.x + 9, AT.y);
        await time.advance(1);
        turnOn(goblin, scene.world.findPlayer(scene.username)!);
        await time.advance(3);
        // Still coming, a step a tick
        expect(goblin.position.x).toBeLessThan(AT.x + 9);
        expect(goblin.position.x).toBeGreaterThan(AT.x + 2);
        expect(await killed(goblin)).toMatchObject({ falls: 2, gone: 2 });
    }, 60_000);
});
