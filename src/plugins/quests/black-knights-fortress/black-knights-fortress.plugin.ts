import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { climbDownIntoMeeting, frontDoor, openHallDoor, pushWall } from './fortress';
import { openEntrance, openMeetingDoor, talkToFortressGuard } from './fortress-guard';
import { BLACK_KNIGHTS_FORTRESS_JOURNAL } from './journal';
import { cabbageDownHole, listenAtGrill } from './potion';
import { talkToSirAmik } from './sir-amik';
import { CABBAGE, COINS, DRAYNOR_CABBAGE, FORTRESS_GUARD, QUEST_ID, SIR_AMIK, payReward } from './stages';

export default {
    pluginId: 'rs:black_knights_fortress_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 26,
            name: "Black Knights' Fortress",
            points: 3,
            journalHandler: BLACK_KNIGHTS_FORTRESS_JOURNAL,
            onComplete: {
                // 2004scape's send_quest_complete: coins on the scroll at zoom 250; the reward line is Lost City 377's
                questCompleteWidget: { rewardText: ['2,500 Coins'], itemId: gameId(COINS), modelZoom: 250 },
                giveRewards: payReward,
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(SIR_AMIK, QUEST_ID, talkToSirAmik),
        ...classicTalkHooks(FORTRESS_GUARD, QUEST_ID, talkToFortressGuard),
        { type: 'object_interaction', objectIds: ['rs:object/73', 'rs:object/74'], options: 'open', walkTo: true, handler: frontDoor },
        { type: 'object_interaction', objectIds: 'rs:object/2337', options: 'open', walkTo: true, handler: openEntrance },
        { type: 'object_interaction', objectIds: 'rs:object/2338', options: 'open', walkTo: true, handler: openMeetingDoor },
        { type: 'object_interaction', objectIds: 'rs:object/2339', options: 'open', walkTo: true, handler: openHallDoor },
        { type: 'object_interaction', objectIds: 'rs:object/2341', options: 'push', walkTo: true, handler: pushWall },
        { type: 'object_interaction', objectIds: 'rs:object/2342', options: 'listen-at', walkTo: true, handler: listenAtGrill },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/17160',
            options: 'climb-down',
            walkTo: true,
            // 2004scape's loc_1749 waits the arrive delay itself, as the fortress's other ladders do
            scriptArriveDelay: true,
            handler: climbDownIntoMeeting,
        },
        {
            type: 'item_on_object',
            objectIds: 'rs:object/2336',
            itemIds: [CABBAGE, DRAYNOR_CABBAGE],
            walkTo: true,
            handler: cabbageDownHole,
        },
    ],
};
