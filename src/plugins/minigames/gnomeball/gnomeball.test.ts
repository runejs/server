import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { statRandomOdds } from '@engine/world/skill-util/stat-random';
import * as npcRegistry from '../../../../data/config/npc-registry.json';
import { BALLERS, BALLERS_WITH_BALL, WINGER, WINGER_WITH_BALL } from './gnomes';
import { gameOf, isOnPitch } from './pitch';

const npcs = new Set(JSON.stringify(npcRegistry).match(/rs:[a-z0-9_:]+/g));

describe('gnomeball', () => {
    it('is played inside the fence, from the gate to the goal', () => {
        const at = (x: number, y: number) => isOnPitch(new Position(x, y, 0));
        expect([at(2382, 3488), at(2383, 3488), at(2384, 3488), at(2407, 3488), at(2408, 3488)]).toEqual([false, true, true, true, false]);
        expect([at(2383, 3486), at(2396, 3483), at(2396, 3484), at(2390, 3481), at(2390, 3480)]).toEqual([false, false, true, true, false]);
        expect(isOnPitch(new Position(2390, 3488, 1))).toBe(false);
    });

    it('has gnomes in three colours, with and without the ball', () => {
        expect([...BALLERS, ...BALLERS_WITH_BALL, WINGER, WINGER_WITH_BALL].filter(key => !npcs.has(key))).toEqual([]);
        expect(BALLERS_WITH_BALL).toEqual(['rs:gnome_baller:622', 'rs:gnome_baller:626', 'rs:gnome_baller:630']);
    });

    // "Tackling is always 12% at level 1 Agility, rising to 78% or 86% at level 99" (Mod Ash, 22 June 2024)
    it('has the odds of a tackle', () => {
        const chance = (level: number, high: number) => Math.floor((100 * statRandomOdds(level, 30, high)) / 256);
        expect([chance(1, 200), chance(99, 200), chance(99, 220)]).toEqual([12, 78, 86]);
    });

    it("keeps a player's part in the game with them", () => {
        const player = { savedMetadata: {} } as unknown as Player;
        gameOf(player).score = 3;
        expect(player.savedMetadata.gnomeball).toEqual({ score: 3 });
    });
});
