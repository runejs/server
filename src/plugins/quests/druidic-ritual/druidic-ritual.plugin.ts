import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { dipInCauldron } from './cauldron';
import { DRUIDIC_RITUAL_JOURNAL } from './journal';
import { talkToKaqemeex } from './kaqemeex';
import { openPrisonDoor } from './prison-doors';
import { talkToSanfew } from './sanfew';
import { KAQEMEEX, MARRENTILL, QUEST_ID, RAW_MEATS, SANFEW } from './stages';

/** 2004scape's druid_quest_complete: stat_advance(herblore, 2500). */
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
                // The marrentill on the scroll at 2004scape's zoom; the reward lines are Lost City 377's
                questCompleteWidget: {
                    rewardText: ['Access to the Herblore Skill', '250 Herblore XP'],
                    itemId: gameId(MARRENTILL),
                    modelZoom: 220,
                },
                giveRewards: (player: Player): void => player.skills.herblore.addExp(REWARD_HERBLORE_XP),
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
