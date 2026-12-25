import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { CUPBOARD_AT, openCupboard, searchCupboard, shutCupboard } from './cupboard';
import { THE_KNIGHTS_SWORD_JOURNAL } from './journal';
import { talkToReldo } from './reldo';
import { talkToSirVyvin } from './sir-vyvin';
import { talkToSquire } from './squire';
import { BLURITE_SWORD, QUEST_ID, RELDO, SIR_VYVIN, SQUIRE, THURGO } from './stages';
import { talkToThurgo } from './thurgo';

/** 2004scape's squire_complete: stat_advance(smithing, 127250). */
export const REWARD_SMITHING_XP = 12725;

export default {
    pluginId: 'rs:the_knights_sword_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 40,
            name: "The Knight's Sword",
            points: 1,
            journalHandler: THE_KNIGHTS_SWORD_JOURNAL,
            onComplete: {
                questCompleteWidget: {
                    rewardText: ['12,725 Smithing XP'],
                    itemId: gameId(BLURITE_SWORD),
                    modelZoom: 200,
                    jingle: 'rs:quest_complete_2',
                },
                giveRewards: (player: Player): void => player.skills.smithing.addExp(REWARD_SMITHING_XP),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(SQUIRE, QUEST_ID, talkToSquire),
        ...classicTalkHooks(THURGO, QUEST_ID, talkToThurgo),
        ...classicTalkHooks(RELDO, QUEST_ID, talkToReldo),
        ...classicTalkHooks(SIR_VYVIN, QUEST_ID, talkToSirVyvin),
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2271',
            at: CUPBOARD_AT,
            options: 'open',
            walkTo: true,
            scriptArriveDelay: true,
            handler: openCupboard,
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2272',
            at: CUPBOARD_AT,
            options: 'search',
            walkTo: true,
            handler: searchCupboard,
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2272',
            at: CUPBOARD_AT,
            options: 'shut',
            walkTo: true,
            scriptArriveDelay: true,
            handler: shutCupboard,
        },
    ],
};
