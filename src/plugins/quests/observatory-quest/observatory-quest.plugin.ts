import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { ASSISTANT, talkToAssistant } from './assistant';
import {
    Chest,
    GATE,
    GUARD,
    Ladder,
    SACK,
    castsLens,
    climbs,
    climbsToCavern,
    findsAntipoison,
    findsKey,
    findsNothing,
    findsSpider,
    opensChest,
    opensGate,
    searchesSack,
    shutsChest,
    talkToGuard,
    unlocksGate,
} from './cavern';
import { DOME_PROFESSOR, TELESCOPE, givesRewards, looksThrough, talkInDome } from './dome';
import { GHOST, GRAVE, SPIRIT, readsGrave, talkToGhost, talkToSpirit } from './grave';
import { OBSERVATORY_JOURNAL } from './journal';
import { PROFESSOR, talkToProfessor } from './professor';
import { GLASS, KEEP_KEY, MOULD, QUEST_ID, observatoryVarps } from './stages';

const refs = (ids: number | number[]) => [ids].flat().map(id => `rs:object/${id}` as const);
const click = (
    ids: number | number[],
    options: string,
    handler: objectInteractionActionHandler,
    more: Pick<ObjectInteractionActionHook, 'scriptArriveDelay'> = {},
): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds: refs(ids),
    options,
    walkTo: true,
    handler,
    ...more,
});
/** Lost City's p_arrivedelay, at the ladders and at the lids of the chests alone. */
const ARRIVES = { scriptArriveDelay: true } as const;
const KINDS = Object.values(Chest);
/** What stands in the dome. */
const TELESCOPE_MODEL = 1174;
const LEAVES = [GATE.left, GATE.right];

export default {
    pluginId: 'rs:observatory_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 95,
            name: 'Observatory Quest',
            points: 2,
            journalHandler: OBSERVATORY_JOURNAL,
            varps: observatoryVarps,
            onComplete: {
                /**
                 * Old School's of 15 March 2013, and its telescope: turn, size and place are measured beside four pictures of it, of 2008 and 2013, 125 of 1,297
                 * pixels otherwise at the best (quest-observatory-quest.md, OQ-S). UNVERIFIED (MF-198): nobody has seen ours of 2006, and the jingle nobody has heard.
                 */
                questCompleteWidget: {
                    title: 'You have completed the Observatory Quest!',
                    rewardText: ['2,250 Crafting XP', 'A payment depending on', 'which constellation you', 'observed'],
                    modelId: TELESCOPE_MODEL,
                    modelZoom: 2300,
                    modelRotationX: 1830,
                    modelRotationY: 0,
                    modelDown: 19,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: givesRewards,
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(PROFESSOR, QUEST_ID, talkToProfessor),
        ...classicTalkHooks(ASSISTANT, QUEST_ID, talkToAssistant),
        ...classicTalkHooks(DOME_PROFESSOR, QUEST_ID, talkInDome),
        ...classicTalkHooks(SPIRIT, QUEST_ID, talkToSpirit),
        ...classicTalkHooks(GHOST, QUEST_ID, talkToGhost),
        ...classicTalkHooks(GUARD, QUEST_ID, talkToGuard),
        click(Ladder.toCavern, 'climb-down', climbsToCavern, ARRIVES),
        click([Ladder.toReception, Ladder.toDome], 'climb-up', climbs, ARRIVES),
        click(Ladder.fromDome, 'climb-down', climbs, ARRIVES),
        click(
            KINDS.map(({ shut }) => shut),
            'open',
            opensChest,
            ARRIVES,
        ),
        click(
            KINDS.map(({ open }) => open),
            'close',
            shutsChest,
            ARRIVES,
        ),
        click(Chest.spider.open, 'search', findsSpider),
        click(Chest.antipoison.open, 'search', findsAntipoison),
        click(Chest.empty.open, 'search', findsNothing),
        click(Chest.key.open, 'search', findsKey),
        click(LEAVES, 'open', opensGate),
        { type: 'item_on_object', objectIds: refs(LEAVES), itemIds: KEEP_KEY, walkTo: true, handler: unlocksGate },
        click(SACK, 'search', searchesSack),
        { type: 'item_on_item', items: [{ item1: MOULD, item2: GLASS }], handler: castsLens },
        click(TELESCOPE, 'use', looksThrough),
        click(GRAVE, 'read', readsGrave),
    ],
};
