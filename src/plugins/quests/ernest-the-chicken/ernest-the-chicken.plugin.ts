import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { fishFoodOnFountain, poisonFishFood, poisonedFoodOnFountain, searchCompost, searchFountain, spadeOnCompost } from './grounds';
import { ERNEST_JOURNAL } from './journal';
import {
    climbDownToMaze,
    climbUpFromMaze,
    keyOnClosetDoor,
    openBackDoor,
    openClosetDoor,
    openFrontDoors,
    pullPassageLever,
    searchBookcase,
} from './manor';
import { inspectLever, openMazeDoor, pullLever } from './maze';
import { ernestRewards, talkToOddenstein } from './oddenstein';
import {
    CLOSET_KEY,
    DOOR_IDS,
    FISH_FOOD,
    LEVER_IDS,
    ODDENSTEIN,
    POISON,
    POISONED_FISH_FOOD,
    QUEST_ID,
    SPADE,
    VERONICA,
    ernestVarps,
} from './stages';
import { talkToVeronica } from './veronica';

const objects = (...ids: number[]): string[] => ids.map(id => `rs:object/${id}`);

/** The feather on the scroll, at 2009scape's zoom (2004scape's 250). */
const FEATHER = 'rs:feather';

export default {
    pluginId: 'rs:ernest_the_chicken_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 33,
            name: 'Ernest the Chicken',
            points: 4,
            journalHandler: ERNEST_JOURNAL,
            varps: ernestVarps,
            onComplete: {
                questCompleteWidget: { rewardText: ['300 coins'], itemId: gameId(FEATHER), modelZoom: 230 },
                giveRewards: ernestRewards,
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(VERONICA, QUEST_ID, talkToVeronica),
        ...classicTalkHooks(ODDENSTEIN, QUEST_ID, talkToOddenstein),
        { type: 'object_interaction', objectIds: objects(134, 135), options: 'open', walkTo: true, handler: openFrontDoors },
        { type: 'object_interaction', objectIds: objects(136), options: 'open', walkTo: true, handler: openBackDoor },
        { type: 'object_interaction', objectIds: objects(131), options: 'open', walkTo: true, handler: openClosetDoor },
        { type: 'item_on_object', objectIds: objects(131), itemIds: CLOSET_KEY, walkTo: true, handler: keyOnClosetDoor },
        { type: 'object_interaction', objectIds: objects(152), options: 'search', walkTo: true, handler: searchCompost },
        { type: 'item_on_object', objectIds: objects(152), itemIds: SPADE, walkTo: true, handler: spadeOnCompost },
        { type: 'object_interaction', objectIds: objects(153), options: 'search', walkTo: true, handler: searchFountain },
        {
            type: 'item_on_object',
            objectIds: objects(153),
            itemIds: POISONED_FISH_FOOD,
            walkTo: true,
            handler: poisonedFoodOnFountain,
        },
        { type: 'item_on_object', objectIds: objects(153), itemIds: FISH_FOOD, walkTo: true, handler: fishFoodOnFountain },
        { type: 'item_on_item', items: [{ item1: POISON, item2: FISH_FOOD }], handler: poisonFishFood },
        { type: 'object_interaction', objectIds: objects(155, 156), options: 'search', walkTo: true, handler: searchBookcase },
        { type: 'object_interaction', objectIds: objects(160), options: 'pull', walkTo: true, handler: pullPassageLever },
        { type: 'object_interaction', objectIds: objects(133), options: 'climb-down', walkTo: true, handler: climbDownToMaze },
        { type: 'object_interaction', objectIds: objects(132), options: 'climb-up', walkTo: true, handler: climbUpFromMaze },
        { type: 'object_interaction', objectIds: objects(...LEVER_IDS), options: 'pull', walkTo: true, handler: pullLever },
        { type: 'object_interaction', objectIds: objects(...LEVER_IDS), options: 'inspect', walkTo: true, handler: inspectLever },
        // The door walks the player to its own approach tiles (maze.ts)
        { type: 'object_interaction', objectIds: objects(...DOOR_IDS), options: 'open', walkTo: false, handler: openMazeDoor },
    ],
};
