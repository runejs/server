import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { Quest } from '@engine/world/actor/player/quest';
import { talkToApothecary } from './apothecary';
import { talkToFatherLawrence } from './father-lawrence';
import { ROMEO_AND_JULIET_JOURNAL } from './journal';
import { talkToJuliet } from './juliet';
import { talkToDraul, talkToPhillipa } from './juliets-house';
import { talkToRomeo } from './romeo';
import { CADAVA_POTION, QUEST_ID } from './stages';

/** 2009scape's CadavaPotionListener: the potion is for Juliet, not for drinking. */
const drinkCadavaPotion: itemInteractionActionHandler = ({ player }) => {
    dialogue([player], [item => [CADAVA_POTION, `You dare not drink.`]]);
};

const lookAtCadavaPotion: itemInteractionActionHandler = ({ player }) => {
    dialogue([player], [item => [CADAVA_POTION, `This looks very colourful.`]]);
};

export default {
    pluginId: 'rs:romeo_and_juliet_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 37,
            name: 'Romeo & Juliet',
            points: 5,
            journalHandler: ROMEO_AND_JULIET_JOURNAL,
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
        { type: 'npc_interaction', npcs: 'rs:romeo', options: 'talk-to', walkTo: true, handler: talkToRomeo },
        { type: 'npc_interaction', npcs: 'rs:juliet', options: 'talk-to', walkTo: true, handler: talkToJuliet },
        { type: 'npc_interaction', npcs: 'rs:father_lawrence', options: 'talk-to', walkTo: true, handler: talkToFatherLawrence },
        { type: 'npc_interaction', npcs: 'rs:apothecary', options: 'talk-to', walkTo: true, handler: talkToApothecary },
        { type: 'npc_interaction', npcs: 'rs:draul_leptoc', options: 'talk-to', walkTo: true, handler: talkToDraul },
        { type: 'npc_interaction', npcs: 'rs:phillipa', options: 'talk-to', walkTo: true, handler: talkToPhillipa },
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
