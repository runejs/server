import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { setPickupRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { digWithSpade, openCasket } from './dig';
import { FOOD_CRATES, openBackRoomDoor, searchBackRoomCrate, searchFoodCrate, talkToWydin } from './food-store';
import { HANGING_APRON, takeHangingApron } from './hanging-apron';
import { keyOnChest, openChest, readMessage } from './hectors-chest';
import { PIRATES_TREASURE_JOURNAL } from './journal';
import { talkToLuthas } from './luthas';
import { fillCrate, itemOnCrate, pickBanana, searchBareTree, searchCrate } from './plantation';
import { casketOnFrank, rumOnFrank, talkToFrank } from './redbeard-frank';
import { BANANA, CASKET, CHEST_KEY, KARAMJAN_RUM, LUTHAS, PIRATE_MESSAGE, QUEST_ID, REDBEARD_FRANK, SPADE, WYDIN } from './stages';

// It is not picked up as other things are
setPickupRule('hanging-apron', (_player, itemId) => (itemId === gameId(HANGING_APRON) ? [] : undefined));

export default {
    pluginId: 'rs:pirates_treasure_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            // The 435's quest list has Pirate's Treasure on line 35, between Imp Catcher and Prince Ali Rescue
            questTabId: 35,
            name: "Pirate's Treasure",
            points: 2,
            journalHandler: PIRATES_TREASURE_JOURNAL,
            onComplete: {
                // The rework's scroll: Hector's casket and a screenshot of early 2007's two lines;
                // 2009scape's Pay-fare lines after them are later
                questCompleteWidget: {
                    rewardText: ["One-Eyed Hector's Treasure", 'Chest'],
                    itemId: gameId(CASKET),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_2',
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(REDBEARD_FRANK, QUEST_ID, talkToFrank),
        ...classicTalkHooks(LUTHAS, QUEST_ID, talkToLuthas),
        ...classicTalkHooks(WYDIN, QUEST_ID, talkToWydin),
        { type: 'item_on_npc', npcs: REDBEARD_FRANK, itemIds: KARAMJAN_RUM, walkTo: true, handler: rumOnFrank },
        { type: 'item_on_npc', npcs: REDBEARD_FRANK, itemIds: 'rs:casket:7956', walkTo: true, handler: casketOnFrank },
        { type: 'item_interaction', itemIds: 'rs:casket:7956', widgets: widgets.inventory, options: 'open', handler: openCasket },
        // Luthas's export crate and the plantation's banana trees
        { type: 'object_interaction', objectIds: 'rs:object/2072', options: 'search', walkTo: true, handler: searchCrate },
        { type: 'object_interaction', objectIds: 'rs:object/2072', options: 'fill', walkTo: true, handler: fillCrate },
        { type: 'item_on_object', objectIds: 'rs:object/2072', itemIds: [BANANA, KARAMJAN_RUM], walkTo: true, handler: itemOnCrate },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/2073', 'rs:object/2074', 'rs:object/2075', 'rs:object/2076', 'rs:object/2077'],
            options: 'pick',
            walkTo: true,
            handler: pickBanana,
        },
        { type: 'object_interaction', objectIds: 'rs:object/2078', options: 'search', walkTo: true, handler: searchBareTree },
        // The apron on its hook in Gerrant's shop
        { type: 'spawned_item_interaction', itemIds: HANGING_APRON, options: 'pick-up', walkTo: true, handler: takeHangingApron },
        // Wydin's back room and the crate in it
        { type: 'object_interaction', objectIds: 'rs:object/2069', options: 'open', walkTo: true, handler: openBackRoomDoor },
        { type: 'object_interaction', objectIds: 'rs:object/2071', options: 'search', walkTo: true, handler: searchBackRoomCrate },
        {
            type: 'object_interaction',
            objectIds: Object.keys(FOOD_CRATES).map(id => `rs:object/${id}`),
            options: 'search',
            walkTo: true,
            handler: searchFoodCrate,
        },
        // Hector's chest in the Blue Moon Inn, and the message in it
        { type: 'object_interaction', objectIds: 'rs:object/2079', options: 'open', walkTo: true, handler: openChest },
        { type: 'item_on_object', objectIds: 'rs:object/2079', itemIds: CHEST_KEY, walkTo: true, handler: keyOnChest },
        { type: 'item_interaction', itemIds: PIRATE_MESSAGE, widgets: widgets.inventory, options: 'read', handler: readMessage },
        // Ahead of the barrows' dig, to which it passes every dig away from Falador park
        {
            type: 'item_interaction',
            itemIds: SPADE,
            widgets: widgets.inventory,
            options: 'dig',
            priority: 1,
            mayPass: true,
            handler: digWithSpade,
        },
    ],
};
