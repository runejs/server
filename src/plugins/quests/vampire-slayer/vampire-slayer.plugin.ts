import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { closeCoffin, openCoffin, searchCoffin, walkDownToBasement, walkUpToManor } from './coffin';
import { countDefeated, garlicMaxHit, smellGarlic } from './count-draynor';
import { closeCupboard, openCupboard, searchCupboard } from './garlic-cupboard';
import { talkToHarlow } from './harlow';
import { VAMPIRE_SLAYER_JOURNAL } from './journal';
import { talkToMorgan } from './morgan';
import { COUNT, HARLOW, MORGAN, QUEST_ID, STAKE } from './stages';

export default {
    pluginId: 'rs:vampire_slayer_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 41,
            name: 'Vampire Slayer',
            points: 3,
            journalHandler: VAMPIRE_SLAYER_JOURNAL,
            onComplete: {
                // The stake on the scroll at 2004scape's zoom
                questCompleteWidget: { rewardText: ['4825 Attack XP'], itemId: gameId(STAKE), modelZoom: 250 },
                // 2004scape's quest_vampire_complete: stat_advance(attack, 48250)
                giveRewards: (player: Player): void => player.skills.attack.addExp(4825),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(MORGAN, QUEST_ID, talkToMorgan),
        ...classicTalkHooks(HARLOW, QUEST_ID, talkToHarlow),
        { type: 'object_interaction', objectIds: 'rs:object/2612', options: 'open', walkTo: true, handler: openCupboard },
        { type: 'object_interaction', objectIds: 'rs:object/2613', options: 'search', walkTo: true, handler: searchCupboard },
        { type: 'object_interaction', objectIds: 'rs:object/2613', options: 'close', walkTo: true, handler: closeCupboard },
        { type: 'object_interaction', objectIds: 'rs:object/2614', options: 'open', walkTo: true, handler: openCoffin },
        { type: 'object_interaction', objectIds: 'rs:object/2615', options: 'search', walkTo: true, handler: searchCoffin },
        { type: 'object_interaction', objectIds: 'rs:object/2615', options: 'close', walkTo: true, handler: closeCoffin },
        // Until the manor's movement (rune-js-camelot-walk) is on main, which takes these over
        { type: 'object_interaction', objectIds: 'rs:object/2616', options: 'walk-down', walkTo: true, handler: walkDownToBasement },
        { type: 'object_interaction', objectIds: 'rs:object/2617', options: 'walk-up', walkTo: true, handler: walkUpToManor },
        { type: 'combat_hit', npcs: COUNT, handler: smellGarlic },
        { type: 'npc_defeat', npcs: COUNT, handler: countDefeated },
        { type: 'combat_modifier', stages: 'maxHit', handler: garlicMaxHit },
    ],
};
