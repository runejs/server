import { PlayerQuest } from '@engine/config/quest-config';
import { questMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import { isBoundForCrandor, isFriendOfAlKharid, paysFareToKaramja, worksAtThePlantation } from './f2p-quest-states';

jest.mock('@engine/plugins/loader', () => ({ questMap: {} }));

/** The quests the server has built, as the loader keeps them. */
const built = questMap as unknown as { [questId: string]: object };

const at = (questId: string, progress: number | 'complete'): PlayerQuest => {
    const quest = new PlayerQuest(questId);
    quest.progress = progress;
    quest.complete = progress === 'complete';
    return quest;
};

const playerWith = (...quests: PlayerQuest[]): Player => ({ quests }) as unknown as Player;

describe('the quest states free-to-play travel reads', () => {
    afterEach(() => {
        for (const id of Object.keys(built)) {
            delete built[id];
        }
    });

    describe('before the quests are built', () => {
        it('has no one a friend of Al-Kharid, at the plantation or bound for Crandor, whatever their save says', () => {
            const player = playerWith(at('rs:prince_ali_rescue', 'complete'), at('rs:pirates_treasure', 5), at('rs:dragon_slayer', 3));
            expect(isFriendOfAlKharid(player)).toBe(false);
            expect(worksAtThePlantation(player)).toBe(false);
            expect(isBoundForCrandor(player)).toBe(false);
            expect(paysFareToKaramja(player)).toBe(false);
        });
    });

    describe('once built', () => {
        beforeEach(() => {
            built['rs:prince_ali_rescue'] = {};
            built['rs:pirates_treasure'] = {};
            built['rs:dragon_slayer'] = {};
        });

        it('makes a friend of Al-Kharid of one who saved Prince Ali (stage 100) or finished the quest', () => {
            expect(isFriendOfAlKharid(playerWith())).toBe(false);
            expect(isFriendOfAlKharid(playerWith(at('rs:prince_ali_rescue', 99)))).toBe(false);
            expect(isFriendOfAlKharid(playerWith(at('rs:prince_ali_rescue', 100)))).toBe(true);
            expect(isFriendOfAlKharid(playerWith(at('rs:prince_ali_rescue', 'complete')))).toBe(true);
        });

        it('knows at the plantation one who gave Redbeard Frank his rum (stage 2)', () => {
            expect(worksAtThePlantation(playerWith(at('rs:pirates_treasure', 1)))).toBe(false);
            expect(worksAtThePlantation(playerWith(at('rs:pirates_treasure', 2)))).toBe(true);
            expect(worksAtThePlantation(playerWith(at('rs:pirates_treasure', 'complete')))).toBe(true);
        });

        it("lets Pay-fare to and from Karamja only one who finished Pirate's Treasure", () => {
            expect(paysFareToKaramja(playerWith())).toBe(false);
            expect(paysFareToKaramja(playerWith(at('rs:pirates_treasure', 2)))).toBe(false);
            expect(paysFareToKaramja(playerWith(at('rs:pirates_treasure', 'complete')))).toBe(true);
        });

        it('has one bound for Crandor from speaking to Oziach (stage 2) until the dragon is slain (stage 10)', () => {
            expect(isBoundForCrandor(playerWith(at('rs:dragon_slayer', 1)))).toBe(false);
            expect(isBoundForCrandor(playerWith(at('rs:dragon_slayer', 2)))).toBe(true);
            expect(isBoundForCrandor(playerWith(at('rs:dragon_slayer', 9)))).toBe(true);
            expect(isBoundForCrandor(playerWith(at('rs:dragon_slayer', 10)))).toBe(false);
            expect(isBoundForCrandor(playerWith(at('rs:dragon_slayer', 'complete')))).toBe(false);
        });
    });
});
