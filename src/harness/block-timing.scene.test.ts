import type { Npc } from '@engine/world/actor/npc';
import type { Animation } from '@engine/world/actor/update-flags';
import { ARROW, flightCycles, spellProfile } from '@plugins/combat/core/projectiles';
import { spellByKey } from '@plugins/combat/core/spells';
import { magic } from '@plugins/combat/core/strategies/magic';
import { melee } from '@plugins/combat/core/strategies/melee';
import { shoot } from '@plugins/combat/core/strategies/ranged';
import { Scene } from './scene';

/**
 * When an NPC blocks (core/hits.ts showBlock; recorded, 12,344 of 12,467): at once for a blow, and for an arrow or a spell
 * sent with the attack, delayed to the cycle it comes in.
 */
const AT = { x: 3222, y: 3218 };
const DISTANCE = 4;

describe("a goblin's block", () => {
    let scene: Scene;
    const delays: Record<string, number | undefined> = {};

    beforeAll(async () => {
        scene = await Scene.create({ seed: 719 });
        scene.placePlayer({
            at: AT,
            skills: { ranged: 40, magic: 40, hitpoints: 99 },
            equipment: { main_hand: { itemId: 841, amount: 1 }, quiver: { itemId: 882, amount: 50 } },
            // An air rune and a mind rune: one Wind Strike
            inventory: [
                { itemId: 556, amount: 1 },
                { itemId: 558, amount: 1 },
            ],
        });
        scene.removeNpcsInView(AT);
        const near = (await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const far = (await scene.spawnNpc('rs:goblin', { x: AT.x + DISTANCE, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        // Read off the update the goblin is about to send, and cleared for the next
        const blockOf = (npc: Npc): number | undefined => {
            const animation = npc.updateFlags.animation as Animation | null;
            npc.updateFlags.animation = null;
            return animation?.delay;
        };
        await melee.perform(me, near);
        delays.blow = blockOf(near);
        await shoot(me, far);
        delays.arrow = blockOf(far);
        await magic(spellByKey('rs:wind_strike')!).perform(me, far);
        delays.spell = blockOf(far);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes at once for a blow', () => {
        expect(delays.blow).toBe(0);
    });

    it('comes with the arrow', () => {
        expect(delays.arrow).toBe(flightCycles(ARROW, DISTANCE));
    });

    it('comes with the spell', () => {
        expect(delays.spell).toBe(flightCycles(spellProfile('rs:wind_strike'), DISTANCE));
    });
});
