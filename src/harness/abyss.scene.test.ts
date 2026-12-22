import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { queueHit } from '@plugins/combat/core/hits';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Abyss (plans/server/review/combat-npcs.md rows 10, 27, 28): its leeches, guardians and walkers where the OSRS wiki
 * and LC 377's map both have them, tile for tile; the whole square multi-way (LC 377); the guardian's missile with its
 * own sound (239); a leech struck makes its own (231); their crush and ranged defences as the wiki had them before its
 * 2026 change.
 */
const AT = { x: 3222, y: 3218 };
const count = (key: string) => activeWorld.npcList.filter(npc => npc?.exists && npc.key === key && npc.position.y > 4800).length;
const defences = (key: string) => {
    const stats = npcDetailsOf(activeWorld.npcList.find(npc => npc?.exists && npc.key === key) as Npc)?.defensiveStats;
    return [stats?.crush, stats?.ranged];
};

describe('the Abyss', () => {
    let scene: Scene;
    let counts: number[];
    let multi: boolean;
    let shot: Observation[];
    let struck: Observation[];
    let defence: (number | undefined)[][];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 587, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        const guardian = await scene.spawnNpc('rs:abyssal_guardian', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        counts = ['rs:abyssal_leech', 'rs:abyssal_guardian', 'rs:abyssal_walker'].map(count);
        multi = inMultiwayArea(new Position(3016, 4830, 0));
        defence = ['rs:abyssal_leech', 'rs:abyssal_guardian', 'rs:abyssal_walker'].map(defences);
        // Struck first, the guardian shoots (abyss-guardian.scene has the rest of how it chooses)
        me.settings.autoRetaliateEnabled = false;
        queueHit(guardian, { source: me, damage: 1, kind: 'hit', combatType: 'ranged', delay: 0 });
        shot = (await time.advance(6)).observations;
        guardian.despawn();
        // The scene's own spawns are made before it begins: this one the world makes, as content would
        const leech = await activeWorld.spawnNpc('rs:abyssal_leech', new Position(AT.x + 1, AT.y), 'WEST', 0, null, { respawn: false });
        me.settings.autoRetaliateEnabled = true;
        turnOn(leech as Npc, me);
        struck = (await time.advance(12)).observations;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('holds its leeches, guardians and walkers, and is multi-way', () => {
        expect(counts).toEqual([31, 18, 34]);
        expect(multi).toBe(true);
    });

    it("has the guardian shoot with its missile's own sound", () => {
        expect(shot.some(o => o.type === 'npc.animation' && Number(o.animation) === 2186)).toBe(true);
        expect(shot.some(o => o.type === 'message.PlaySound' && o.soundId === 239)).toBe(true);
    });

    it('has a leech struck make its own sound', () => {
        expect(struck.some(o => o.type === 'message.PlaySound' && o.soundId === 231)).toBe(true);
    });

    it('defends crush and ranged as the OSRS wiki had it before 2026', () => {
        expect(defence).toEqual([
            [100, 10],
            [70, 70],
            [10, 75],
        ]);
    });
});
