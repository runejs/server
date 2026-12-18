import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ArenaStage, arenaStageOf, inMageArena, mageArenaOf, setArenaStage } from './state';

describe('the Mage Arena', () => {
    it('is the ground inside its walls', () => {
        expect(inMageArena(new Position(3105, 3934, 0))).toBe(true);
        expect(inMageArena(new Position(3105, 3951, 0))).toBe(true);
        expect(inMageArena(new Position(3105, 3956, 0))).toBe(false);
        expect(inMageArena(new Position(3105, 3934, 1))).toBe(false);
        expect(inMageArena(new Position(3090, 3956, 0))).toBe(false);
    });

    it("keeps a player's stage in their save", () => {
        const player = { savedMetadata: {} } as unknown as Player;
        expect(arenaStageOf(player)).toBe(ArenaStage.NotStarted);
        setArenaStage(player, ArenaStage.Ogre);
        expect(JSON.parse(JSON.stringify(player.savedMetadata))).toEqual({ mageArena: { stage: ArenaStage.Ogre, casts: {} } });
        expect(mageArenaOf(player).stage).toBe(ArenaStage.Ogre);
    });
});
