import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Dagannoth Kings (plans/server/review/combat-npcs.md rows 8 and 26): the three and the lair's Spinolyps where LC
 * 377's map has them; Rex fights, slashing with 2853 for up to 26, with his sounds (1075 attack, 1074 hit); the
 * Supreme defends ranged at 255 and the Prime at 10: 550, which the recordings have of the Supreme, is Old School's of 19 January 2017.
 */
const AT = { x: 3222, y: 3218 };
const count = (prefix: string) => activeWorld.npcList.filter(npc => npc?.exists && npc.key.startsWith(prefix)).length;

describe('the Dagannoth Kings', () => {
    let scene: Scene;
    let seen: Observation[];
    let kings: number;
    let spinolyps: number;
    let rangedDefence: (number | undefined)[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 571, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        const rex = await scene.spawnNpc('rs:dagannoth_rex', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        kings = ['supreme', 'prime', 'rex'].reduce((sum, king) => sum + count(`rs:dagannoth_${king}`), 0);
        spinolyps = count('rs:spinolyp');
        rangedDefence = ['rs:dagannoth_supreme', 'rs:dagannoth_prime'].map(
            key => npcDetailsOf(activeWorld.npcList.find(npc => npc?.exists && npc.key === key) as Npc)?.defensiveStats?.ranged,
        );
        turnOn(rex as Npc, me);
        seen = (await time.advance(20)).observations;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('are in their lair with its Spinolyps', () => {
        // The three, and the Rex this scene adds
        expect(kings).toBe(4);
        expect(spinolyps).toBe(11);
    });

    it('have Rex slash with his own sequence and sounds', () => {
        expect(seen.some(o => o.type === 'npc.animation' && Number(o.animation) === 2853)).toBe(true);
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === 1075)).toBe(true);
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === 1074)).toBe(true);
        expect(Math.max(...seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage)))).toBeLessThanOrEqual(26);
    });

    it('defend against ranged as they did in 2006', () => {
        expect(rangedDefence).toEqual([255, 10]);
    });
});
