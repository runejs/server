import type { Player } from '@engine/world/actor/player/player';
import { GAMES } from './games';
import { rankOf, settle, stakeOf } from './ranks';

const somebody = (rank?: number) =>
    ({
        savedMetadata: rank === undefined ? {} : { boardGameRanks: { runelink: rank } },
        outgoingPackets: { updateClientConfig: jest.fn() },
    }) as unknown as Player;

describe('the ranks of the Games Room', () => {
    it('begin at a thousand', () => {
        expect(rankOf(somebody(), GAMES.runelink)).toBe(1000);
    });

    it.each([
        // "a lot" for the higher who loses, "very little" for the lower
        ['two alike', 1000, 1000, 50],
        ['the higher', 1800, 1000, 100],
        ['the higher, a little', 1160, 1000, 60],
        ['the lower', 1000, 1160, 40],
        ['the far lower', 1000, 3000, 1],
        ['the far higher', 9000, 1000, 100],
    ])('have %s stake as they should: loser %i, winner %i', (_, loser, winner, stake) => {
        expect(stakeOf(loser, winner)).toBe(stake);
    });

    it('move the stake from the one to the other, and stay within their bounds', () => {
        const [winner, loser] = [somebody(), somebody()];
        expect(settle(GAMES.runelink, winner, loser)).toBe(50);
        expect([rankOf(winner, GAMES.runelink), rankOf(loser, GAMES.runelink)]).toEqual([1050, 950]);
        expect(rankOf(winner, GAMES.draughts)).toBe(1000);
        const [top, low] = [somebody(60_000), somebody(20)];
        settle(GAMES.runelink, top, low);
        expect([rankOf(top, GAMES.runelink), rankOf(low, GAMES.runelink)]).toEqual([60_000, 19]);
        const [other, last] = [somebody(1), somebody(1)];
        settle(GAMES.runelink, other, last);
        expect(rankOf(last, GAMES.runelink)).toBe(1);
    });
});
