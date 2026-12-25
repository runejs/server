import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { holdAtHisTable } from './imp-catcher.plugin';

describe('Mizgog at his table', () => {
    it('stays there until the last of the players he is there for has seen it through', () => {
        const mizgog = {
            position: new Position(3105, 3160, 2),
            haltRandomMovement: jest.fn(),
            teleport: jest.fn(),
            resumeWandering: jest.fn(),
        };
        const first = holdAtHisTable(mizgog as unknown as Npc);
        const second = holdAtHisTable(mizgog as unknown as Npc);
        expect(mizgog.teleport.mock.calls[0][0]).toMatchObject({ x: 3103, y: 3163, level: 2 });
        first();
        expect(mizgog.resumeWandering).not.toHaveBeenCalled();
        second();
        expect(mizgog.resumeWandering).toHaveBeenCalledTimes(1);
    });
});
