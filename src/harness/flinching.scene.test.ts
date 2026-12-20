import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Flinching, as 2004Scape's npc_combat.rs2 has it. A hit NPC flinches, waiting half its attack rate before it swings
 * (`npc_default_retaliate`), and flinches again on a later hit whenever it is not fighting, or its last action was
 * more than 8 ticks ago (`npc_retal_ready`), even while it is still after its target. A player behind a rock hits a
 * guard with Wind Strike: the guard turns on them but the rock holds it. Long after, the player walks round and
 * stabs it: the guard, though still after them, flinches again, and does not swing until half its rate after the
 * stab.
 */
describe('flinching a guard held behind a rock', () => {
    const DAGGER = 1205;
    const AIR_RUNE = 556;
    const MIND_RUNE = 558;
    const SPELLBOOK = 192;
    const WIND_STRIKE = 0;
    const ROCK = 436;
    /** The guard's attack rate is 4 (guards.json): it flinches for half that. */
    const FLINCH_TICKS = 2;
    /** Two tiles straight south of the guard, the rock between. */
    const BEHIND = { x: 3222, y: 3219 };
    const ROCK_AT = { x: 3222, y: 3220 };
    const GUARD = { x: 3222, y: 3221 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let guard: Npc;
    const log: Array<{ tick: number; guardHit: boolean; playerHit: boolean }> = [];

    const advance = async (ticks: number): Promise<void> => {
        for (let tick = 0; tick < ticks; tick++) {
            const seen: Observation[] = (await time.advance(1)).observations;
            log.push({
                tick: time.tick,
                guardHit: seen.some(o => o.type === 'npc.hit' && (o as { index?: number }).index === guard.worldIndex),
                playerHit: seen.some(o => o.type === 'self.hit'),
            });
        }
    };
    const guardRef = async () =>
        (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.index === guard.worldIndex)!.ref;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        scene.placePlayer({
            at: BEHIND,
            skills: { attack: 40, strength: 1, magic: 40, hitpoints: 60, defence: 1 },
            equipment: { main_hand: DAGGER },
            inventory: [
                { itemId: AIR_RUNE, amount: 20 },
                { itemId: MIND_RUNE, amount: 20 },
            ],
            settings: { autoRetaliateEnabled: false },
        });
        scene.spawnObject({ id: ROCK, at: ROCK_AT, type: 10 });
        guard = await scene.spawnNpc('rs:guard', GUARD);
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns the guard on the player with a spell over the rock, which then holds it', async () => {
        for (let cast = 0; cast < 4 && !log.some(entry => entry.guardHit); cast++) {
            await player.openTab(6);
            await time.advance(1);
            await player.click(`widget:${(SPELLBOOK << 16) | WIND_STRIKE}`);
            await player.click(await guardRef(), 'Cast');
            await advance(6);
        }
        // Well over 8 ticks after its flinch: still after the player, held, and never swinging
        await advance(14);
        expect(log.some(entry => entry.guardHit)).toBe(true);
        expect(guard.interaction.active).toBe(true);
        expect(`${guard.position.x},${guard.position.y}`).toBe(`${GUARD.x},${GUARD.y}`);
        expect(log.filter(entry => entry.playerHit)).toEqual([]);
    }, 120_000);

    it('flinches it again when the player walks round and stabs it: no swing until half its rate after the stab', async () => {
        const from = log.length;
        await player.click(await guardRef(), 'Attack');
        await advance(14);
        const since = log.slice(from);
        const stab = since.find(entry => entry.guardHit);
        const swing = since.find(entry => entry.playerHit);
        expect(stab).toBeDefined();
        expect(swing).toBeDefined();
        expect(swing!.tick - stab!.tick).toBeGreaterThanOrEqual(FLINCH_TICKS);
    }, 60_000);
});
