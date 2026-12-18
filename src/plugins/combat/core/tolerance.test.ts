import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { TOLERANCE_TICKS, isTolerated, noteTolerance } from './tolerance';

/**
 * Tolerance regions, as the OSRS wiki describes them: ten minutes within ten tiles of where the regions were set and
 * the NPCs there are used to the player; stepping out of both starts the ten minutes over.
 */
describe('aggression tolerance', () => {
    const playerAt = (x: number, y: number) => {
        const player = { position: new Position(x, y, 0), tickQueue: { currentTick: 0 } };
        return {
            player: player as unknown as Player,
            moveTo: (toX: number, toY: number) => {
                player.position = new Position(toX, toY, 0);
                noteTolerance(player as unknown as Player);
            },
            wait: (ticks: number) => {
                player.tickQueue.currentTick += ticks;
            },
        };
    };

    it('comes after ten minutes in the area, and not before', () => {
        const { player, wait } = playerAt(3200, 3200);
        noteTolerance(player);
        wait(TOLERANCE_TICKS - 1);
        expect(isTolerated(player)).toBe(false);
        wait(1);
        expect(isTolerated(player)).toBe(true);
    });

    it('holds while the player stays within ten tiles of where the regions were set', () => {
        const { player, moveTo, wait } = playerAt(3200, 3200);
        noteTolerance(player);
        wait(TOLERANCE_TICKS);
        moveTo(3210, 3190);
        expect(isTolerated(player)).toBe(true);
    });

    it('starts over when the player steps out of both regions, and keeps the old one as the second', () => {
        const { player, moveTo, wait } = playerAt(3200, 3200);
        noteTolerance(player);
        wait(TOLERANCE_TICKS);
        moveTo(3211, 3200);
        expect(isTolerated(player)).toBe(false);
        // Back within the old region, now the second: the ten minutes run from the step out
        moveTo(3205, 3200);
        wait(TOLERANCE_TICKS - 1);
        expect(isTolerated(player)).toBe(false);
        wait(1);
        expect(isTolerated(player)).toBe(true);
    });

    it('starts over on another floor', () => {
        const { player, wait } = playerAt(3200, 3200);
        noteTolerance(player);
        wait(TOLERANCE_TICKS);
        (player as unknown as { position: Position }).position = new Position(3200, 3200, 1);
        expect(isTolerated(player)).toBe(false);
    });
});
