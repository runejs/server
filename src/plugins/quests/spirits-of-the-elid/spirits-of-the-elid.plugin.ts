import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { THROWS_AS_FAR, leavesCave, opensLakeDoor, opensRobedDoor, ropeOnRoot } from './caves';
import { TARGET, clearsRocks, clearsSpikes, targetIsHit } from './channels';
import { climbsDown, climbsUp, opensGeniesDoor, ropeOnCrevice } from './crevice';
import { GENIE, talkToGenie } from './genie';
import { DOORS, leavesGolem, triesGuardedDoor } from './golems';
import {
    CUPBOARD,
    EMPTY_CUPBOARD,
    OPEN_CUPBOARD,
    OPEN_EMPTY_CUPBOARD,
    cutsShoes,
    mendsBottoms,
    mendsTop,
    opensCupboard,
    searchesCupboard,
    searchesEmptyCupboard,
    shutsCupboard,
} from './house';
import { SPIRITS_OF_THE_ELID_JOURNAL } from './journal';
import { MAYOR, knifeOnMayor, talkToMayor } from './mayor';
import { readsBallad, statuetteOnPlinth } from './shrine';
import { SPIRITS, talkToSpirits } from './spirits';
import {
    ANCESTRAL_KEY,
    BALLAD,
    KNIFE,
    QUEST_ID,
    SHOES,
    STATUETTE,
    Stage,
    TORN_BOTTOMS,
    TORN_TOP,
    elidVarps,
    isDone,
    stageOf,
} from './stages';
import { GHASLOR, NEIGHBOURS, SHIRATTI, askNeighbour, talkToGhaslor, talkToShiratti } from './townsfolk';

const ROPE = 'rs:rope';
const NEEDLE = 'rs:needle';
const ROBED_DOOR = ['rs:object/10427', 'rs:object/10429'];
const LAKE_DOOR = ['rs:object/10423', 'rs:object/10425'];
const CAVES = { x: 3328, y: 9536, w: 64, h: 64 };

const click = (
    objectIds: string | string[],
    options: string,
    handler: objectInteractionActionHandler,
): ObjectInteractionActionHook & { type: 'object_interaction' } => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    handler,
});

const useOn = (
    objectIds: string | string[],
    itemIds: string,
    handler: ItemOnObjectActionHook['handler'],
): ItemOnObjectActionHook & { type: 'item_on_object' } => ({ type: 'item_on_object', objectIds, itemIds, walkTo: true, handler });

/** The neighbours speak of the curse for as long as the player looks into it, and of everyday things else. */
const ofTheCurse: npcInteractionActionHandler = action =>
    stageOf(action.player) >= Stage.started && !isDone(action.player) ? askNeighbour(action) : PASS;

export default {
    pluginId: 'rs:spirits_of_the_elid_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 114,
            name: 'Spirits of the Elid',
            points: 2,
            journalHandler: SPIRITS_OF_THE_ELID_JOURNAL,
            varps: elidVarps,
            onComplete: {
                questCompleteWidget: {
                    title: 'You have completed Spirits of the Elid!',
                    pointsText: '2 Quest Points',
                    rewardText: ['8,000 Prayer XP', '1,000 Thieving XP', '1,000 Magic XP', "Access to Nardah's Shrine"],
                    itemId: gameId(STATUETTE),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('prayer', 8_000);
                    player.skills.addExp('thieving', 1_000);
                    player.skills.addExp('magic', 1_000);
                },
            },
        }),
    ],
    hooks: [
        // Nardah
        ...classicTalkHooks(MAYOR, QUEST_ID, talkToMayor),
        ...classicTalkHooks(GHASLOR, QUEST_ID, talkToGhaslor),
        ...classicTalkHooks(SHIRATTI, QUEST_ID, talkToShiratti),
        { type: 'npc_interaction', npcs: NEIGHBOURS, options: 'talk-to', walkTo: true, priority: 10, mayPass: true, handler: ofTheCurse },
        { type: 'item_on_npc', npcs: MAYOR, itemIds: KNIFE, walkTo: true, handler: knifeOnMayor },
        click([CUPBOARD, EMPTY_CUPBOARD], 'open', opensCupboard),
        click(OPEN_CUPBOARD, 'search', searchesCupboard),
        click(OPEN_EMPTY_CUPBOARD, 'search', searchesEmptyCupboard),
        click([OPEN_CUPBOARD, OPEN_EMPTY_CUPBOARD], 'shut', shutsCupboard),
        { type: 'item_on_item', items: [{ item1: NEEDLE, item2: TORN_TOP }], handler: mendsTop },
        { type: 'item_on_item', items: [{ item1: NEEDLE, item2: TORN_BOTTOMS }], handler: mendsBottoms },
        { type: 'item_on_item', items: [{ item1: KNIFE, item2: SHOES }], handler: cutsShoes },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BALLAD, options: 'read', handler: readsBallad },
        useOn('rs:object/10389', STATUETTE, statuetteOnPlinth),
        // The source of the river
        { ...useOn('rs:object/6382', ROPE, ropeOnRoot), approachRange: THROWS_AS_FAR },
        click('rs:object/10417', 'leave', leavesCave),
        click(ROBED_DOOR, 'open', opensRobedDoor),
        useOn(ROBED_DOOR, ANCESTRAL_KEY, opensRobedDoor),
        click(Object.keys(DOORS), 'open', triesGuardedDoor),
        click('rs:object/10399', 'clear', clearsSpikes),
        click('rs:object/10396', 'clear', clearsRocks),
        { type: 'npc_defeat', npcs: TARGET, handler: targetIsHit },
        click(LAKE_DOOR, 'open', opensLakeDoor),
        ...classicTalkHooks(SPIRITS, QUEST_ID, talkToSpirits),
        { type: 'area_leave', areas: CAVES, handler: ({ player }) => leavesGolem(player) },
        // The crevice
        useOn('rs:object/10416', ROPE, ropeOnCrevice),
        click('rs:object/10416', 'climb-down', climbsDown),
        click('rs:object/10434', 'climb', climbsUp),
        click('rs:object/10431', 'open', opensGeniesDoor),
        ...classicTalkHooks(GENIE, QUEST_ID, talkToGenie),
    ],
};
