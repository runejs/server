import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { BONZO, paysBonzo, talkToBonzo } from './bonzo';
import { DWARVES, givesAnotherTrophy, goesDownStairs, goesUpStairs, talkToDwarf } from './dwarves';
import { DAVE, JOSHUA, Spot, baitsSpot, searchesPipe, usesOnPipe } from './fishing';
import { Gate, MORRIS, goesThroughGate, offersHints, talkToDave, talkToJoshua, talkToMorris } from './ground';
import { CONTEST_JOURNAL } from './journal';
import { QUEST_ID, TROPHY, contestVarps } from './stages';
import { AS_SEEN, STRANGER, standsForSome, talkToStranger } from './stranger';

offersHints();

const object = (objectId: number) => `rs:object/${objectId}` as const;
/** From how far off the pipe is used, over the water before it (the OSRS wiki's Wall Pipe). */
const PIPE_REACH = 3;
/** UNVERIFIED (MF-195): that Search and Use from further off do nothing at all there, "Nothing interesting happens.", is left out: a walk is taken instead. */
const pipe = { objectIds: 'rs:object/41', walkTo: true, approachRange: PIPE_REACH } as const;
const stairs = { type: 'object_interaction', walkTo: true } as const;
const [DOWN, UP] = [
    [55, 57],
    [54, 56],
];

export default {
    pluginId: 'rs:fishing_contest_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 64,
            name: 'Fishing Contest',
            points: 1,
            journalHandler: CONTEST_JOURNAL,
            varps: contestVarps,
            onComplete: {
                /** As on OSRS's picture of 1 March 2013. UNVERIFIED (MF-195): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Fishing Competition Quest!',
                    rewardText: ['2437 Fishing XP', 'Access to Tunnel shortcut'],
                    itemId: gameId(TROPHY),
                    // Measured beside the RuneScape wiki's picture of 20 May 2007, 38 by 45 pixels of gold: 260 drew 57 by 68
                    modelZoom: 180,
                    jingle: 'rs:quest_complete_1',
                },
                /** Jagex's page 1789, 2 November 2006. */
                giveRewards: (player: Player): void => player.skills.addExp('fishing', 2437.5),
            },
        }),
    ],
    hooks: [
        { type: 'npc_init', npcs: STRANGER, handler: standsForSome },
        ...classicTalkHooks(DWARVES, QUEST_ID, talkToDwarf),
        ...classicTalkHooks(BONZO, QUEST_ID, talkToBonzo),
        ...classicTalkHooks(AS_SEEN, QUEST_ID, talkToStranger),
        ...classicTalkHooks(DAVE, QUEST_ID, talkToDave),
        ...classicTalkHooks(JOSHUA, QUEST_ID, talkToJoshua),
        { type: 'npc_interaction', npcs: MORRIS, options: 'talk-to', walkTo: true, priority: -10, mayPass: true, handler: talkToMorris },
        { type: 'npc_interaction', npcs: BONZO, options: 'pay', walkTo: true, handler: paysBonzo },
        { type: 'npc_interaction', npcs: Object.values(Spot), options: 'bait', walkTo: true, handler: baitsSpot },
        { type: 'item_on_npc', npcs: DWARVES, itemIds: TROPHY, walkTo: true, handler: givesAnotherTrophy },
        { type: 'object_interaction', ...pipe, options: 'search', handler: searchesPipe },
        { type: 'item_on_object', ...pipe, handler: usesOnPipe },
        {
            type: 'object_interaction',
            objectIds: [Gate.left, Gate.right].map(object),
            options: 'open',
            walkTo: true,
            handler: goesThroughGate,
        },
        { ...stairs, objectIds: DOWN.map(object), options: 'climb-down', handler: goesDownStairs },
        { ...stairs, objectIds: UP.map(object), options: 'climb-up', handler: goesUpStairs },
    ],
};
