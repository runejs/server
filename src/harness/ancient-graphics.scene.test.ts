import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import { type CombatSpell, spellByKey } from '@plugins/combat/core/spells';
import { magic } from '@plugins/combat/core/strategies/magic';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What the Ancient Magicks show, as recorded: what flies, what the target is struck with and at what height, and the sound
 * of it. Smoke Barrage's impact and Shadow Blitz's go by the cache's names for them, their flights by the recordings.
 */
const AT = { x: 3222, y: 3218 };
const RUNES = ['death', 'blood', 'chaos', 'water', 'fire', 'air', 'soul'].map(rune => ({
    itemId: gameId(`rs:${rune}_rune`),
    amount: 5000,
}));

describe('the Ancient Magicks', () => {
    let scene: Scene;
    let time: Lockstep;
    let giant: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 757 });
        scene.placePlayer({ at: AT, skills: { magic: 99 }, inventory: RUNES });
        scene.removeNpcsInView(AT);
        giant = (await scene.spawnNpc('rs:hill_giant', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        setSpellbook(scene.world.findPlayer(scene.username)!, 'ancient');
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['smoke_burst', 388, 389, 124, 182],
        ['smoke_blitz', 386, 387, 124, 181],
        ['smoke_barrage', 390, 391, 124, 180],
        ['shadow_burst', undefined, 382, 0, 177],
        ['shadow_blitz', 380, 381, 0, 176],
        ['blood_blitz', 374, 375, 0, 104],
        ['ice_barrage', 368, 369, 0, 168],
    ])(
        '%s',
        async (name, flies, impact, height, sound) => {
            const me = scene.world.findPlayer(scene.username)!;
            const spell = spellByKey(`rs:${name}`) as CombatSpell;
            // A splash shows another graphic: until one lands
            for (let cast = 0; cast < 25; cast++) {
                giant.skills.setLevel('hitpoints', 200);
                me.skills.setLevel('magic', 99);
                await magic(spell).perform(me, giant);
                const struck = giant.updateFlags.graphics;
                const seen = (await time.advance(5)).observations;
                if (struck?.id !== impact) continue;
                expect(struck.height).toBe(height);
                expect(seen.filter(o => o.type === 'message.CreateProjectile').map(o => o.gfxId)).toEqual(flies ? [flies] : []);
                expect(seen.filter(o => o.type.startsWith('message.PlaySound')).map(o => o.soundId)).toContain(sound);
                return;
            }
            throw new Error(`${name} never struck with ${impact}`);
        },
        120_000,
    );
});
