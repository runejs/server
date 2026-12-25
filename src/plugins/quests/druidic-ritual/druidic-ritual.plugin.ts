import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { dipInCauldron } from './cauldron';
import { DRUIDIC_RITUAL_JOURNAL } from './journal';
import { talkToKaqemeex, teachFundamentals } from './kaqemeex';
import { openPrisonDoor } from './prison-doors';
import { talkToSanfew } from './sanfew';
import { KAQEMEEX, MARRENTILL, QUEST_ID, RAW_MEATS, SANFEW } from './stages';

/** Lost City 377's druid_quest_complete, and on the scroll. */
export const REWARD_HERBLORE_XP = 250;

export default {
    pluginId: 'rs:druidic_ritual_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 55,
            name: 'Druidic Ritual',
            points: 4,
            journalHandler: DRUIDIC_RITUAL_JOURNAL,
            onComplete: {
                // The lines as on films of 22 July 2006 (n8RIbXtW5V4) to 15 October 2007, the marrentill's size measured on one of
                // 26 January 2007 (9EeOugrcGhA); Lost City 377 has 220
                questCompleteWidget: {
                    rewardText: ['250 Herblore XP', 'Access to Herblore skill'],
                    itemId: gameId(MARRENTILL),
                    modelZoom: 200,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    teachFundamentals(player);
                    player.skills.herblore.addExp(REWARD_HERBLORE_XP);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(KAQEMEEX, QUEST_ID, talkToKaqemeex),
        ...classicTalkHooks(SANFEW, QUEST_ID, talkToSanfew),
        {
            type: 'item_on_object',
            objectIds: 'rs:object/2142',
            itemIds: RAW_MEATS,
            walkTo: true,
            // quest_druid.rs2's p_arrivedelay
            scriptArriveDelay: true,
            handler: dipInCauldron,
        },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/2143', 'rs:object/2144'],
            options: 'open',
            walkTo: true,
            handler: openPrisonDoor,
        },
    ],
};
