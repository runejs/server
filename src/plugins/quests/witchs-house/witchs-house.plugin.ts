import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { talkToBoy } from './boy';
import { FORMS, LAST_FORM, changesForm, isKilled } from './experiment';
import { FOUNTAIN, SHED_DOOR, reachesForBall, searchesFountain, triesShedDoor, unlocksShed } from './garden';
import {
    BACK_DOOR,
    CUPBOARD,
    FRONT_DOOR,
    GATES,
    MOUSE_HOLE,
    PLANT,
    cheeseOnHole,
    dropsCheese,
    looksUnderPlant,
    magnetOnMouse,
    opensBackDoor,
    opensCupboard,
    opensFrontDoor,
    opensGate,
    readsDiary,
    searchesCupboard,
    shutsCupboard,
} from './house';
import { BALL_JOURNAL } from './journal';
import { keepsWatch } from './nora';
import { BALL, CHEESE, DIARY, DOOR_KEY, MAGNET, MOUSE, NORA, QUEST_ID, SHED_KEY, ballVarps } from './stages';

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;

export default {
    pluginId: 'rs:witchs_house_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 130,
            name: "Witch's House",
            points: 4,
            journalHandler: BALL_JOURNAL,
            varps: ballVarps,
            onComplete: {
                /**
                 * UNVERIFIED (CQ-114): the title and the line, which Lost City has after a picture of 8 September 2006 (runeweb.net), and the size:
                 * nobody here has seen it. The picture would settle them.
                 */
                questCompleteWidget: {
                    title: "You have completed the Witches' House Quest!",
                    rewardText: ['6,325 Hitpoints XP'],
                    itemId: gameId(BALL),
                    modelZoom: 180,
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('hitpoints', 6325);
                },
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:boy', options: 'talk-to', walkTo: true, handler: talkToBoy },
        { ...clicked, objectIds: object(PLANT), options: 'look-under', handler: looksUnderPlant },
        { ...clicked, objectIds: object(FRONT_DOOR), options: 'open', handler: opensFrontDoor },
        { type: 'item_on_object', objectIds: object(FRONT_DOOR), itemIds: DOOR_KEY, walkTo: true, handler: opensFrontDoor },
        { ...clicked, objectIds: [object(GATES.left), object(GATES.right)], options: 'open', handler: opensGate },
        { ...clicked, objectIds: object(CUPBOARD.shut), options: 'open', handler: opensCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'search', handler: searchesCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'shut', handler: shutsCupboard },
        { type: 'item_on_object', objectIds: object(MOUSE_HOLE), itemIds: CHEESE, walkTo: true, handler: cheeseOnHole },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: CHEESE,
            options: 'drop',
            handler: dropsCheese,
            cancelOtherActions: false,
        },
        // The book itself is the books': this only takes note of it
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: DIARY,
            options: 'read',
            priority: 10,
            mayPass: true,
            handler: readsDiary,
        },
        { type: 'item_on_npc', npcs: MOUSE, itemIds: MAGNET, walkTo: true, handler: magnetOnMouse },
        { ...clicked, objectIds: object(BACK_DOOR), options: 'open', handler: opensBackDoor },
        { type: 'npc_init', npcs: NORA, handler: keepsWatch },
        { ...clicked, objectIds: object(FOUNTAIN), options: 'check', handler: searchesFountain },
        { ...clicked, objectIds: object(SHED_DOOR), options: 'open', handler: triesShedDoor },
        { type: 'item_on_object', objectIds: object(SHED_DOOR), itemIds: SHED_KEY, walkTo: true, handler: unlocksShed },
        { type: 'spawned_item_interaction', itemIds: BALL, options: 'pick-up', walkTo: true, handler: reachesForBall },
        { type: 'npc_defeat', npcs: FORMS.slice(0, 3), handler: changesForm },
        { type: 'npc_death', npcs: LAST_FORM, handler: isKilled },
    ],
};
