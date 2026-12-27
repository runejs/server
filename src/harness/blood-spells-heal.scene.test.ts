import { Position } from '@engine/world/position';
import { hitpointsOf, isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import { restartHitpointsRegeneration } from '@plugins/combat/core/regeneration';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * "you will heal up to a quarter of the damage inflicted" (Jagex's manual, article 2056, 2 November 2006): Blood Rush heals a quarter of what it took off its
 * target, rounded down, and so nobody by a goblin that has three hitpoints left, however high the roll.
 */
describe('Blood Rush', () => {
    const PLAYER = { x: 3222, y: 3218 };
    const BLOOD_RUSH = (193 << 16) | 45;
    const HURT = 50;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;

    /** Casts at goblins with so many hitpoints until so many are dead: for every blow, what it took off and what it healed. */
    const blows = async (hitpoints: number, dead: number): Promise<{ inflicted: number; healed: number }[]> => {
        const seen: { inflicted: number; healed: number }[] = [];
        for (let killed = 0; killed < dead; killed++) {
            const goblin = await scene.world.spawnNpc('rs:goblin', new Position(PLAYER.x + 3, PLAYER.y, 0), 'WEST', 0, null, {
                respawn: false,
            });
            setHitpoints(goblin, hitpoints);
            await time.advance(2);
            for (let cast = 0; cast < 20 && !isDying(goblin); cast++) {
                // Nor do they gain a point by themselves, or lose one to the goblin
                restartHitpointsRegeneration(me());
                goblin.freeze(-100);
                goblin.freeze(20);
                await player.openTab(6);
                await time.advance(1);
                await player.click(`widget:${BLOOD_RUSH}`);
                const { ref } = (await player.look(8)).entities.find(({ type, index }) => type === 'npc' && index === goblin.worldIndex)!;
                await clickInView(player, time, ref, 'Cast');
                for (let tick = 0; tick < 6; tick++) {
                    setHitpoints(me(), HURT);
                    const before = hitpointsOf(goblin);
                    await time.advance(1);
                    if (hitpointsOf(goblin) < before) {
                        seen.push({ inflicted: before - hitpointsOf(goblin), healed: hitpointsOf(me()) - HURT });
                    }
                }
            }
            goblin.despawn();
            await time.advance(1);
        }
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2056 });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 99, hitpoints: 99, defence: 99 },
            inventory: [560, 562, 565].map(itemId => ({ itemId, amount: 500 })),
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        setSpellbook(me(), 'ancient');
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('heals nobody by a goblin with three hitpoints left, whatever is rolled', async () => {
        const seen = await blows(3, 6);
        expect(seen.reduce((sum, { inflicted }) => sum + inflicted, 0)).toBe(18);
        expect(seen.map(({ healed }) => healed).filter(Boolean)).toEqual([]);
    }, 240_000);

    it('heals a quarter of what it takes off one with more', async () => {
        const seen = await blows(60, 1);
        expect(seen.length).toBeGreaterThan(3);
        expect(seen.map(({ healed }) => healed)).toEqual(seen.map(({ inflicted }) => Math.floor(inflicted / 4)));
        expect(seen.some(({ healed }) => healed > 0)).toBe(true);
    }, 240_000);
});
