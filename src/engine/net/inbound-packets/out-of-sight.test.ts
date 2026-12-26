import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isOutOfSight } from './out-of-sight';

describe('a click on somebody', () => {
    const player = { position: new Position(3200, 3200, 0) } as Player;
    const isDropped = (dx: number, dy: number): boolean => isOutOfSight(player, new Position(3200 + dx, 3200 + dy, 0));

    it('counts from every corner of what the client draws, and a step beyond', () => {
        for (const far of [1, 15, 16]) {
            for (const [dx, dy] of [
                [far, 0],
                [0, -far],
                [far, far],
                [-far, far],
                [-far, -far],
            ]) {
                expect({ dx, dy, dropped: isDropped(dx, dy) }).toEqual({ dx, dy, dropped: false });
            }
        }
    });

    it('is dropped from farther off', () => {
        expect([isDropped(17, 0), isDropped(0, -17), isDropped(3, 17)]).toEqual([true, true, true]);
    });
});
