import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Retreat: a chicken runs at one hitpoint, as the game's does, and pecks back until then: 45 of the recorded ones that
 * lived long enough did (OSRS 1718, 69, 1098, 1102), heard with 355. A weak player pecks at it a point at a time;
 * the moment it is down to its last, it stops standing there and runs, away from the player and never far
 * from home, and the fight it was in is over for it.
 */
describe('a chicken at its last hitpoint', () => {
    const SEED = 31;
    const PLAYER = { x: 3222, y: 3218 };
    const CHICKEN_TILE = { x: 3223, y: 3218 };
    const RETREAT_AT = 1;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chicken: Npc;
    let hurtAt: { x: number; y: number } | null = null;
    const later: { x: number; y: number }[] = [];
    /** What the client was told while the chicken had more than its last hitpoint. */
    const before: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        // Strength one: a hit is at most one point, so the chicken passes through its last hitpoint rather than dying
        scene.placePlayer({ at: PLAYER, skills: { attack: 20, strength: 1 } });
        chicken = await scene.spawnNpc('rs:chicken', CHICKEN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        const view = (await player.look(2)).entities.find(entity => entity.type === 'npc' && entity.name === 'Chicken');
        await player.click(view!.ref, 'Attack');
        for (let tick = 0; tick < 40 && hurtAt === null; tick++) {
            before.push(...(await time.advance(1)).observations);
            const truth = scene.truth().npcs.find(npc => npc.index === chicken.worldIndex);
            if (truth && truth.hitpoints <= RETREAT_AT && !truth.dying) {
                hurtAt = { x: truth.position.x, y: truth.position.y };
            }
        }
        for (let tick = 0; tick < 4; tick++) {
            await time.advance(1);
            const truth = scene.truth().npcs.find(npc => npc.index === chicken.worldIndex);
            if (truth && !truth.dying) {
                later.push({ x: truth.position.x, y: truth.position.y });
            }
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is brought to its last hitpoint alive', () => {
        expect(hurtAt).not.toBeNull();
    });

    it('pecks back until then, and is heard', () => {
        const pecks = before.filter(({ type, animation }) => type === 'npc.animation' && Number(animation) === 55);
        expect(pecks.length).toBeGreaterThan(0);
        const heard = before.filter(({ type, soundId }) => type === 'message.PlaySound' && Number(soundId) === 355);
        expect(heard).toHaveLength(pecks.length);
    });

    it('runs from where it stood, away from the player', () => {
        expect(later.length).toBeGreaterThan(0);
        const distance = (at: { x: number; y: number }, from: { x: number; y: number }) =>
            Math.max(Math.abs(at.x - from.x), Math.abs(at.y - from.y));
        const start = distance(hurtAt!, PLAYER);
        expect(later.some(at => at.x !== hurtAt!.x || at.y !== hurtAt!.y)).toBe(true);
        expect(Math.max(...later.map(at => distance(at, PLAYER)))).toBeGreaterThan(start);
    });

    it('has the animations the client knows', async () => {
        for (const id of [55, 56, 57]) {
            expect((await player.animation(id)).exists).toBe(true);
        }
    });
});
