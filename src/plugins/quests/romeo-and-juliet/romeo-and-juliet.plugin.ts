import type { QuestVarps } from '@engine/config/quest-config';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToApothecary } from './apothecary';
import { talkToFatherLawrence } from './father-lawrence';
import { ROMEO_AND_JULIET_JOURNAL } from './journal';
import { talkToJuliet } from './juliet';
import { talkToDraul, talkToPhillipa } from './juliets-house';
import { talkToRomeo } from './romeo';
import { CADAVA_POTION, JULIETS, QUEST_ID, Stage } from './stages';

/**
 * The potion is for Juliet, not for drinking: the OSRS transcript's boxes, shown as 2009scape's CadavaPotionListener
 * shows them, beside the potion. Drinking it inside the Apothecary's (the transcript's own branch) is not built: there
 * too this box answers.
 */
const drinkCadavaPotion: itemInteractionActionHandler = ({ player }) => {
    dialogue(
        [player],
        [
            item => [
                CADAVA_POTION,
                `You dare not drink this outside of the apothecary's establishment. At least there the apothecary may be able to help you if you need assistance.`,
            ],
        ],
    );
};

const lookAtCadavaPotion: itemInteractionActionHandler = ({ player }) => {
    dialogue(
        [player],
        [
            item => [
                CADAVA_POTION,
                `This looks very colourful, but you remember what Father Lawrence told you about it, probably best not to drink it.`,
            ],
        ],
    );
};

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
            points: 5,
            journalHandler: ROMEO_AND_JULIET_JOURNAL,
            varps: julietVarps,
            onComplete: {
                // Quest points are the only reward in 2004scape and 2009scape; 2004scape's scroll shows the potion
                questCompleteWidget: {
                    rewardText: [],
                    itemId: gameId(CADAVA_POTION),
                    modelZoom: 250,
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks('rs:romeo', QUEST_ID, talkToRomeo),
        ...classicTalkHooks(JULIETS, QUEST_ID, talkToJuliet),
        ...classicTalkHooks('rs:father_lawrence', QUEST_ID, talkToFatherLawrence),
        ...classicTalkHooks('rs:apothecary', QUEST_ID, talkToApothecary),
        ...classicTalkHooks('rs:draul_leptoc', QUEST_ID, talkToDraul),
        ...classicTalkHooks('rs:phillipa', QUEST_ID, talkToPhillipa),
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
