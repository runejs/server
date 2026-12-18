import { findItem } from '@engine/config/config-handler';
import type { EquipmentSlot } from '@engine/config/item-config';
import { playerMeleeRoll } from '@plugins/combat/core/rolls';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Barrows brothers' set effects (barrows-sets.plugin.ts), each against the same player without the whole set.
 */
const AT = { x: 3222, y: 3218 };

/** The pieces worn, each in its own slot. */
const equipped = (keys: string[]): Partial<Record<EquipmentSlot, { itemId: number; amount: number }>> =>
    Object.fromEntries(
        keys.map(key => {
            const item = findItem(key)!;
            return [item.equipmentData!.equipmentSlot, { itemId: item.gameId, amount: 1 }];
        }),
    );

const DHAROKS = ['rs:dharoks_helm', 'rs:dharoks_platebody', 'rs:dharoks_platelegs', 'rs:dharoks_axe:0'];

/**
 * Dharok's: at 20 of 99 hitpoints the wearer's blows go far past what their strength and the axe allow (about 1.78
 * times), and without the helm they never pass it.
 */
describe.each([
    ['the whole set', DHAROKS, true],
    ['the set but its helm', DHAROKS.slice(1), false],
])("Dharok's, wearing %s at 20 hitpoints", (_name, pieces, raised) => {
    let scene: Scene;
    let hits: number[];
    let normalMax: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 179 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 }, equipment: equipped(pieces) });
        const goblin = await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        // Enough to outlast the fight
        goblin.skills.setLevel('hitpoints', 2000);
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 20);
        // What strength and the axe allow, before any set effect
        normalMax = playerMeleeRoll(me).maxHit;
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        await player.click(target.ref, 'Attack');
        const seen: Observation[] = (await time.advance(100)).observations;
        hits = seen.filter(o => o.type === 'npc.hit' && o.index === goblin.worldIndex).map(o => Number(o.damage));
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(raised ? 'hits past the usual maximum' : 'never hits past the usual maximum', () => {
        expect(hits.length).toBeGreaterThan(10);
        if (raised) {
            expect(Math.max(...hits)).toBeGreaterThan(normalMax);
        } else {
            expect(Math.max(...hits)).toBeLessThanOrEqual(normalMax);
        }
    });
});
