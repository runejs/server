import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { setPickupRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToBaraek } from './baraek';
import { openBlackArmDoor, openCupboard, searchCupboard, shutCupboard } from './black-arm-hideout';
import { BOOK_INTERFACE, NEXT_PAGE, PREVIOUS_PAGE, checkBookcase, readBook, turnPage } from './book';
import { talkToCurator } from './curator';
import { SHIELD_OF_ARRAV_JOURNAL } from './journal';
import { talkToKatrine } from './katrine';
import { certificateOnKingRoald, payReward, talkToKingRoald } from './king-roald';
import {
    climbOutOfHideout,
    closeChest,
    crossbowGuarded,
    keyOnWeaponStoreDoor,
    openChest,
    openHideoutDoor,
    openWeaponStoreDoor,
    searchChest,
    talkToWeaponsmaster,
} from './phoenix-hideout';
import { talkToReldoForArrav } from './reldo';
import {
    BARAEK,
    BOOK,
    CERTIFICATE,
    COINS,
    CURATOR,
    KATRINE,
    KING_ROALD,
    QUEST_ID,
    RELDO,
    REPORT,
    STRAVEN,
    TRAMP,
    WEAPONSMASTER,
    WEAPON_STORE_KEY,
} from './stages';
import { reportOnStraven, talkToStraven } from './straven';
import { talkToTramp } from './tramp';

setPickupRule('phoenix-crossbows', crossbowGuarded);

export default {
    pluginId: 'rs:shield_of_arrav_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 39,
            name: 'Shield of Arrav',
            points: 1,
            journalHandler: SHIELD_OF_ARRAV_JOURNAL,
            onComplete: {
                // 377's scroll: coins at zoom 250, and its reward line
                questCompleteWidget: {
                    // The game's own slip: a screenshot of early 2007 reads "1 Quest Points"
                    pointsText: `1 Quest Points`,
                    rewardText: ['600 coins'],
                    itemId: gameId(COINS),
                    modelZoom: 250,
                },
                giveRewards: payReward,
            },
        }),
    ],
    hooks: [
        // Reldo's menu is The Knight's Sword's; this answers first, for the book read and while this quest is under way
        {
            type: 'npc_interaction',
            npcs: RELDO,
            options: 'talk-to',
            walkTo: true,
            priority: 20,
            mayPass: true,
            handler: talkToReldoForArrav,
        },
        ...classicTalkHooks(BARAEK, QUEST_ID, talkToBaraek),
        ...classicTalkHooks(STRAVEN, QUEST_ID, talkToStraven),
        ...classicTalkHooks(TRAMP, QUEST_ID, talkToTramp),
        ...classicTalkHooks(KATRINE, QUEST_ID, talkToKatrine),
        ...classicTalkHooks(WEAPONSMASTER, QUEST_ID, talkToWeaponsmaster),
        ...classicTalkHooks(CURATOR, QUEST_ID, talkToCurator),
        ...classicTalkHooks(KING_ROALD, QUEST_ID, talkToKingRoald),
        { type: 'item_on_npc', npcs: STRAVEN, itemIds: REPORT, walkTo: true, handler: reportOnStraven },
        { type: 'item_on_npc', npcs: KING_ROALD, itemIds: CERTIFICATE, walkTo: true, handler: certificateOnKingRoald },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BOOK, options: 'read', handler: readBook },
        { type: 'widget_interaction', widgetIds: BOOK_INTERFACE, childIds: [PREVIOUS_PAGE, NEXT_PAGE], handler: turnPage },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2402',
            options: 'check',
            walkTo: true,
            scriptArriveDelay: true,
            handler: checkBookcase,
        },
        { type: 'object_interaction', objectIds: 'rs:object/2397', options: 'open', walkTo: true, handler: openHideoutDoor },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2403',
            options: 'open',
            walkTo: true,
            scriptArriveDelay: true,
            handler: openChest,
        },
        { type: 'object_interaction', objectIds: 'rs:object/2404', options: 'search', walkTo: true, handler: searchChest },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2404',
            options: 'close',
            walkTo: true,
            scriptArriveDelay: true,
            handler: closeChest,
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2405',
            options: 'climb-up',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbOutOfHideout,
        },
        { type: 'object_interaction', objectIds: 'rs:object/2398', options: 'open', walkTo: true, handler: openWeaponStoreDoor },
        { type: 'item_on_object', objectIds: 'rs:object/2398', itemIds: WEAPON_STORE_KEY, walkTo: true, handler: keyOnWeaponStoreDoor },
        { type: 'object_interaction', objectIds: 'rs:object/2399', options: 'open', walkTo: true, handler: openBlackArmDoor },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2400',
            options: 'open',
            walkTo: true,
            scriptArriveDelay: true,
            handler: openCupboard,
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2401',
            options: 'shut',
            walkTo: true,
            scriptArriveDelay: true,
            handler: shutCupboard,
        },
        { type: 'object_interaction', objectIds: 'rs:object/2401', options: 'search', walkTo: true, handler: searchCupboard },
    ],
};
