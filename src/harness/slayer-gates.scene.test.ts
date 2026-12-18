import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Slayer levels (slayer.plugin.ts): a banshee needs Slayer 15. Below it the player is told so and cannot strike it; at
 * it they fight.
 */
const AT = { x: 3222, y: 3218 };
const REFUSAL = 'You need a Slayer level of 15 to know how to wound this monster.';

describe.each([
    ['below the level', 1, false],
    ['at the level', 15, true],
])('a banshee, a player %s', (_name, slayer, fights) => {
    let scene: Scene;
    let seen: Observation[];
    let bansheeIndex: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 211 });
        scene.placePlayer({ at: AT, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60, slayer } });
        const banshee = await scene.spawnNpc('rs:banshee', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        bansheeIndex = banshee.worldIndex;
        const { player, time } = await scene.begin();
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Banshee')!;
        await player.click(target.ref, 'Attack');
        seen = (await time.advance(15)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(fights ? 'strikes it' : 'is told the level, and cannot strike it', () => {
        const said = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        const struck = seen.filter(o => o.type === 'npc.hit' && o.index === bansheeIndex);
        if (fights) {
            expect(said).not.toContain(REFUSAL);
            expect(struck.length).toBeGreaterThan(0);
        } else {
            expect(said).toContain(REFUSAL);
            expect(struck).toEqual([]);
        }
    });
});
