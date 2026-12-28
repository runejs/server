// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import { SPINDLES, WRONG_SPINDLES, fitsCog, guardsTheCogs } from './cogs';
import { CLOCK_JOURNAL } from './journal';
import { COGS, type Cog, QUEST_ID, Stage, type TowerState, clockVarps, cogItem, stageOf } from './stages';

const playerWith = (progress: QuestKey, state: Partial<TowerState> = {}, carried: string[] = []) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...state } };
    const told: string[] = [];
    const pack = [...carried];
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
        inventory: { has: (key: string) => pack.includes(key) },
        removeFirstItem: (key: string) => {
            const slot = pack.indexOf(key);
            if (slot !== -1) {
                pack.splice(slot, 1);
            }
            return slot;
        },
        sendMessage: (line: string) => told.push(line),
    } as unknown as Player;
    return { player, quest, told, pack };
};

describe('Clock Tower', () => {
    it("holds Lost City's varp 10: the stage in its low bits, and the poisoned rats in the fifth", () => {
        const at = (progress: QuestKey, ratsPoisoned: boolean) => {
            const { player, quest } = playerWith(progress, { ratsPoisoned });
            return clockVarps(quest as never, player);
        };
        expect([at(Stage.placedOne, false), at(Stage.placedOne, true), at('complete', true)]).toEqual([
            [{ varp: 10, value: 2 }],
            [{ varp: 10, value: 18 }],
            [{ varp: 10, value: 24 }],
        ]);
    });

    it('has a page of the journal for every stage, and strikes out each cog that is placed', () => {
        const pages = CLOCK_JOURNAL as Record<string, string | ((player: Player) => string)>;
        const stages = [...Object.values(Stage), 'complete' as const];
        expect(Object.keys(pages)).toHaveLength(stages.length);
        const page = (stage: QuestKey, placed: Cog[]): string => {
            const text = pages[stage];
            return typeof text === 'string' ? text : text(playerWith(stage, { placed }).player);
        };
        for (const stage of stages) {
            expect(page(stage, [])).toMatch(/\w/);
        }
        const two = page(Stage.placedTwo, ['red', 'blue']).split('\n').slice(-4);
        expect(two.map(line => line.startsWith('<str>I have successfully placed'))).toEqual([true, false, false, true]);
    });

    const picksUp = (cog: Cog, ...who: Parameters<typeof playerWith>) =>
        guardsTheCogs(playerWith(...who).player, gameId(cogItem(cog)), {} as WorldItem);

    it('leaves the cogs to whoever is on the quest, one at a time', () => {
        for (const cog of COGS) {
            expect(picksUp(cog, Stage.notStarted)).toEqual(['You must speak to Brother Kojo to begin this quest.']);
            expect(picksUp(cog, 'complete')).toEqual(['You have already completed this quest.']);
            expect(picksUp(cog, Stage.looksForCogs, { isCooled: true }, ['rs:white_cog'])).toEqual([
                'The cogs are too heavy to carry more than one at a time.',
            ]);
            expect(picksUp(cog, Stage.looksForCogs, { isCooled: true })).toBeUndefined();
        }
        expect(guardsTheCogs(playerWith(Stage.notStarted).player, gameId('rs:logs'), {} as WorldItem)).toBeUndefined();
    });

    const puts = (cog: Cog, objectId: number, ...who: Parameters<typeof playerWith>) => {
        const { player, told, pack, quest } = playerWith(...who);
        fitsCog({ player, item: { itemId: gameId(cogItem(cog)), amount: 1 }, object: { objectId } } as never);
        return { told, pack, placed: quest.metadata.placed, stage: stageOf(player) };
    };

    it('takes each cog on its own spindle alone, whatever the order', () => {
        for (const cog of COGS) {
            const carried = [cogItem(cog)];
            expect(puts(cog, SPINDLES[cog], Stage.looksForCogs, {}, carried)).toEqual({
                told: ['The cog fits perfectly.'],
                pack: [],
                placed: [cog],
                stage: Stage.placedOne,
            });
            const others = [...Object.values(SPINDLES).filter(id => id !== SPINDLES[cog]), ...WRONG_SPINDLES];
            for (const id of others) {
                expect(puts(cog, id, Stage.looksForCogs, {}, carried)).toMatchObject({
                    told: ["The cog doesn't seem to fit."],
                    pack: carried,
                    stage: Stage.looksForCogs,
                });
            }
        }
    });

    it('takes no second cog of a colour', () => {
        expect(puts('red', SPINDLES.red, Stage.placedOne, { placed: ['red'] }, ['rs:red_cog'])).toMatchObject({
            told: ['You have already placed a cog here.'],
            pack: ['rs:red_cog'],
            stage: Stage.placedOne,
        });
    });
});
