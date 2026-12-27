import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import * as transcribed from './journals-of-2007.json';

/**
 * Our journals held against both games' of today. RuneScape and Old School parted from the game of August 2007, and their wikis have the pages of
 * 34 and 13 of our quests (Transcript:<quest>/Journal). The json has every line of theirs that stands in ours, letter for letter: 240 and 73. What
 * is not in it they have in other words, for a quest rewritten since or a page only one of them has: plans/server/review/journals-of-2007.md.
 */
jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));

const letters = (text: string): string =>
    text
        .replace(/<[^<>]*>/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

/** What quests keep of their own, in as many ways as it takes for every page to be written at some stage. */
const KEPT = [
    {},
    { trail: 1, seenBelow: true, golem: 1, dave: 2 },
    { trail: 2, statuetteTaken: true, side: 'hazeel', golem: 2, dave: 3, badden: 3 },
    { trail: 3, seenBelow: true, golem: 3, dave: 3, badden: 3, reen: 3 },
    { side: 'hazeel', dave: 3, badden: 3, reen: 2, golem: 3 },
    { side: 'carnillean' },
];

const readBy = (progress: number | 'complete', holds: boolean, metadata: object): Player =>
    ({
        position: { x: 0, y: 0, level: 0 },
        savedMetadata: {},
        metadata: {},
        quests: [],
        inventory: { has: () => holds, amount: () => (holds ? 1 : 0), findIndex: () => (holds ? 0 : -1), findAll: () => [], items: [] },
        equipment: { has: () => holds, items: [] },
        bank: { has: () => holds, amount: () => (holds ? 1 : 0) },
        hasItemInInventory: () => holds,
        isItemEquipped: () => false,
        getQuestPoints: () => (holds ? 99 : 0),
        skills: new Proxy({ getLevel: () => (holds ? 99 : 1) } as object, {
            get: (skills, name) =>
                name in skills ? (skills as Record<PropertyKey, unknown>)[name] : { level: 1, levelForExp: holds ? 99 : 1 },
        }),
        getQuest: () => ({ progress, complete: progress === 'complete', metadata: { ...metadata } }),
    }) as unknown as Player;

const IN_THE_PLUGIN: Record<string, string> = {
    'cooks-assistant': './cooks-assistant-quest.plugin',
    'imp-catcher': './imp-catcher/imp-catcher.plugin',
    'witchs-potion': './witchs-potion/witchs-potion.plugin',
};
const journalOf = (quest: string): QuestJournalHandler => {
    if (IN_THE_PLUGIN[quest]) {
        return require(IN_THE_PLUGIN[quest]).default.quests[0].journalHandler;
    }
    const exported = Object.values(require(`./${quest}/journal`)) as object[];
    return exported.find(each => typeof each === 'object' && 'complete' in each) as QuestJournalHandler;
};

const written = async (quest: string): Promise<string> => {
    const pages: string[] = [];
    for (const [stage, page] of Object.entries(journalOf(quest))) {
        const progress = stage === 'complete' ? stage : Number(stage);
        for (const holds of [false, true]) {
            for (const kept of KEPT) {
                pages.push(typeof page === 'function' ? await page(readBy(progress, holds, kept)) : (page ?? ''));
            }
        }
    }
    return pages.map(letters).join('|');
};

describe('the quest journals', () => {
    const { default: _, ...quests } = transcribed as unknown as Record<string, Record<string, string[]>>;

    it.each(Object.entries(quests))('%s: has every line that a game of today still has of ours', async (quest, games) => {
        const ours = await written(quest);
        const lacking = Object.values(games)
            .flat()
            .filter(line => !ours.includes(letters(line)));
        expect(lacking).toEqual([]);
    });
});
