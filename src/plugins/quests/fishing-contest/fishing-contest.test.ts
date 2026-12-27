// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { CONTEST_JOURNAL } from './journal';
import { type ContestState, QUEST_ID, Stage, competes, contestVarps } from './stages';
import { standsForSome } from './stranger';

const playerAt = (progress: QuestKey, state: Partial<ContestState> = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: state };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        personalInstance: { instanceId: 'their own' },
        skills: { fishing: { levelForExp: 9 } },
    } as unknown as Player;
    return { player, quest };
};

describe('Fishing Contest', () => {
    it("holds Jagex's varp 11, and in varp 12 the garlic, the fee and the stranger gone", () => {
        const at = (progress: QuestKey, state?: Partial<ContestState>) => {
            const { player, quest } = playerAt(progress, state);
            return contestVarps(quest as never, player).map(each => each.value);
        };
        expect(at(Stage.hasPass)).toEqual([1, 0]);
        expect(at(Stage.fishesByWillow, { paid: true })).toEqual([2, 4]);
        // As recorded of everybody who has done it, but for a later quest's bit (OSRS 1694): 80 is 16 and that
        expect(at('complete', { strangerGone: true })).toEqual([5, 16]);
        expect(at(Stage.fishesByPipes, { paid: true, garlicInPipe: true, strangerGone: true })).toEqual([3, 21]);
    });

    it('is on between the place that is given and the prize', () => {
        const stages = [...Object.values(Stage), 'complete' as const];
        expect(stages.filter(stage => competes(playerAt(stage).player))).toEqual([Stage.fishesByWillow, Stage.fishesByPipes]);
    });

    it('has the stranger in one place for each player, and in the other for nobody who sees him there', () => {
        const strangerAt = (x: number, y: number) => {
            const npc = { initialPosition: new Position(x, y, 0), instanceId: 'the world', seenBy: null } as unknown as Npc;
            standsForSome({ npc });
            return npc;
        };
        const [byPipes, byWillow] = [strangerAt(2637, 3440), strangerAt(2631, 3435)];
        const seen = (state: Partial<ContestState>) => {
            const { player } = playerAt(Stage.fishesByWillow, state);
            return [byPipes, byWillow].map(npc => npc.seenBy!(player));
        };
        expect(seen({})).toEqual([true, false]);
        expect(seen({ strangerGone: true })).toEqual([false, true]);
    });

    it('has a page of the journal for every stage', () => {
        const pages = CONTEST_JOURNAL as Record<string, string | ((player: Player) => string)>;
        const stages = [...Object.values(Stage), 'complete' as const];
        expect(Object.keys(pages)).toHaveLength(stages.length);
        for (const stage of stages) {
            const text = pages[stage];
            expect(typeof text === 'string' ? text : text(playerAt(stage).player)).toMatch(/\w/);
        }
    });
});
