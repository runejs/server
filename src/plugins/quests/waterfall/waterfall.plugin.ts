import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToAlmera } from './almera';
import { readBook, searchBookcase } from './book';
import {
    amuletOnGlarial,
    ashesInChalice,
    backToTheLedge,
    keyOnFallsDoor,
    openFallsDoor,
    runeOnPillar,
    searchFallsCrate,
    takeTreasure,
} from './falls';
import { talkToGerald } from './gerald';
import { keyOnGate, openGate, searchKeyCrate, talkToGolrie } from './golrie';
import { talkToHadley } from './hadley';
import { talkToHudon } from './hudon';
import { WATERFALL_JOURNAL } from './journal';
import { boardRaft, climbTree, getInBarrel, openLedgeDoor, ropeOnRock, ropeOnTree, swimFromTheBank, swimToRock } from './river';
import { AMULET, BOOK, FALLS_KEY, GOLRIES_KEY, PEBBLE, QUEST_ID, ROPE, URN, fallsVarps } from './stages';
import { openChest, pebbleOnTombstone, readTombstone, searchChest, searchCoffin, shutChest } from './tomb';

const REWARD_XP = 13_750;
const REWARDS: [itemKey: string, amount: number][] = [
    ['rs:diamond', 1],
    ['rs:diamond', 1],
    ['rs:gold_bar', 1],
    ['rs:gold_bar', 1],
    ['rs:mithril_seeds', 40],
];

const Thing = {
    raft: 1987,
    bookcase: 1989,
    keyCrate: 1990,
    golriesGate: 1991,
    tombstone: 1992,
    coffin: 1993,
    chest: 1994,
    openChest: 1995,
    rock: 1996,
    bank: 10283,
    fallsCrate: 1999,
    wayOut: 2000,
    fallsDoor: 2002,
    pillar: 2004,
    glarial: 2006,
    ledge: [2010, 2011, 2012],
    chalice: 2014,
    tree: 2020,
    barrel: 2022,
} as const;

/** The rock is spoken of, and roped, from as far as it can be clicked. */
const FROM_AFAR = 20;
/** Hudon is called to over the water. */
const OVER_THE_WATER = 10;

const refs = (ids: number | readonly number[]) => [ids].flat().map(id => `rs:object/${id}` as const);

const click = (
    ids: number | readonly number[],
    options: string,
    handler: objectInteractionActionHandler,
    more: Partial<ObjectInteractionActionHook> = {},
): ObjectInteractionActionHook => ({ type: 'object_interaction', objectIds: refs(ids), options, walkTo: true, handler, ...more });

const useOn = (
    id: number,
    itemIds: string | undefined,
    handler: ItemOnObjectActionHook['handler'],
    more: Partial<ItemOnObjectActionHook> = {},
): ItemOnObjectActionHook => ({ type: 'item_on_object', objectIds: refs(id), itemIds, walkTo: true, handler, ...more });

export default {
    pluginId: 'rs:waterfall_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 129,
            name: 'Waterfall Quest',
            points: 1,
            journalHandler: WATERFALL_JOURNAL,
            varps: fallsVarps,
            onComplete: {
                questCompleteWidget: {
                    // salmoneus.net's screenshot, kept 8 December 2006: nothing of the seeds
                    title: 'You have completed the Waterfall Quest!',
                    rewardText: ['13,750 Strength XP', '13,750 Attack XP', '2 diamonds', '2 gold bars'],
                    itemId: gameId('rs:diamond'),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_3',
                },
                giveRewards: (player: Player): void => {
                    REWARDS.forEach(([key, amount]) => giveOrDrop(player, { itemId: gameId(key), amount }));
                    player.skills.addExp('attack', REWARD_XP);
                    player.skills.addExp('strength', REWARD_XP);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks('rs:almera', QUEST_ID, talkToAlmera),
        ...classicTalkHooks('rs:hudon', QUEST_ID, talkToHudon, { approachRange: OVER_THE_WATER }),
        ...classicTalkHooks('rs:gerald', QUEST_ID, talkToGerald),
        ...classicTalkHooks('rs:hadley', QUEST_ID, talkToHadley),
        ...classicTalkHooks('rs:golrie', QUEST_ID, talkToGolrie),
        // The river
        click(Thing.raft, 'board', boardRaft),
        click(Thing.rock, 'swim to', swimToRock, { approachRange: FROM_AFAR }),
        click(Thing.bank, 'swim', swimFromTheBank),
        useOn(Thing.rock, ROPE, ropeOnRock, { approachRange: FROM_AFAR }),
        click(Thing.tree, 'climb', climbTree, { scriptArriveDelay: true }),
        useOn(Thing.tree, ROPE, ropeOnTree),
        click(Thing.barrel, 'get in', getInBarrel),
        click(Thing.ledge, 'open', openLedgeDoor),
        // The book, Golrie's key and his gate
        click(Thing.bookcase, 'search', searchBookcase),
        { type: 'item_interaction', itemIds: BOOK, widgets: widgets.inventory, options: 'read', handler: readBook },
        click(Thing.keyCrate, 'search', searchKeyCrate),
        click(Thing.golriesGate, 'open', openGate),
        useOn(Thing.golriesGate, GOLRIES_KEY, keyOnGate),
        // Glarial's tomb
        click(Thing.tombstone, 'read', readTombstone),
        useOn(Thing.tombstone, PEBBLE, pebbleOnTombstone),
        click(Thing.coffin, 'search', searchCoffin),
        click(Thing.chest, 'open', openChest, { scriptArriveDelay: true }),
        click(Thing.openChest, 'search', searchChest),
        click(Thing.openChest, 'shut', shutChest, { scriptArriveDelay: true }),
        // Behind the falls
        click(Thing.fallsCrate, 'search', searchFallsCrate),
        click(Thing.wayOut, 'open', backToTheLedge),
        click(Thing.fallsDoor, 'open', openFallsDoor),
        useOn(Thing.fallsDoor, FALLS_KEY, keyOnFallsDoor),
        useOn(Thing.pillar, undefined, runeOnPillar),
        useOn(Thing.glarial, AMULET, amuletOnGlarial),
        click(Thing.chalice, 'take treasure', takeTreasure),
        useOn(Thing.chalice, URN, ashesInChalice),
    ],
};
