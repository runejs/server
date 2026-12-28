import { Position } from '@engine/world/position';
import { depart } from '@plugins/combat/core/departure';
import { makesRoomAt, makesRoomFor } from './makes-room';

const mockAbout: { position: Position; goes?: Position }[] = [];
/** Whoever has been told to go stands there a tick later, and what else that tick brings. */
let mockNextTick: (() => void) | null = null;
let mockTicks = 0;
jest.mock('@engine/world', () => ({
    activeWorld: {
        findNearbyNpcs: () => mockAbout,
        findNearbyPlayers: () => [],
        ticks: () => {
            mockTicks++;
            mockAbout.forEach(npc => {
                npc.position = npc.goes ?? npc.position;
                npc.goes = undefined;
            });
            mockNextTick?.();
            mockNextTick = null;
            return Promise.resolve();
        },
    },
}));
jest.mock('@engine/world/actor/util', () => ({ isNpc: () => true, isPlayer: () => false }));
jest.mock('@plugins/skills/agility/obstacles', () => ({ walkOver: jest.fn() }));

const TILE = new Position(2607, 9669, 0);
/** One who takes no slanting step past somebody on a corner, as the engine has it. */
const npcAt = (x: number, y: number) => {
    const npc = {
        position: new Position(x, y, 0),
        goes: undefined as Position | undefined,
        pathfinding: {
            canStep: (from: Position, to: Position) =>
                from.x === to.x ||
                from.y === to.y ||
                !mockAbout.some(({ position: at }) => (at.x === from.x && at.y === to.y) || (at.x === to.x && at.y === from.y)),
            walkTo: (to: Position) => {
                npc.goes = to;
            },
        },
    };
    mockAbout.push(npc);
    return npc;
};
const where = (npc: { position: Position }) => [npc.position.x, npc.position.y];

describe('making room on a tile', () => {
    beforeEach(() => {
        mockAbout.length = 0;
        mockTicks = 0;
        mockNextTick = null;
    });
    const makesRoom = () => makesRoomAt(TILE, { instance: { instanceId: 'global' } } as never);

    it('takes no time when nobody is there', async () => {
        npcAt(2608, 9669);
        await makesRoom();
        expect(mockTicks).toBe(0);
    });

    it('sends nobody slantwise past another', async () => {
        const [first] = [npcAt(2607, 9669), npcAt(2607, 9670)];
        await makesRoom();
        expect([where(first), mockTicks]).toEqual([[2606, 9669], 1]);
    });

    it('is not over before the tile is free, though another comes there meanwhile', async () => {
        const [first, second] = [npcAt(2607, 9669), npcAt(2608, 9670)];
        mockNextTick = () => {
            second.position = TILE.copy();
        };
        await makesRoom();
        expect(mockAbout.filter(({ position }) => position.equals(TILE))).toEqual([]);
        expect([where(first), mockTicks]).toEqual([[2607, 9670], 2]);
    });

    it.each<[string, (player: { position: Position; inWorld: boolean }) => void, boolean]>([
        ['stays', () => undefined, true],
        ['is teleported away', player => (player.position = new Position(3222, 3218, 0)), false],
        ['leaves the world', player => (player.inWorld = false), false],
        // A tablet broken in the tick of Elkoy's last box: he led them all the same, and spoke on in Varrock
        ['begins a teleport', player => void depart(player as never), false],
    ])('says whether a player who %s meanwhile may be set there', async (_, happens, mayBe) => {
        npcAt(2607, 9669);
        const player = {
            instance: { instanceId: 'global' },
            position: new Position(2500, 3200, 0),
            inWorld: true,
            metadata: {},
            onLeave: () => undefined,
        };
        mockNextTick = () => happens(player);
        expect(await makesRoomFor(player as never, TILE)).toBe(mayBe);
        expect(mockTicks).toBe(1);
    });
});
