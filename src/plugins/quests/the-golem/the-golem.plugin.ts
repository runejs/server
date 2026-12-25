import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToElissa } from './elissa';
import { SOFT_CLAY, hardClayOnGolem, implementOnGolem, programOnGolem, softClayOnGolem, talkToGolem } from './golem';
import { THE_GOLEM_JOURNAL } from './journal';
import { keyOnCase, openCase, pickCuratorsPocket } from './museum';
import { readElissasLetter, readNotes, searchBookcase } from './papers';
import { PESTLE, crushMushroom, dipFeather, dryFeather, eatMushroom, emptyInk, pickMushroom, writeProgram } from './program';
import {
    CABINET_KEY,
    FEATHER,
    IMPLEMENT,
    INK,
    LETTER,
    MUSHROOM,
    NOTES,
    PAPYRUS,
    PEN,
    PROGRAM,
    QUEST_ID,
    STATUETTE,
    golemVarps,
} from './stages';
import { CHISEL, HAMMER, climbDown, climbUp, enterDoor, enterPortal, insertStatuette, openDoor, priseGems, turnStatuette } from './temple';

/** The one in the world, and the three it looks like as the clay goes on. */
const GOLEM = ['rs:unnamed_1907', 'rs:broken_clay_golem', 'rs:damaged_clay_golem', 'rs:clay_golem'];
const REWARD_XP = 1000;

/** The museum's case, the throne, the alcoves and the door each change by the player's own state. */
const Thing = {
    bookcase: 'rs:object/6292',
    displayCase: 'rs:object/6293',
    throne: 'rs:object/6300',
    alcoves: { a: 'rs:object/6303', b: 'rs:object/6304', c: 'rs:object/6305', d: 'rs:object/6306' },
    door: 'rs:object/6310',
    portal: 'rs:object/6282',
    mushrooms: 'rs:object/6311',
    stairsUp: 'rs:object/6372',
    stairsDown: 'rs:object/6373',
} as const;

const click = (objectIds: string, options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    handler,
});

const useOn = (objectIds: string, itemIds: string | string[], handler: ItemOnObjectActionHook['handler']): ItemOnObjectActionHook => ({
    type: 'item_on_object',
    objectIds,
    itemIds,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:the_golem_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 71,
            name: 'The Golem',
            points: 1,
            journalHandler: THE_GOLEM_JOURNAL,
            varps: golemVarps,
            onComplete: {
                questCompleteWidget: {
                    title: 'You have completed the Golem quest!',
                    pointsText: '1 quest point',
                    rewardText: ['1000 Crafting XP', '1000 Thieving XP'],
                    itemId: gameId(STATUETTE),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('crafting', REWARD_XP);
                    player.skills.addExp('thieving', REWARD_XP);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(GOLEM, QUEST_ID, talkToGolem),
        ...classicTalkHooks('rs:elissa', QUEST_ID, talkToElissa),
        { type: 'npc_interaction', npcs: 'rs:curator', options: 'pickpocket', walkTo: true, handler: pickCuratorsPocket },
        { type: 'item_on_npc', npcs: GOLEM, itemIds: SOFT_CLAY, walkTo: true, handler: softClayOnGolem },
        { type: 'item_on_npc', npcs: GOLEM, itemIds: 'rs:clay', walkTo: true, handler: hardClayOnGolem },
        { type: 'item_on_npc', npcs: GOLEM, itemIds: IMPLEMENT, walkTo: true, handler: implementOnGolem },
        { type: 'item_on_npc', npcs: GOLEM, itemIds: PROGRAM, walkTo: true, handler: programOnGolem },
        // The letter's trail
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: LETTER, options: 'read', handler: readElissasLetter },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: NOTES, options: 'read', handler: readNotes },
        click(Thing.bookcase, 'search', searchBookcase),
        click(Thing.displayCase, 'open', openCase),
        useOn(Thing.displayCase, CABINET_KEY, keyOnCase),
        // The temple
        click(Thing.stairsDown, 'climb-down', climbDown),
        click(Thing.stairsUp, 'climb-up', climbUp),
        click(Thing.alcoves.a, 'turn', turnStatuette('a')),
        click(Thing.alcoves.b, 'turn', turnStatuette('b')),
        click(Thing.alcoves.c, 'turn', turnStatuette('c')),
        click(Thing.alcoves.d, 'turn', turnStatuette('d')),
        useOn(Thing.alcoves.d, STATUETTE, insertStatuette),
        click(Thing.door, 'open', openDoor),
        click(Thing.door, 'enter', enterDoor),
        click(Thing.portal, 'enter', enterPortal),
        useOn(Thing.throne, [HAMMER, CHISEL], priseGems),
        // The words for his skull
        click(Thing.mushrooms, 'pick', pickMushroom),
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: MUSHROOM, options: 'eat', handler: eatMushroom },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: INK, options: 'empty', handler: emptyInk },
        { type: 'item_on_item', items: [{ item1: PESTLE, item2: MUSHROOM }], handler: crushMushroom },
        { type: 'item_on_item', items: [{ item1: FEATHER, item2: INK }], handler: dipFeather },
        { type: 'item_on_item', items: [{ item1: FEATHER, item2: PAPYRUS }], handler: dryFeather },
        { type: 'item_on_item', items: [{ item1: PEN, item2: PAPYRUS }], handler: writeProgram },
    ],
};
