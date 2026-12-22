import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { climbDownIntoMeeting, frontDoor, openHallDoor, pushWall } from './fortress';
import { openEntrance, openMeetingDoor, talkToFortressGuard } from './fortress-guard';
import { readDossier } from './dossier';
import { BLACK_KNIGHTS_FORTRESS_JOURNAL } from './journal';
import { listenAtGrill, useOnHole } from './potion';
import { talkToSirAmik } from './sir-amik';
import { BROKEN_CAULDRON, FORTRESS_GUARD, QUEST_ID, SIR_AMIK, blackKnightsFortressVarps, payReward } from './stages';

/** 2009scape's finish: the Broken cauldron at zoom 230, and the coins in its words. */
const SCROLL_ZOOM = 230;

export default {
    pluginId: 'rs:black_knights_fortress_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 26,
            name: "Black Knights' Fortress",
            points: 3,
            journalHandler: BLACK_KNIGHTS_FORTRESS_JOURNAL,
            varps: blackKnightsFortressVarps,
            onComplete: {
                questCompleteWidget: {
                    title: `You have completed Black Knights' Fortress!`,
                    rewardText: ['2500 Coins'],
                    itemId: gameId(BROKEN_CAULDRON),
                    modelZoom: SCROLL_ZOOM,
                },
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
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: 'rs:dossier',
            options: 'read',
            handler: readDossier,
            cancelOtherActions: false,
        },
        // Every item: the hole has a line for whatever is used on it
        // No items named: whatever is used on the hole
        { type: 'item_on_object', objectIds: 'rs:object/2336', walkTo: true, handler: useOnHole },
    ],
};
