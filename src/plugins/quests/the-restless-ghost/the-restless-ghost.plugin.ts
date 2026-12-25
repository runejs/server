import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { talkToAereck } from './aereck';
import {
    closeCoffin,
    dropSkull,
    openCoffin,
    searchAltar,
    searchClosedCoffin,
    searchOpenCoffin,
    skullOnClosedCoffin,
    skullOnOpenCoffin,
} from './coffin-and-altar';
import { GHOST, skullOnGhost, talkToGhost } from './ghost';
import { RESTLESS_GHOST_JOURNAL } from './journal';
import { QUEST_ID, SKULL, Stage, restlessGhostVarps } from './stages';
import { talkToUrhney } from './urhney';

export default {
    pluginId: 'rs:the_restless_ghost_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 31,
            name: 'The Restless Ghost',
            points: 1,
            journalHandler: RESTLESS_GHOST_JOURNAL,
            varps: restlessGhostVarps,
            onComplete: {
                questCompleteWidget: {
                    rewardText: ['1125 Prayer XP'],
                    itemId: gameId(SKULL),
                    modelZoom: 200,
                    jingle: 'rs:quest_complete_1',
                },
                // 2004scape's priest_quest_complete: stat_advance(prayer, 11250)
                giveRewards: (player: Player): void => player.skills.prayer.addExp(1125),
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:father_aereck', options: 'talk-to', walkTo: true, handler: talkToAereck },
        { type: 'npc_interaction', npcs: 'rs:father_urhney', options: 'talk-to', walkTo: true, handler: talkToUrhney },
        { type: 'npc_interaction', npcs: GHOST, options: 'talk-to', walkTo: true, handler: talkToGhost },
        { type: 'item_on_npc', npcs: GHOST, itemIds: SKULL, walkTo: true, handler: skullOnGhost },
        { type: 'object_interaction', objectIds: 'rs:object/2145', options: 'open', walkTo: true, handler: openCoffin },
        { type: 'object_interaction', objectIds: 'rs:object/2145', options: 'search', walkTo: true, handler: searchClosedCoffin },
        { type: 'object_interaction', objectIds: 'rs:object/15061', options: 'close', walkTo: true, handler: closeCoffin },
        { type: 'object_interaction', objectIds: 'rs:object/15061', options: 'search', walkTo: true, handler: searchOpenCoffin },
        { type: 'object_interaction', objectIds: 'rs:object/2146', options: 'search', walkTo: true, handler: searchAltar },
        { type: 'item_on_object', objectIds: 'rs:object/2145', itemIds: SKULL, walkTo: true, handler: skullOnClosedCoffin },
        { type: 'item_on_object', objectIds: 'rs:object/15061', itemIds: SKULL, walkTo: true, handler: skullOnOpenCoffin },
        {
            type: 'item_interaction',
            questRequirement: { questId: QUEST_ID, stage: Stage.obtainedSkull },
            widgets: widgets.inventory,
            itemIds: SKULL,
            options: 'drop',
            handler: dropSkull,
            cancelOtherActions: false,
        },
    ],
};
