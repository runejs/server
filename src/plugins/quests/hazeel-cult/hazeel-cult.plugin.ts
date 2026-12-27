import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToCeril } from './ceril';
import { talkToClivet } from './clivet';
import { alomoneIsKilled, talkToAlomone, talkToCultist } from './cult';
import { talkToClaus, talkToGuard, talkToHenryeta, talkToPhilipe } from './household';
import { talkToJones } from './jones';
import { CULT_JOURNAL } from './journal';
import {
    CHEST,
    CRATE,
    CUPBOARD,
    RANGE,
    WALL,
    knocksAtWall,
    opensCupboard,
    searchesChest,
    searchesCrate,
    searchesCupboard,
    shutsChest,
    shutsCupboard,
    triesChest,
    unlocksChest,
    usesOnRange,
} from './mansion';
import { CAVE, CAVE_STAIRS, RAFT, VALVES, boardsRaft, entersCave, leavesCave, turnsValve } from './sewers';
import { ALOMONE, CERIL, CHEST_KEY, CLAUS, CLIVET, COINS, CULTIST, GUARD, HENRYETA, JONES, PHILIPE, QUEST_ID, cultVarps } from './stages';

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const valves = Object.keys(VALVES).map(valve => object(Number(valve)));

export default {
    pluginId: 'rs:hazeel_cult_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 75,
            name: 'Hazeel Cult',
            points: 1,
            journalHandler: CULT_JOURNAL,
            varps: cultVarps,
            onComplete: {
                /** As on salmoneus.net's picture, kept on 10 February 2007. UNVERIFIED (CQ-118): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Hazeel Cult Quest!',
                    rewardText: ['2000 Coins', '1500 Thieving XP'],
                    itemId: gameId(COINS),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('thieving', 1500);
                    giveOrDrop(player, { itemId: gameId(COINS), amount: 2000 });
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(CERIL, QUEST_ID, talkToCeril),
        ...classicTalkHooks(JONES, QUEST_ID, talkToJones),
        ...classicTalkHooks(GUARD, QUEST_ID, talkToGuard),
        ...classicTalkHooks(PHILIPE, QUEST_ID, talkToPhilipe),
        ...classicTalkHooks(HENRYETA, QUEST_ID, talkToHenryeta),
        ...classicTalkHooks(CLAUS, QUEST_ID, talkToClaus),
        ...classicTalkHooks(CLIVET, QUEST_ID, talkToClivet),
        ...classicTalkHooks(CULTIST, QUEST_ID, talkToCultist),
        ...classicTalkHooks(ALOMONE, QUEST_ID, talkToAlomone),
        { type: 'npc_death', npcs: ALOMONE, handler: alomoneIsKilled },
        { ...clicked, objectIds: valves, options: 'turn-left', handler: turnsValve('left') },
        { ...clicked, objectIds: valves, options: 'turn-right', handler: turnsValve('right') },
        { ...clicked, objectIds: object(RAFT), options: 'board', handler: boardsRaft },
        { ...clicked, objectIds: object(CAVE), options: 'enter', scriptArriveDelay: true, handler: entersCave },
        { ...clicked, objectIds: object(CAVE_STAIRS), options: 'climb-up', handler: leavesCave },
        { ...clicked, objectIds: object(CUPBOARD.shut), options: 'open', scriptArriveDelay: true, handler: opensCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'search', handler: searchesCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'shut', scriptArriveDelay: true, handler: shutsCupboard },
        { ...clicked, objectIds: object(WALL), options: 'knock-at', handler: knocksAtWall },
        { ...clicked, objectIds: object(CHEST.shut), options: 'open', handler: triesChest },
        { type: 'item_on_object', objectIds: object(CHEST.shut), itemIds: CHEST_KEY, walkTo: true, handler: unlocksChest },
        { ...clicked, objectIds: object(CHEST.open), options: 'search', handler: searchesChest },
        { ...clicked, objectIds: object(CHEST.open), options: 'close', scriptArriveDelay: true, handler: shutsChest },
        { ...clicked, objectIds: object(CRATE), options: 'search', handler: searchesCrate },
        { type: 'item_on_object', objectIds: object(RANGE), walkTo: true, handler: usesOnRange },
    ],
};
