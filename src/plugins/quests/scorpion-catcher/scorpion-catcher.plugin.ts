import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { SCORPION_CATCHER_JOURNAL } from './journal';
import { cageOn, pickUp, searchOldWall } from './scorpions';
import { talkToSeer } from './seer';
import { CAGES, FULL_CAGE, QUEST_ID, SCORPIONS, scorpionVarps } from './stages';
import { STAFF_WINDOW, STAVES, enchant } from './staves';
import { talkToThormac } from './thormac';

const REWARD_XP = 6625;

export default {
    pluginId: 'rs:scorpion_catcher',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 107,
            name: 'Scorpion Catcher',
            points: 1,
            journalHandler: SCORPION_CATCHER_JOURNAL,
            varps: scorpionVarps,
            onComplete: {
                questCompleteWidget: {
                    // salmoneus.net's screenshot, kept 8 November 2007: no comma in the sum
                    rewardText: ['6625 Strength XP'],
                    itemId: gameId(FULL_CAGE),
                    modelZoom: 260,
                    // UNVERIFIED (CQ-108): nobody has heard which of the three it is. A film of the scroll would settle it
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.addExp('strength', REWARD_XP),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks('rs:thormac', QUEST_ID, talkToThormac),
        ...classicTalkHooks('rs:seer', QUEST_ID, talkToSeer),
        { type: 'npc_interaction', npcs: Object.keys(SCORPIONS), options: 'pick-up', walkTo: true, handler: pickUp },
        { type: 'item_on_npc', npcs: Object.keys(SCORPIONS), itemIds: Object.values(CAGES), walkTo: true, handler: cageOn },
        { type: 'object_interaction', objectIds: 'rs:object/2117', options: 'search', walkTo: true, handler: searchOldWall },
        { type: 'button', widgetId: STAFF_WINDOW, buttonIds: Object.keys(STAVES).map(Number), handler: enchant },
    ],
};
