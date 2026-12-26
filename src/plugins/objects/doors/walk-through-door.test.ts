import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { stepThrough } from './walk-through-door';

/** A player as a step sees one, who has no step left to take in this tick unless told otherwise. */
const playerAt = (position: Position, stepOnto = jest.fn(() => false)) => {
    const jumpTo = jest.fn();
    return { player: { position, walkingQueue: { stepOnto }, jumpTo } as unknown as Player, stepOnto, jumpTo };
};

const DOOR = new Position(3123, 3243, 0);

describe('the step through a door', () => {
    it('is walked, and a player with no step left is put there', () => {
        const walking = playerAt(
            new Position(3123, 3242, 0),
            jest.fn(() => true),
        );
        stepThrough(walking.player, DOOR);
        expect(walking.stepOnto).toHaveBeenCalledWith(DOOR);
        expect(walking.jumpTo).not.toHaveBeenCalled();

        const spent = playerAt(new Position(3123, 3242, 0));
        stepThrough(spent.player, DOOR);
        expect(spent.jumpTo).toHaveBeenCalledWith(DOOR);
    });

    it.each([
        ['across the world', new Position(3222, 3218, 0)],
        ['to the floor above', new Position(3123, 3242, 1)],
    ])('is not taken by one who has been moved %s while the door held them', (_, elsewhere) => {
        const { player, stepOnto, jumpTo } = playerAt(elsewhere);
        stepThrough(player, DOOR);
        expect(stepOnto).not.toHaveBeenCalled();
        expect(jumpTo).not.toHaveBeenCalled();
    });
});
