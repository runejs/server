import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { comesIn } from './comes-in';

const world = { spawnNpc: jest.fn(), globalInstance: { players: new Map() } };
jest.mock('@engine/world', () => ({
    get activeWorld() {
        return world;
    },
}));

describe('a monster on its way into a cave', () => {
    const at = new Position(2398, 5086, 0);
    const cave = () => ({ players: new Map([['player', {}]]) }) as unknown as WorldInstance;
    const npc = { despawn: jest.fn() };

    beforeEach(() => {
        npc.despawn.mockReset();
        world.spawnNpc.mockReset().mockResolvedValue(npc);
    });

    it('comes to the player who is in it', async () => {
        expect(await comesIn('rs:tz_kih', at, cave())).toBe(npc);
        expect(npc.despawn).not.toHaveBeenCalled();
    });

    it('is sent off again if they left before it was there', async () => {
        const instance = cave();
        world.spawnNpc.mockImplementation(async () => {
            instance.players.clear();
            return npc;
        });
        expect(await comesIn('rs:tz_kih', at, instance)).toBeNull();
        expect(npc.despawn).toHaveBeenCalledTimes(1);
    });

    it('stays in the pit, which is the world itself, whoever is in it', async () => {
        expect(await comesIn('rs:tz_kih', at, world.globalInstance as unknown as WorldInstance)).toBe(npc);
    });
});
