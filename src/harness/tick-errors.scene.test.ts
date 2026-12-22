import type { Npc } from '@engine/world/actor/npc';
import { ticksPassed } from '../tools/healthcheck';
import { bootHarnessWorld } from './server/harness-world';

/**
 * An NPC whose turn fails on every tick does not stop the world: on the live server's own timer the tick goes on, the
 * healthcheck sees it, and stops seeing it once the timer is stopped. A test still fails on such an error, whether it
 * steps the world by hand or only closes it.
 */
const breakAnNpc = (npcs: (Npc | null)[]): void => {
    const npc = npcs.find(Boolean)!;
    npc.paused = false;
    Object.defineProperty(npc, 'mayPause', { value: false });
    npc.tick = async () => {
        throw new Error('this one is broken');
    };
};
/** A player's place, so the world has someone to play the NPCs' turns for. */
const someone = { username: 'someone', position: { x: 3222, y: 3218, level: 0 }, tick: async () => {}, update: async () => {}, reset: async () => {}, logout: () => {} };

describe('an NPC that fails on every tick', () => {
    it('leaves a world on its own timer ticking, and the test hears of it when it closes', async () => {
        const harness = await bootHarnessWorld({ seed: 5, clock: 'realtime', admin: true });
        const { world } = harness;
        world.playerList[0] = someone as any;
        breakAnNpc(world.npcList.filter(npc => npc && Math.abs(npc.position.x - 3222) < 32 && Math.abs(npc.position.y - 3218) < 32));
        const before = world.currentTick;
        await new Promise(resolve => setTimeout(resolve, 3000));
        expect(world.currentTick).toBeGreaterThan(before + 1);
        world.playerList[0] = null as any;
        expect(await ticksPassed(harness.adminPort!, 5000)).toBeGreaterThan(0);

        (world as any).tickDriver.stop();
        await new Promise(resolve => setTimeout(resolve, 700));
        expect(await ticksPassed(harness.adminPort!, 2000)).toBe(0);
        await expect(harness.close()).rejects.toThrow('this one is broken');
    }, 240_000);

    it('fails the tick a test steps by hand', async () => {
        const harness = await bootHarnessWorld({ seed: 5 });
        const { world } = harness;
        world.playerList[0] = someone as any;
        breakAnNpc(world.npcList.filter(npc => npc && Math.abs(npc.position.x - 3222) < 32 && Math.abs(npc.position.y - 3218) < 32));
        const before = world.currentTick;
        await expect(harness.tickDriver!.advance(1)).rejects.toThrow('this one is broken');
        expect(world.currentTick).toBe(before + 1);
        world.playerList[0] = null as any;
        await harness.close();
    }, 240_000);
});
