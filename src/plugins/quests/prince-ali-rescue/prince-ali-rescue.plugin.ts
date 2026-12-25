import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { dyeWig } from './disguise';
import { payReward, talkToHassan } from './hassan';
import { keyOnPrisonDoor, openPrisonDoor } from './jail-door';
import { beerOnJoe, talkToJailGuard, talkToJoe } from './joe';
import { PRINCE_ALI_RESCUE_JOURNAL } from './journal';
import { ropeOnKeli, talkToKeli } from './keli';
import { talkToLeela } from './leela';
import { talkToNed } from './ned';
import { itemOnOsman, talkToOsman } from './osman';
import { disguiseOnPrince, talkToPrince } from './prince';
import {
    BEER,
    BLONDE_WIG,
    BRONZE_BAR,
    BRONZE_KEY,
    COINS,
    HASSAN,
    JAIL_GUARD,
    JOE,
    KEY_PRINT,
    LADY_KELI,
    LEELA,
    NED,
    OSMAN,
    PASTE,
    PINK_SKIRT,
    PLAIN_WIG,
    PRINCE_ALI,
    QUEST_ID,
    ROPE,
    YELLOW_DYE,
} from './stages';

export default {
    pluginId: 'rs:prince_ali_rescue_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 36,
            name: 'Prince Ali Rescue',
            points: 3,
            journalHandler: PRINCE_ALI_RESCUE_JOURNAL,
            onComplete: {
                // Coins; the reward line is on film too (AYgahiNzRkw, 18 February 2007)
                questCompleteWidget: {
                    rewardText: ['700 coins'],
                    itemId: gameId(COINS),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_2',
                },
                giveRewards: payReward,
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(HASSAN, QUEST_ID, talkToHassan),
        ...classicTalkHooks(OSMAN, QUEST_ID, talkToOsman),
        ...classicTalkHooks(LEELA, QUEST_ID, talkToLeela),
        ...classicTalkHooks(JOE, QUEST_ID, talkToJoe),
        ...classicTalkHooks(JAIL_GUARD, QUEST_ID, talkToJailGuard),
        ...classicTalkHooks(LADY_KELI, QUEST_ID, talkToKeli),
        ...classicTalkHooks(PRINCE_ALI, QUEST_ID, talkToPrince),
        ...classicTalkHooks(NED, QUEST_ID, talkToNed),
        { type: 'item_on_npc', npcs: OSMAN, itemIds: [KEY_PRINT, BRONZE_BAR], walkTo: true, handler: itemOnOsman },
        { type: 'item_on_npc', npcs: JOE, itemIds: BEER, walkTo: true, handler: beerOnJoe },
        { type: 'item_on_npc', npcs: LADY_KELI, itemIds: ROPE, walkTo: true, handler: ropeOnKeli },
        { type: 'item_on_npc', npcs: PRINCE_ALI, itemIds: [PINK_SKIRT, BLONDE_WIG, PASTE], walkTo: true, handler: disguiseOnPrince },
        { type: 'item_on_item', items: [{ item1: YELLOW_DYE, item2: PLAIN_WIG }], handler: dyeWig },
        { type: 'object_interaction', objectIds: 'rs:object/2881', options: 'open', walkTo: true, handler: openPrisonDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2881', itemIds: BRONZE_KEY, walkTo: true, handler: keyOnPrisonDoor },
    ],
};
