// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_ID, type Trial, VOTES_NEEDED, fremennikName, isFremennik, takesOn, trialOf, trialsVarps, votesOf, wins } from './stages';

const playerAt = (progress: QuestKey) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: {} };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, to: QuestKey) => {
            quest.progress = to;
        },
    } as unknown as Player;
    return { player, quest };
};
const ALL: Trial[] = ['manni', 'olaf', 'sigmund', 'sigli', 'swensen', 'peer', 'thorvald'];

describe('the votes of the council', () => {
    it('gives one for each trial won, seven in all, in the variable the client reads', () => {
        const { player, quest } = playerAt(1);
        for (const [won, trial] of ALL.entries()) {
            expect(votesOf(player)).toBe(won);
            takesOn(player, trial);
            wins(player, trial);
        }
        expect(votesOf(player)).toBe(VOTES_NEEDED);
        expect(trialsVarps(quest as never, player)).toEqual([{ varp: 347, value: 8 }]);
    });

    it('gives none twice, and none for a trial nobody took on', () => {
        const { player } = playerAt(1);
        wins(player, 'olaf');
        expect(votesOf(player)).toBe(0);
        takesOn(player, 'olaf');
        wins(player, 'olaf');
        wins(player, 'olaf');
        takesOn(player, 'olaf');
        expect(trialOf(player, 'olaf')).toBe('won');
        expect(votesOf(player)).toBe(1);
    });

    it('counts none before the quest and none after it', () => {
        expect(votesOf(playerAt(0).player)).toBe(0);
        const { player, quest } = playerAt('complete');
        expect(isFremennik(player)).toBe(true);
        expect(votesOf(player)).toBe(0);
        expect(trialsVarps(quest as never, player)).toEqual([{ varp: 347, value: 10 }]);
    });
});

describe('the name given at the end', () => {
    it('stays what it was', () => {
        const { player } = playerAt('complete');
        const name = fremennikName(player);
        expect(name).toMatch(/^[A-Z][a-z]{4,7}$/);
        expect([fremennikName(player), fremennikName(player)]).toEqual([name, name]);
    });
});
