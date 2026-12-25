import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { AGGIE_INGREDIENTS, ingredientOnAggie, talkToAggie } from './aggie';
import { dyeHooks, wearGoblinMail } from './dyes';
import { armourOnGenerals, goblinDiplomacyRewards, talkToGenerals } from './generals';
import { talkToGrubfoot } from './grubfoot';
import { GOBLIN_DIPLOMACY_JOURNAL } from './journal';
import { ARMED_GOBLINS, settleInTheVillage } from './quarrel';
import { ALL_GENERALS, CRATES, GOBLIN_MAIL, GOBLIN_MAILS, GRUBFOOT, QUEST_ID, goblinDiplomacyVarps } from './stages';
import { searchCrate } from './village';
import { talkToArmedGoblin } from './villagers';

export default {
    pluginId: 'rs:goblin_diplomacy_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 32,
            name: 'Goblin Diplomacy',
            points: 5,
            journalHandler: GOBLIN_DIPLOMACY_JOURNAL,
            varps: goblinDiplomacyVarps,
            onComplete: {
                // The goblin mail, where 2004scape's scroll showed the gold bar
                questCompleteWidget: {
                    rewardText: ['200 Crafting XP', 'A gold bar'],
                    itemId: gameId(GOBLIN_MAIL),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_2',
                },
                giveRewards: goblinDiplomacyRewards,
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(ALL_GENERALS, QUEST_ID, talkToGenerals),
        ...classicTalkHooks([GRUBFOOT.brown, GRUBFOOT.orange, GRUBFOOT.blue], QUEST_ID, talkToGrubfoot),
        ...classicTalkHooks('rs:aggie', QUEST_ID, talkToAggie),
        { type: 'npc_interaction', npcs: ARMED_GOBLINS, options: 'talk-to', walkTo: true, handler: talkToArmedGoblin },
        { type: 'npc_init', npcs: ARMED_GOBLINS, handler: settleInTheVillage },
        { type: 'item_on_npc', npcs: ALL_GENERALS, itemIds: GOBLIN_MAILS, walkTo: true, handler: armourOnGenerals },
        { type: 'item_on_npc', npcs: 'rs:aggie', itemIds: AGGIE_INGREDIENTS, walkTo: true, handler: ingredientOnAggie },
        {
            type: 'object_interaction',
            objectIds: CRATES.map(crate => `rs:object/${crate.id}`),
            options: 'search',
            walkTo: true,
            handler: searchCrate,
        },
        ...dyeHooks(),
        {
            // Ahead of the server's equip hook, which would refuse it for want of equipment data
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: GOBLIN_MAILS,
            options: 'equip',
            priority: 1,
            handler: wearGoblinMail,
        },
    ],
};
