import type { PlayerInitAction } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { VESSELS } from '@plugins/items/buckets/fill-container.plugin';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import {
    fishFoodOnFountain,
    poisonFishFood,
    poisonedFoodOnFountain,
    searchCompost,
    searchFountain,
    spadeOnCompost,
    vesselOnFountain,
} from './grounds';
import { ERNEST_JOURNAL } from './journal';
import { ernestRewards, finishIfRestored } from './machine';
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
import { talkToOddenstein } from './oddenstein';
import { CLOSET_KEY, FISH_FOOD, ODDENSTEIN, POISON, POISONED_FISH_FOOD, QUEST_ID, SPADE, VERONICA, ernestVarps } from './stages';
import { talkToVeronica } from './veronica';

/** The maze's levers (146-151) and doors (137-145), by key. */
const LEVER_KEYS = ['rs:object/146', 'rs:object/147', 'rs:object/148', 'rs:object/149', 'rs:object/150', 'rs:object/151'];
const DOOR_KEYS = [
    'rs:object/137',
    'rs:object/138',
    'rs:object/139',
    'rs:object/140',
    'rs:object/141',
    'rs:object/142',
    'rs:object/143',
    'rs:object/144',
    'rs:object/145',
];

/** The feather on the scroll. */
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
                questCompleteWidget: {
                    // The scroll writes the quest's name with a capital "The"
                    title: `You have completed the Ernest The Chicken Quest!`,
                    rewardText: ['300 coins'],
                    itemId: gameId(FEATHER),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: ernestRewards,
            },
        }),
    ],
    hooks: [
        { type: 'player_init', handler: ({ player }: PlayerInitAction) => void finishIfRestored(player) },
        ...classicTalkHooks(VERONICA, QUEST_ID, talkToVeronica),
        ...classicTalkHooks(ODDENSTEIN, QUEST_ID, talkToOddenstein),
        {
            type: 'object_interaction',
            objectIds: ['rs:object/134', 'rs:object/135'],
            options: 'open',
            walkTo: true,
            handler: openFrontDoors,
        },
        { type: 'object_interaction', objectIds: ['rs:object/136'], options: 'open', walkTo: true, handler: openBackDoor },
        { type: 'object_interaction', objectIds: ['rs:object/131'], options: 'open', walkTo: true, handler: openClosetDoor },
        { type: 'item_on_object', objectIds: ['rs:object/131'], itemIds: CLOSET_KEY, walkTo: true, handler: keyOnClosetDoor },
        { type: 'object_interaction', objectIds: ['rs:object/152'], options: 'search', walkTo: true, handler: searchCompost },
        { type: 'item_on_object', objectIds: ['rs:object/152'], itemIds: SPADE, walkTo: true, handler: spadeOnCompost },
        { type: 'object_interaction', objectIds: ['rs:object/153'], options: 'search', walkTo: true, handler: searchFountain },
        {
            type: 'item_on_object',
            objectIds: ['rs:object/153'],
            itemIds: POISONED_FISH_FOOD,
            walkTo: true,
            handler: poisonedFoodOnFountain,
        },
        { type: 'item_on_object', objectIds: ['rs:object/153'], itemIds: FISH_FOOD, walkTo: true, handler: fishFoodOnFountain },
        { type: 'item_on_object', objectIds: ['rs:object/153'], itemIds: VESSELS, walkTo: true, handler: vesselOnFountain },
        { type: 'item_on_item', items: [{ item1: POISON, item2: FISH_FOOD }], handler: poisonFishFood },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/155', 'rs:object/156'],
            options: 'search',
            walkTo: true,
            handler: searchBookcase,
        },
        { type: 'object_interaction', objectIds: ['rs:object/160'], options: 'pull', walkTo: true, handler: pullPassageLever },
        { type: 'object_interaction', objectIds: ['rs:object/133'], options: 'climb-down', walkTo: true, handler: climbDownToMaze },
        { type: 'object_interaction', objectIds: ['rs:object/132'], options: 'climb-up', walkTo: true, handler: climbUpFromMaze },
        { type: 'object_interaction', objectIds: LEVER_KEYS, options: 'pull', walkTo: true, handler: pullLever },
        { type: 'object_interaction', objectIds: LEVER_KEYS, options: 'inspect', walkTo: true, handler: inspectLever },
        // The door walks the player to its own approach tiles (maze.ts)
        { type: 'object_interaction', objectIds: DOOR_KEYS, options: 'open', walkTo: false, handler: openMazeDoor },
    ],
};
