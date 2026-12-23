import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { hitChance } from '@plugins/combat/core/formulas';
import { playerRangedRoll, resolveSwing } from '@plugins/combat/core/rolls';
import { Scene } from './scene';

/**
 * Imported NPCs defend against ranged (plans/server/review/needs-source.md NS-62): the OSRS import's snapshot had lost
 * the wiki's one value, so they all defended at 0. Their values are the wiki's of September 2021, before it split them
 * in three; LC 377's for the metal dragons, the gargoyle and the random-event monsters. An archer misses a mountain
 * troll (200) as often as that makes them.
 */
const AT = { x: 3222, y: 3218 };
const SHORTBOW = 841;
const BRONZE_ARROW = 882;
const SHOTS = 2000;
const TROLL_DEFENCE_LEVEL_EXTRA = 9;

describe('ranged defence', () => {
    let scene: Scene;
    let landed: number;
    let expected: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 601 });
        scene.placePlayer({
            at: AT,
            skills: { ranged: 70 },
            equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 100 } },
        });
        const troll = (await scene.spawnNpc('rs:mountain_troll', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        const shot = playerRangedRoll(me);
        let hits = 0;
        for (let i = 0; i < SHOTS; i++) {
            if ((await resolveSwing(me, troll, shot, 'ranged')).accurate) hits++;
        }
        landed = hits / SHOTS;
        // The game's hit chance against its Defence level and a ranged bonus of 200
        expected = hitChance(shot.attackRoll, (troll.skills.defence.level + TROLL_DEFENCE_LEVEL_EXTRA) * (200 + 64));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is what each monster had before the wiki split it', () => {
        const ranged = (key: string) => findNpc(key).defensiveStats?.ranged;
        const values = {
            'rs:mountain_troll': 200,
            'rs:animated_rune_armour': 400,
            'rs:guthan_the_infested': 250,
            'rs:gargoyle': 20,
            'rs:paladin:365': 79,
            'rs:harpie_bug_swarm': 10,
            'rs:bronze_dragon': 90,
            'rs:steel_dragon': 90,
        };
        expect(Object.fromEntries(Object.keys(values).map(key => [key, ranged(key)]))).toEqual(values);
        // The metal dragons' stab with it (50, not 0)
        expect(findNpc('rs:iron_dragon').defensiveStats?.stab).toBe(50);
    });

    it('turns aside as many arrows as it should', () => {
        expect(Math.abs(landed - expected)).toBeLessThan(0.04);
    });
});
