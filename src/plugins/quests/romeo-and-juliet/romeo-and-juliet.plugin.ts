import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { QuestVarps } from '@engine/config/quest-config';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToApothecary } from './apothecary';
import { inTalk, looksForSomebody } from './approach';
import { drinkCadavaPotion, lookAtCadavaPotion } from './cadava-potion';
import { talkToFatherLawrence } from './father-lawrence';
import { ROMEO_AND_JULIET_JOURNAL } from './journal';
import { talkToJuliet } from './juliet';
import { talkToDraul, talkToPhillipa } from './juliets-house';
import { messageOnRomeo, talkToRomeo } from './romeo';
import { CADAVA_POTION, JULIETS, MESSAGE, QUEST_ID, Stage } from './stages';

/**
 * The 2006 world's Juliet is 3323, shown as Juliet (637) or not at all by varbit 1838 (0 and 2 show her, 1 hides
 * her): gone from her house while she lies in the crypt for this player, as 2009scape's JulietNPC hides her between
 * the potion and the end. The world's older Juliet (637 itself) does not look at the varbit.
 */
const julietVarps: QuestVarps = quest => [{ varbit: 1838, value: !quest.complete && quest.progress === Stage.julietCrypt ? 1 : 0 }];

export default {
    pluginId: 'rs:romeo_and_juliet_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 37,
            name: 'Romeo & Juliet',
            // aY_iTO5mqSo (26 February 2013), 0:04, with "&" in the list beside it
            journalTitle: 'Romeo and Juliet',
            points: 5,
            journalHandler: ROMEO_AND_JULIET_JOURNAL,
            varps: julietVarps,
            onComplete: {
                // Quest points are the only reward in 2004scape and 2009scape; 2004scape's scroll shows the potion
                questCompleteWidget: {
                    rewardText: [],
                    itemId: gameId(CADAVA_POTION),
                    modelZoom: 200,
                    jingle: 'rs:quest_complete_3',
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks('rs:romeo', QUEST_ID, inTalk(talkToRomeo)),
        { type: 'npc_init', npcs: 'rs:romeo', handler: looksForSomebody },
        ...classicTalkHooks(JULIETS, QUEST_ID, talkToJuliet),
        ...classicTalkHooks('rs:father_lawrence', QUEST_ID, talkToFatherLawrence),
        ...classicTalkHooks('rs:apothecary', QUEST_ID, talkToApothecary),
        ...classicTalkHooks('rs:draul_leptoc', QUEST_ID, talkToDraul),
        ...classicTalkHooks('rs:phillipa', QUEST_ID, talkToPhillipa),
        { type: 'item_on_npc', npcs: 'rs:romeo', itemIds: gameId(MESSAGE), walkTo: true, handler: inTalk(messageOnRomeo) },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: CADAVA_POTION,
            options: 'drink',
            handler: drinkCadavaPotion,
            cancelOtherActions: false,
        },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: CADAVA_POTION,
            options: 'look-at',
            handler: lookAtCadavaPotion,
            cancelOtherActions: false,
        },
    ],
};
