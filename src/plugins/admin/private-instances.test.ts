import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { PrivateInstances, radiusChunksFor } from './private-instances';

jest.mock('@engine/world/arena', () => ({ openArena: jest.fn() }));

/** An arena as openArena would open it, whose close runs its listeners as the real one does. */
const fakeArena = (id: string) => {
    const listeners: Array<(reason: string) => void> = [];
    const arena = {
        instance: { instanceId: id },
        bounds: { x: 3200, y: 3200, w: 24, h: 24, level: 0 },
        onClose: (listener: (reason: string) => void) => listeners.push(listener),
        close: jest.fn(() => listeners.forEach(listener => listener('closed'))),
        leave: (reason: string) => listeners.forEach(listener => listener(reason)),
    };
    return arena;
};

describe('private instances for live tests', () => {
    describe('the size of a copy', () => {
        it('reaches one chunk past the middle by default: a 24-tile square', () => {
            expect(radiusChunksFor()).toBe(1);
        });

        it('takes chunks as given', () => {
            expect(radiusChunksFor({ chunks: 0 })).toBe(0);
            expect(radiusChunksFor({ chunks: 3 })).toBe(3);
        });

        it('covers at least the tiles asked for, in whole chunks round the middle one', () => {
            expect(radiusChunksFor({ width: 8, height: 8 })).toBe(0);
            expect(radiusChunksFor({ width: 9 })).toBe(1);
            expect(radiusChunksFor({ width: 24, height: 10 })).toBe(1);
            expect(radiusChunksFor({ height: 25 })).toBe(2);
        });

        it('refuses a size that makes no copy', () => {
            expect(() => radiusChunksFor({ chunks: -1 })).toThrow();
            expect(() => radiusChunksFor({ width: 0 })).toThrow();
        });
    });

    describe('the open copies', () => {
        const player = { username: 'tester' } as Player;
        let instances: PrivateInstances;

        beforeEach(() => {
            instances = new PrivateInstances();
            (openArena as jest.Mock).mockReset();
        });

        it('opens a copy around the tile for the player, and answers its id, owner and bounds', () => {
            (openArena as jest.Mock).mockReturnValue(fakeArena('arena:tester:1'));
            const around = new Position(3210, 3210, 0);

            const created = instances.create(player, around, { chunks: 2 });

            expect(openArena).toHaveBeenCalledWith(player, { around, radiusChunks: 2 });
            expect(created).toEqual({ id: 'arena:tester:1', owner: 'tester', bounds: { x: 3200, y: 3200, w: 24, h: 24, level: 0 } });
            expect(instances.list().map(view => view.id)).toEqual(['arena:tester:1']);
        });

        it('closes a copy by id, and forgets it', () => {
            const arena = fakeArena('arena:tester:1');
            (openArena as jest.Mock).mockReturnValue(arena);
            instances.create(player, new Position(3210, 3210, 0));

            expect(instances.close('arena:tester:1')).toEqual({ closed: 'arena:tester:1' });
            expect(arena.close).toHaveBeenCalled();
            expect(instances.list()).toEqual([]);
        });

        it('forgets a copy that closed itself, its owner gone, and refuses to close it again', () => {
            const arena = fakeArena('arena:tester:1');
            (openArena as jest.Mock).mockReturnValue(arena);
            instances.create(player, new Position(3210, 3210, 0));

            arena.leave('logout');

            expect(instances.list()).toEqual([]);
            expect(() => instances.close('arena:tester:1')).toThrow('No open instance arena:tester:1');
        });
    });
});
