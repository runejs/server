import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Rellekka's market guard (1317) and warrior (1318), and Draynor's market guards (2236, 2571), leave something behind (the
 * OSRS wiki's tables; the warrior's and Draynor's pages are named by their place). They dropped nothing at all.
 */
const AT = { x: 3222, y: 3218 };
const KILLS = 12;
const BONES = 526;

describe.each([
    ["Rellekka's market guard", 'rs:market_guard', true],
    ["Rellekka's warrior", 'rs:warrior:1318', true],
    ["Draynor's market guard", 'rs:market_guard:2236', false],
    ["the bank robbery's market guard", 'rs:market_guard:2571', false],
])('%s killed a dozen times', (_name, key, more) => {
    let scene: Scene;
    let bones: number;
    let others: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 631 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        const npcs: Npc[] = [];
        for (let i = 0; i < KILLS; i++) {
            npcs.push(
                (await scene.spawnNpc(key, { x: AT.x + 1 + (i % 4), y: AT.y - 1 + Math.floor(i / 4) }, 'WEST', { respawn: false })) as Npc,
            );
        }
        const { player, time }: { player: PlayerChannel; time: Lockstep } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        for (const npc of npcs) queueHit(npc, { source: me, damage: hitpointsOf(npc), kind: 'hit', delay: 0 });
        await time.advance(12);
        const ground = (await player.look(8)).groundItems;
        bones = ground.filter(item => item.id === BONES).length;
        others = ground.filter(item => item.id !== BONES).length;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(more ? 'leaves bones each time, and more than half the time something else' : 'leaves bones each time', () => {
        expect(bones).toBe(KILLS);
        // 0.738 of a dozen for Rellekka's two: 9 or so
        if (more) {
            expect(others).toBeGreaterThanOrEqual(5);
        } else {
            expect(others).toBe(0);
        }
    });
});
