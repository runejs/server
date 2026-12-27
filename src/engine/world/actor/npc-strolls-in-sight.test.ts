import { Position } from '../position';
import { Npc } from './npc';

const mockPlayer = { x: 3200, y: 3200 };
jest.mock('@engine/util/rng', () => ({ random: () => 0, randomBetween: (least: number) => least }));
jest.mock('@engine/world', () => ({
    activeWorld: {
        globalInstance: { instanceId: 'global' },
        findNearbyPlayers: ({ x, y }: Position, side: number) =>
            Math.max(Math.abs(x - mockPlayer.x), Math.abs(y - mockPlayer.y)) <= Math.floor(side / 2) ? [{}] : [],
    },
}));

/** One of the map's own, who would set off this very tick, and what his walking queue is given. */
const strollerAt = (x: number, y: number) => {
    const add = jest.fn();
    const at = new Position(x, y, 0);
    const own = {
        position: at,
        initialPosition: at,
        movementRadius: 5,
        instance: { instanceId: 'global' },
        interaction: { active: false },
        minded: false,
        canMove: () => true,
        pathfinding: { naiveStep: () => new Position(x - 1, y, 0) },
        walkingQueue: { add, clear: jest.fn() },
        wanderTo: null,
        wanderLastAt: null,
        wanderIdleTicks: 0,
        setsOff: false,
        sent: false,
    };
    const npc = Object.create(
        Npc.prototype,
        Object.fromEntries(Object.entries(own).map(([name, value]) => [name, { value, writable: true }])),
    ) as Npc;
    return { npc, add };
};

describe('an NPC of the open world', () => {
    it.each([
        ['beside the player', 1, true],
        ['at the edge of what a client shows', 15, true],
        ['a little out of sight, so as to be spread already', 24, true],
        ['where nobody comes to see', 25, false],
    ])('strolls %s or stands still', (_, tiles, strolls) => {
        const { npc, add } = strollerAt(3200 + tiles, 3200);
        npc.moveSomewhere();
        expect(add).toHaveBeenCalledTimes(strolls ? 1 : 0);
    });
});
