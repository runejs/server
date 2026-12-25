import { ManualTickDriver } from './tick-driver';
import { World } from './world';

/** One player's error in the tick is theirs alone, and whoever steps the world by hand still hears of it. */
describe('a player whose turn or update fails', () => {
    const player = (username: string, fails?: 'tick' | 'update') => {
        const did: string[] = [];
        const step = (name: string) => async () => {
            if (name === fails) {
                throw new Error(`${username}'s ${name}`);
            }
            did.push(name);
        };
        return {
            username,
            did,
            position: { x: 3200, y: 3200, level: 0 },
            tick: step('tick'),
            update: step('update'),
            reset: step('reset'),
        };
    };

    it.each(['tick', 'update'] as const)('costs the others nothing (%s)', async fails => {
        const world = new World(new ManualTickDriver());
        const bad = player('bad', fails);
        const good = player('good');
        world.playerList[0] = bad as any;
        world.playerList[1] = good as any;
        const before = world.currentTick;

        await expect(world.worldTick()).rejects.toThrow(`bad's ${fails}`);

        expect(good.did).toEqual(['tick', 'update', 'reset']);
        expect(bad.did).toContain('reset');
        expect(world.currentTick).toBe(before + 1);
    });
});

/** An NPC raised in a player's turn is seen in that tick, and what it was seen doing is over with the tick. */
describe("an NPC raised in a player's turn", () => {
    it('is cleared with the others, once the players have seen it', async () => {
        const world = new World(new ManualTickDriver());
        const did: string[] = [];
        const npc = {
            key: 'rs:raised',
            position: { x: 3200, y: 3200, level: 0 },
            init: async () => undefined,
            enterMap: () => undefined,
            tick: async () => did.push('tick'),
            reset: async () => did.push('reset'),
        };
        let raised = false;
        world.playerList[0] = {
            username: 'raiser',
            position: { x: 3200, y: 3200, level: 0 },
            tick: async () => {
                if (!raised) {
                    raised = true;
                    await world.registerNpc(npc as any);
                }
            },
            update: async () => did.push('seen'),
            reset: async () => undefined,
        } as any;

        await world.worldTick();
        expect(did).toEqual(['seen', 'reset']);
        await world.worldTick();
        expect(did).toEqual(['seen', 'reset', 'tick', 'seen', 'reset']);
    });
});
