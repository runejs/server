import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { offerAtDuke } from '@plugins/quests/rune-mysteries/duke-horacio';
import { heroesArmourRule } from './armour';
import { talkToBentnozeForDragonSlayer } from './bentnoze';
import { closeChest, openChest, searchChest } from './chests';
import { climbDownRockOpening, climbRope, elvargDied, openLeftGate, openRightGate, openSecretWall } from './crandor';
import { joinPieces, studyMap } from './crandor-map';
import { offersShield, shieldBranch } from './duke-horacio';
import { MINE_CHEST, openMagicDoor } from './dwarven-mine';
import { talkToGuildmaster } from './guildmaster';
import { DRAGON_SLAYER_JOURNAL } from './journal';
import { talkToJenkins, talkToKlarense } from './klarense';
import { boardShip, climbDownIntoHold, climbUpToDeck, leaveShip, plankOnHole, repairHole } from './lady-lumbridge';
import {
    MELZARS_CHEST,
    climbBrokenLadder,
    climbDownToCellar,
    keyOnColouredDoor,
    mazeCreatureDied,
    mazeKeyOnFrontDoor,
    openColouredDoor,
    openExitDoor,
    openFrontDoor,
} from './melzars-maze';
import { mapOnNed, talkToNedForDragonSlayer, talkToShipNed } from './ned';
import { talkToOracle } from './oracle';
import { talkToOziach, tradeWithOziach } from './oziach';
import {
    BENTNOZE,
    BLUE_KEY,
    CRANDOR_MAP,
    ELVARG,
    GREEN_KEY,
    GUILDMASTER,
    JENKINS,
    KLARENSE,
    MAGENTA_KEY,
    MAZE_DEMON,
    MAZE_GHOST,
    MAZE_KEY,
    MAZE_RAT,
    MAZE_SKELETON,
    MAZE_ZOMBIE,
    MELZAR,
    MELZARS_MAP_PART,
    MINE_MAP_PART,
    NED,
    ORACLE,
    ORANGE_KEY,
    OZIACH,
    PLANK,
    QUEST_ID,
    RED_KEY,
    REWARD_XP,
    RUNE_PLATEBODY,
    SHIP_NED,
    Stage,
    WORMBRAIN,
    WORMBRAINS_MAP_PART,
    YELLOW_KEY,
} from './stages';
import { talkToWormbrain, wormbrainAttackRule, wormbrainDied } from './wormbrain';

setAttackRule('dragon-slayer-wormbrain', wormbrainAttackRule);
setEquipRule('dragon-slayer-heroes-armour', heroesArmourRule);

/** Every stage the quest's own hooks answer at, so they stand in for the general ones (a shop's trade, the Duke's talk). */
const EVERY_STAGE = [
    Stage.notStarted,
    Stage.spokenToGuildmaster,
    Stage.spokenToOziach,
    Stage.boughtShip,
    Stage.repairedShip,
    Stage.nedGivenMap,
    Stage.sailedToCrandor,
    'complete' as const,
];

/** The stages from Oziach on: the Duke may have a shield for the player. */
const FROM_OZIACH = EVERY_STAGE.filter(stage => stage === 'complete' || stage >= Stage.spokenToOziach);

// The Duke's anti-dragon shield, first in his own menu while it is to be had
offerAtDuke(QUEST_ID, player => (offersShield(player) ? shieldBranch(player) : []));

export default {
    pluginId: 'rs:dragon_slayer_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            // The 435's quest list has Dragon Slayer on line 30, between Doric's Quest and The Restless Ghost
            questTabId: 30,
            name: 'Dragon Slayer',
            points: 2,
            journalHandler: DRAGON_SLAYER_JOURNAL,
            onComplete: {
                // As salmoneus.net's screenshot of February 2007 has it, the long line broken where it breaks
                questCompleteWidget: {
                    rewardText: ['Ability to wear Rune', 'Platebody', '18,650 Strength XP', '18,650 Defence XP'],
                    itemId: gameId(RUNE_PLATEBODY),
                    modelZoom: 220,
                },
                // stat_advance(strength, 186500) and stat_advance(defence, 186500)
                giveRewards: (player: Player): void => {
                    player.skills.strength.addExp(REWARD_XP);
                    player.skills.defence.addExp(REWARD_XP);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(GUILDMASTER, QUEST_ID, talkToGuildmaster),
        ...classicTalkHooks(OZIACH, QUEST_ID, talkToOziach),
        ...classicTalkHooks(ORACLE, QUEST_ID, talkToOracle),
        ...classicTalkHooks(KLARENSE, QUEST_ID, talkToKlarense),
        ...classicTalkHooks(JENKINS, QUEST_ID, talkToJenkins),
        // Talked to through his cell's bars: Lost City's [apnpc1,wormbrain], the game's approach range (10) with a
        // clear line of sight
        ...classicTalkHooks(WORMBRAIN, QUEST_ID, talkToWormbrain, { approachRange: 10 }),
        ...classicTalkHooks(SHIP_NED, QUEST_ID, talkToShipNed),
        // Oziach's shop is shut until the dragon is dead: at every stage this answers Trade instead of the shops'
        {
            type: 'npc_interaction',
            npcs: OZIACH,
            options: 'trade',
            walkTo: true,
            questRequirement: { questId: QUEST_ID, stages: EVERY_STAGE },
            handler: tradeWithOziach,
        },
        // The Duke's menu is Rune Mysteries'; from Oziach on this answers instead, with the shield in it while there
        // is one for the player, and as Rune Mysteries' Duke otherwise
        // Ahead of Prince Ali Rescue's Ned and Goblin Diplomacy's generals, passing to them when this quest has nothing
        {
            type: 'npc_interaction',
            npcs: NED,
            options: 'talk-to',
            walkTo: true,
            priority: 20,
            mayPass: true,
            handler: talkToNedForDragonSlayer,
        },
        { type: 'item_on_npc', npcs: NED, itemIds: CRANDOR_MAP, walkTo: true, handler: mapOnNed },
        {
            type: 'npc_interaction',
            npcs: BENTNOZE,
            options: 'talk-to',
            walkTo: true,
            priority: 20,
            mayPass: true,
            handler: talkToBentnozeForDragonSlayer,
        },
        { type: 'npc_death', npcs: WORMBRAIN, handler: wormbrainDied },
        { type: 'npc_death', npcs: [MAZE_RAT, MAZE_GHOST, MAZE_SKELETON, MAZE_ZOMBIE, MELZAR, MAZE_DEMON], handler: mazeCreatureDied },
        { type: 'npc_death', npcs: ELVARG, handler: elvargDied },
        // The map
        {
            type: 'item_interaction',
            itemIds: [MELZARS_MAP_PART, WORMBRAINS_MAP_PART, MINE_MAP_PART, CRANDOR_MAP],
            widgets: widgets.inventory,
            options: 'study',
            handler: studyMap,
        },
        {
            type: 'item_on_item',
            items: [
                { item1: MELZARS_MAP_PART, item2: WORMBRAINS_MAP_PART },
                { item1: MELZARS_MAP_PART, item2: MINE_MAP_PART },
                { item1: WORMBRAINS_MAP_PART, item2: MINE_MAP_PART },
            ],
            handler: joinPieces,
        },
        // Melzar's Maze: the front door, the exit, the coloured doors, the broken ladders, the cellar and the chest
        { type: 'object_interaction', objectIds: 'rs:object/2595', options: 'open', walkTo: true, handler: openFrontDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2595', itemIds: MAZE_KEY, walkTo: true, handler: mazeKeyOnFrontDoor },
        { type: 'object_interaction', objectIds: 'rs:object/2602', options: 'open', walkTo: true, handler: openExitDoor },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/2596', 'rs:object/2597', 'rs:object/2598', 'rs:object/2599', 'rs:object/2600', 'rs:object/2601'],
            options: 'open',
            walkTo: true,
            handler: openColouredDoor,
        },
        { type: 'item_on_object', objectIds: 'rs:object/2596', itemIds: RED_KEY, walkTo: true, handler: keyOnColouredDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2597', itemIds: ORANGE_KEY, walkTo: true, handler: keyOnColouredDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2598', itemIds: YELLOW_KEY, walkTo: true, handler: keyOnColouredDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2599', itemIds: BLUE_KEY, walkTo: true, handler: keyOnColouredDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2600', itemIds: MAGENTA_KEY, walkTo: true, handler: keyOnColouredDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2601', itemIds: GREEN_KEY, walkTo: true, handler: keyOnColouredDoor },
        { type: 'object_interaction', objectIds: 'rs:object/1752', options: 'climb-up', walkTo: true, handler: climbBrokenLadder },
        { type: 'object_interaction', objectIds: 'rs:object/2605', options: 'climb-down', walkTo: true, handler: climbDownToCellar },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2603',
            options: 'open',
            walkTo: true,
            scriptArriveDelay: true,
            handler: openChest(MELZARS_CHEST),
        },
        { type: 'object_interaction', objectIds: 'rs:object/2604', options: 'search', walkTo: true, handler: searchChest(MELZARS_CHEST) },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2604',
            options: 'close',
            walkTo: true,
            scriptArriveDelay: true,
            handler: closeChest(MELZARS_CHEST),
        },
        // The Dwarven Mine's magic door and its chest
        { type: 'object_interaction', objectIds: 'rs:object/2586', options: 'open', walkTo: true, handler: openMagicDoor },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2587',
            options: 'open',
            walkTo: true,
            scriptArriveDelay: true,
            handler: openChest(MINE_CHEST),
        },
        { type: 'object_interaction', objectIds: 'rs:object/2588', options: 'search', walkTo: true, handler: searchChest(MINE_CHEST) },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2588',
            options: 'close',
            walkTo: true,
            scriptArriveDelay: true,
            handler: closeChest(MINE_CHEST),
        },
        // The Lady Lumbridge: her gangplanks, the ladders between her deck and her hold, and the hole
        { type: 'object_interaction', objectIds: 'rs:object/2593', options: 'cross', walkTo: true, handler: boardShip },
        { type: 'object_interaction', objectIds: 'rs:object/2594', options: 'cross', walkTo: true, handler: leaveShip },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2590',
            options: 'climb-down',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbDownIntoHold,
        },
        { type: 'object_interaction', objectIds: 'rs:object/2592', options: 'climb-up', walkTo: true, handler: climbUpToDeck },
        { type: 'object_interaction', objectIds: 'rs:object/2589', options: 'repair', walkTo: true, handler: repairHole },
        { type: 'item_on_object', objectIds: 'rs:object/2589', itemIds: PLANK, walkTo: true, handler: plankOnHole },
        // Crandor: the rock opening and the rope, the secret wall to Karamja, and Elvarg's gates
        { type: 'object_interaction', objectIds: 'rs:object/2609', options: 'climb-down', walkTo: true, handler: climbDownRockOpening },
        { type: 'object_interaction', objectIds: 'rs:object/2610', options: 'climb', walkTo: true, handler: climbRope },
        { type: 'object_interaction', objectIds: 'rs:object/2606', options: 'open', walkTo: true, handler: openSecretWall },
        { type: 'object_interaction', objectIds: 'rs:object/2607', options: 'open', walkTo: true, handler: openRightGate },
        { type: 'object_interaction', objectIds: 'rs:object/2608', options: 'open', walkTo: true, handler: openLeftGate },
    ],
};
