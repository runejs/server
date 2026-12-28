import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * A player struck for damage cries out (LC 377's damage.rs2): a man one of human_hit2/3/4 (514-516), a woman
 * female_hit or female_hit2 (506, 508), twenty client cycles on. A blow that takes nothing is heard on the shield or the armour
 * instead (data/config/block-sounds.json), on the one struck alone; bare as they are here, it is human_block_1 (511).
 */
const HUMAN_BLOCK = 511;

describe.each([
    ['a man', 0, [514, 515, 516]],
    ['a woman', 1, [506, 508]],
])('%s struck by a goblin', (_name, gender, cries) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 401 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { defence: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const goblin = await scene.spawnNpc('rs:goblin', { x: 3223, y: 3218 }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.appearance.gender = gender;
        me.skills.setLevel('hitpoints', 2000);
        turnOn(goblin as Npc, me);
        seen = [];
        // Till it has hurt them and has not, for ten blows at least: it may take nothing ten times running
        const blows = (hurts: boolean) => seen.some(o => o.type === 'self.hit' && Number(o.damage) > 0 === hurts);
        for (let tick = 0; tick < 40 || (tick < 400 && !(blows(true) && blows(false))); tick += 4) {
            seen.push(...(await time.advance(4)).observations);
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('cries out on every hit that does damage, and is heard to be struck on one that does none', () => {
        const hits = seen.filter(o => o.type === 'self.hit');
        const landed = hits.filter(o => Number(o.damage) > 0);
        expect(landed.length).toBeGreaterThan(0);
        expect(hits.length).toBeGreaterThan(landed.length);
        const heard = seen.filter(o => o.type === 'message.PlaySound' && cries.includes(Number(o.soundId)));
        expect(heard.length).toBe(landed.length);
        expect(heard.every(o => Number(o.delay) === 20)).toBe(true);
        expect(heard.map(o => o.tick)).toEqual(landed.map(o => o.tick));
        const blocked = seen.filter(o => o.type === 'message.PlaySound' && Number(o.soundId) === HUMAN_BLOCK);
        expect(blocked.map(o => o.tick)).toEqual(hits.filter(o => Number(o.damage) === 0).map(o => o.tick));
        expect(blocked.every(o => Number(o.delay) === 20)).toBe(true);
    });
});

describe('a blow that takes nothing, on each kind of shield and armour', () => {
    let scene: Scene;
    let goblin: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 511 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, settings: { autoRetaliateEnabled: false } });
        goblin = (await scene.spawnNpc('rs:goblin', { x: 3225, y: 3218 }, 'WEST', { respawn: false })) as Npc;
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is heard as it is there, once for each', async () => {
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        const wear = (slot: 'off_hand' | 'torso', key?: string) =>
            me.equipment.set(equipmentIndex(slot), key ? { itemId: gameId(`rs:${key}`), amount: 1 } : null);
        const FIVE = (first: number) => [0, 1, 2, 3, 4].map(more => first + more);
        const worn: [shield: string | undefined, body: string | undefined, heard: number[]][] = [
            ['wooden_shield', undefined, FIVE(2756)],
            ['training_shield', undefined, FIVE(2848)],
            ['iron_kiteshield', undefined, FIVE(2853)],
            ['anti_dragon_shield', 'studded_body', FIVE(2958)],
            ['black_kiteshield_g', undefined, FIVE(2953)],
            ['mirror_shield', undefined, FIVE(2746)],
            ['toktz_ket_xil', undefined, FIVE(2963)],
            ['new_crystal_shield', undefined, [1345, 1349, 1350, 30, 2968]],
            ['dragon_sq_shield', undefined, FIVE(2958)],
            ['rune_kiteshield', 'rune_platebody', FIVE(2746)],
            ['mithril_kiteshield', undefined, FIVE(2859)],
            [undefined, 'rune_platebody', FIVE(2831)],
            [undefined, 'bronze_chainbody', [2781, 2786, 2787, 2788, 2789]],
            [undefined, 'adamant_platebody', FIVE(2821)],
            [undefined, 'black_platebody_g', [2772, 2777, 2778, 2779, 2780]],
            ['rune_defender', 'studded_body', FIVE(2811)],
            [undefined, 'dharoks_platebody', FIVE(2848)],
            [undefined, 'karils_leathertop', [2358, 2359, 2360, 2364, 2365]],
            [undefined, 'torags_platebody', FIVE(2366)],
            [undefined, 'guthans_platebody', [2352, 2354, 2355, 2356, 2357]],
            [undefined, 'dragon_chainbody:3140', FIVE(2796)],
            [undefined, 'mystic_robe_top', [HUMAN_BLOCK]],
        ];
        for (const [shield, body, kind] of worn) {
            wear('off_hand', shield);
            wear('torso', body);
            // Two in one tick, each with its own
            dealDamage(me, { damage: 0, source: goblin });
            dealDamage(me, { damage: 0, source: goblin });
            const { observations } = await time.advance(2);
            const heard = observations.filter(o => o.type === 'message.PlaySound');
            expect([shield, body, heard.length, heard.filter(o => !kind.includes(Number(o.soundId))).map(o => o.soundId)]).toEqual([
                shield,
                body,
                2,
                [],
            ]);
            expect(heard.every(o => Number(o.delay) === 20)).toBe(true);
        }

        wear('off_hand', 'white_kiteshield');
        wear('torso', 'white_platebody');
        dealDamage(me, { damage: 0, source: goblin });
        // Nobody's: a trap that missed
        dealDamage(me, { damage: 0 });
        expect((await time.advance(2)).observations.filter(o => o.type === 'message.PlaySound')).toEqual([]);
    }, 180_000);
});
