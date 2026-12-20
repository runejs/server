import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { isPlayer } from '@engine/world/actor/util';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { approach, leftArena, npcDied, openArenaDoor } from './arena';
import { talkToGeneral } from './general-khazard';
import { talkToHengrad } from './hengrad';
import { talkToJeremyInArena, talkToJeremyInCell } from './jeremy-servil';
import { FIGHT_ARENA_JOURNAL } from './journal';
import { talkToJustin } from './justin-servil';
import { talkToBarman } from './khazard-barman';
import { openPrisonDoor, talkToDrunkGuard, talkToGuard, talkToHouseGuard, talkToTownGuard } from './khazard-guards';
import { payReward, talkToLadyServil } from './lady-servil';
import { talkToLocal } from './local';
import { talkToFightslave, talkToJoe, talkToKelvin } from './fightslaves';
import { closeChest, keysOnJeremysCell, keysOnPrisonCell, openChest, openJeremysCell, openPrisonCell, searchChest } from './prison';
import {
    ARENA,
    BARMAN,
    BOUNCER,
    CELL_KEYS,
    COINS,
    DRUNK_GUARD,
    FIGHTSLAVE,
    GENERAL_KHAZARD,
    GUARD,
    HENGRAD,
    HOUSE_GUARD,
    JEREMY,
    JEREMY_IN_ARENA,
    JOE,
    JUSTIN,
    KELVIN,
    LADY_SERVIL,
    LOCAL,
    OGRE,
    QUEST_ID,
    QUEST_POINTS,
    REWARD_ATTACK_XP,
    REWARD_THIEVING_XP,
    SCORPION,
    TOWN_GUARD,
    inArena,
} from './stages';

const died: npcDeathActionHandler = ({ npc, killer }) => {
    if (killer && isPlayer(killer)) {
        npcDied(npc, killer);
    }
};

const left: areaLeaveActionHandler = ({ player, to }) => {
    if (!inArena(to)) {
        leftArena(player);
    }
};

export default {
    pluginId: 'rs:fight_arena_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            // The 435's quest list has Fight Arena on line 63, between The Feud and Fishing Contest
            questTabId: 63,
            name: 'Fight Arena',
            points: QUEST_POINTS,
            journalHandler: FIGHT_ARENA_JOURNAL,
            onComplete: {
                // 377's scroll: coins at zoom 250, and its reward lines
                questCompleteWidget: {
                    rewardText: ['12175 Attack XP', '2175 Thieving XP', '1,000 Coins'],
                    itemId: gameId(COINS),
                    modelZoom: 250,
                },
                giveRewards: (player: Player): void => {
                    player.skills.attack.addExp(REWARD_ATTACK_XP);
                    player.skills.thieving.addExp(REWARD_THIEVING_XP);
                    payReward(player);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(LADY_SERVIL, QUEST_ID, talkToLadyServil),
        ...classicTalkHooks(GUARD, QUEST_ID, talkToGuard),
        ...classicTalkHooks(DRUNK_GUARD, QUEST_ID, talkToDrunkGuard),
        ...classicTalkHooks(HOUSE_GUARD, QUEST_ID, talkToHouseGuard),
        ...classicTalkHooks(TOWN_GUARD, QUEST_ID, talkToTownGuard),
        ...classicTalkHooks(BARMAN, QUEST_ID, talkToBarman),
        ...classicTalkHooks(JEREMY_IN_ARENA, QUEST_ID, talkToJeremyInArena),
        ...classicTalkHooks(JUSTIN, QUEST_ID, talkToJustin),
        ...classicTalkHooks(GENERAL_KHAZARD, QUEST_ID, talkToGeneral),
        ...classicTalkHooks(LOCAL, QUEST_ID, talkToLocal),
        // The prisoners answer through their cells' bars (377's apnpc1 and p_aprange(2))
        { type: 'npc_interaction', npcs: JEREMY, options: 'talk-to', walkTo: false, handler: approach(talkToJeremyInCell) },
        { type: 'npc_interaction', npcs: HENGRAD, options: 'talk-to', walkTo: false, handler: approach(talkToHengrad) },
        { type: 'npc_interaction', npcs: FIGHTSLAVE, options: 'talk-to', walkTo: false, handler: approach(talkToFightslave) },
        { type: 'npc_interaction', npcs: JOE, options: 'talk-to', walkTo: false, handler: approach(talkToJoe) },
        { type: 'npc_interaction', npcs: KELVIN, options: 'talk-to', walkTo: false, handler: approach(talkToKelvin) },
        // The guard's chest with the armour
        {
            type: 'object_interaction',
            objectIds: 'rs:object/75',
            options: 'open',
            walkTo: true,
            scriptArriveDelay: true,
            handler: openChest,
        },
        { type: 'object_interaction', objectIds: 'rs:object/76', options: 'search', walkTo: true, handler: searchChest },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/76',
            options: 'close',
            walkTo: true,
            scriptArriveDelay: true,
            handler: closeChest,
        },
        // The prison's outer doors, the arena's door, and the cells
        { type: 'object_interaction', objectIds: 'rs:object/81', options: 'open', walkTo: true, handler: openPrisonDoor },
        { type: 'object_interaction', objectIds: 'rs:object/82', options: 'open', walkTo: true, handler: openArenaDoor },
        { type: 'object_interaction', objectIds: 'rs:object/79', options: 'open', walkTo: true, handler: openPrisonCell },
        { type: 'object_interaction', objectIds: 'rs:object/80', options: 'open', walkTo: true, handler: openJeremysCell },
        { type: 'item_on_object', objectIds: 'rs:object/79', itemIds: CELL_KEYS, walkTo: true, handler: keysOnPrisonCell },
        { type: 'item_on_object', objectIds: 'rs:object/80', itemIds: CELL_KEYS, walkTo: true, handler: keysOnJeremysCell },
        // The fights: the kills that count, and leaving the arena floor
        { type: 'npc_death', npcs: [OGRE, SCORPION, BOUNCER, GENERAL_KHAZARD], handler: died },
        { type: 'area_leave', areas: ARENA, handler: left },
    ],
};
