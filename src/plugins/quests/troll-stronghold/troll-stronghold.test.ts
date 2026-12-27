// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { TROLL_STRONGHOLD_JOURNAL } from './journal';
import {
    BEAT_DAD,
    KNOWS_THE_BACK,
    PRISON_KEY,
    QUEST_ID,
    Stage,
    begins,
    comesTo,
    hasMark,
    marks,
    stageOf,
    trollStrongholdVarps,
} from './stages';

const playerAt = (progress: QuestKey, { saved = {}, metadata = {}, holds = [] as string[] } = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...metadata } as Record<string, unknown> };
    const player = {
        quests: [quest],
        savedMetadata: { ...saved } as Record<string, unknown>,
        getQuest: () => quest,
        sendQuestVarps: () => undefined,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
            quest.complete = quest.complete || stage === 'complete';
        },
        inventory: { has: (key: string) => holds.includes(key) },
        hasItemOnPerson: (key: string) => holds.includes(key),
    } as unknown as Player;
    return { player, quest };
};
const pageOf = (progress: QuestKey, more: Parameters<typeof playerAt>[1] = {}): string => {
    const page = TROLL_STRONGHOLD_JOURNAL[progress]!;
    return typeof page === 'function' ? (page(playerAt(progress, more).player) as string) : page;
};

describe('Troll Stronghold', () => {
    it("holds Lost City's varp 317, and its marks in the bits our cache has for them", () => {
        const { player, quest } = playerAt(Stage.enteredPrison, {
            saved: { [KNOWS_THE_BACK]: true },
            metadata: { enteredStronghold: true },
        });
        expect(trollStrongholdVarps(quest as never, player)).toEqual([
            { varp: 317, value: 30 },
            { varbit: 0, value: 0 },
            { varbit: 1, value: 1 },
            { varbit: 2, value: 1 },
            { varbit: 3, value: 0 },
            { varbit: 4, value: 0 },
        ]);
    });

    it('begins past Dad for whoever beat him before: he fights nobody twice', () => {
        for (const [saved, stage] of [
            [{}, Stage.started],
            [{ [BEAT_DAD]: true }, Stage.beatDad],
        ] as const) {
            const { player } = playerAt(Stage.notStarted, { saved });
            begins(player);
            expect(stageOf(player)).toBe(stage);
        }
    });

    it('goes on only, and not for whoever has not begun it', () => {
        const { player } = playerAt(Stage.notStarted);
        comesTo(player, Stage.beatDad);
        expect(stageOf(player)).toBe(Stage.notStarted);
        begins(player);
        comesTo(player, Stage.enteredPrison);
        comesTo(player, Stage.beatDad);
        expect(stageOf(player)).toBe(Stage.enteredPrison);
        marks(player, 'freedEadgar');
        expect([hasMark(player, 'freedEadgar'), hasMark(player, 'wasToldByDad')]).toEqual([true, false]);
    });

    it('has a page of the journal for every stage, whatever else has been done', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            for (const metadata of [{}, { freedEadgar: true, enteredStronghold: true, wasToldByDad: true }]) {
                for (const holds of [[], [PRISON_KEY, 'rs:climbing_boots']]) {
                    const page = pageOf(stage, { metadata, holds });
                    expect(page).toMatch(/\w/);
                    expect(page).not.toMatch(/undefined|\[object/);
                }
            }
        }
        expect(pageOf(Stage.beatDad, { holds: [PRISON_KEY] })).toContain('I have the prison key.');
        expect(pageOf(Stage.freedGodric)).toContain("I've rescued Godric.");
        expect(pageOf('complete', { metadata: { freedEadgar: true } })).toContain("I've rescued Godric and Mad Eadgar.");
    });
});
