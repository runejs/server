import type { ItemInteractionActionHook, itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcActionHook } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { ANA, diesWithAna, looksAtBarrel, talkToAna, usesOnAna, watchesOverBarrel } from './ana';
import {
    ON_SHABIM,
    SHABIM,
    TENT_DOOR,
    TENT_GUARD,
    holdsOutToShabim,
    opensTent,
    showsPlansToGuard,
    talkToShabim,
    talkToTentGuard,
} from './bedabin';
import { BUCKET, FRUIT, holdsOutFruit, looksAtBucket, talkToGuard, usesBucket } from './camp-guards';
import { CAPTAIN, attacksCaptain, talkToCaptain } from './captain';
import { ANVIL, TIP_ON_FEATHER, attachesFeathers, readsPlans, triesAnvil, usesOnAnvil } from './darts';
import { CAMEL, FOOTPRINTS, SCARF, inspectsCactus, looksAtFootprints, searchesFootprints, talksToCamel } from './desert';
import { DRIVER, talkToDriver } from './driver';
import { CLIFF, ROCK, WINDOW, bendsBars, climbsCliff, climbsRock, dropsDown, escapes } from './escape';
import {
    CAVE,
    CELL_DOOR,
    CELL_KEYS,
    GATE,
    GOOD_MINE,
    MINE_DOORS,
    PRISON_GATE,
    WAY_UP,
    bothOf,
    leavesMine,
    opensGate,
    opensGoodMine,
    opensMine,
    opensPrison,
    searchesGate,
    searchesGoodMine,
    searchesPrison,
    triesCellDoor,
    unlocksCell,
    walksThroughCave,
    watchesMine,
} from './gates';
import { CAMP_WATCH, GUARDS, MERCENARIES, watchesAtLogin } from './guards';
import { IRENA, talkToIrena } from './irena';
import { TOURIST_TRAP_JOURNAL } from './journal';
import { attacksMan, talkToMercenary } from './mercenaries';
import { BOOKCASES, CHEST, DESK, SIAD, opensChest, searchesBooks, searchesDesk, talkToSiad } from './siad';
import { PLANNER, SLAVES, complains, swingsPick, talkToPlanner, talkToSlave, warns } from './slave';
import { ANA_IN_BARREL, BEDABIN_KEY, DART, IRON_KEY, METAL_KEY, PLANS, QUEST_ID, touristTrapVarps } from './stages';
import {
    CART,
    EMPTY_BARREL,
    FULL_BARREL,
    HAULED_BARREL,
    WAGON,
    WINCH,
    looksAtCart,
    looksAtWagon,
    looksAtWinch,
    looksInEmpty,
    looksInFull,
    looksInHauled,
    operatesWinch,
    putsAnaInCart,
    putsAnaOnWagon,
    searchesCart,
    searchesEmpty,
    searchesFull,
    searchesHauled,
    searchesWagon,
} from './works';

watchesOverBarrel();

const refs = (ids: number | readonly number[]) => [ids].flat().map(id => `rs:object/${id}` as const);
const click = (ids: number | readonly number[], options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds: refs(ids),
    options,
    walkTo: true,
    handler,
});
const useOn = (
    ids: number | readonly number[],
    itemIds: string | string[],
    handler: ItemOnObjectActionHook['handler'],
): ItemOnObjectActionHook => ({
    type: 'item_on_object',
    objectIds: refs(ids),
    itemIds,
    walkTo: true,
    handler,
});
const holdOut = (npcs: string | string[], itemIds: string | string[], handler: ItemOnNpcActionHook['handler']): ItemOnNpcActionHook => ({
    type: 'item_on_npc',
    npcs,
    itemIds,
    walkTo: true,
    handler,
});
/** Ahead of the fight itself, which has its turn if this passes. */
const attack = (npcs: string | string[], handler: NpcInteractionActionHook['handler']) => ({
    type: 'npc_interaction' as const,
    npcs,
    options: 'attack',
    priority: 10,
    mayPass: true,
    handler,
});
const inPack = (itemIds: string, options: string, handler: itemInteractionActionHandler): ItemInteractionActionHook => ({
    type: 'item_interaction',
    widgets: widgets.inventory,
    itemIds,
    options,
    handler,
});

export default {
    pluginId: 'rs:the_tourist_trap',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 121,
            name: 'The Tourist Trap',
            points: 2,
            journalHandler: TOURIST_TRAP_JOURNAL,
            varps: touristTrapVarps,
            onComplete: {
                /**
                 * As on the RuneScape wiki's picture of 27 January 2008, and Old School's of 17 March 2013, with the dart measured on them.
                 * UNVERIFIED (MF-201 t): the jingle, which nobody has heard. A film of the end would settle it.
                 */
                questCompleteWidget: {
                    title: 'You have completed the Tourist Trap Quest!',
                    rewardText: [
                        '4650 XP in each of two skills',
                        'Ability to make throwing darts',
                        'Access to desert mining camp',
                        'mithril and adamantite rocks.',
                    ],
                    itemId: gameId(DART),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(IRENA, QUEST_ID, talkToIrena),
        ...classicTalkHooks(CAPTAIN, QUEST_ID, talkToCaptain),
        ...classicTalkHooks(MERCENARIES, QUEST_ID, talkToMercenary),
        ...classicTalkHooks(GUARDS, QUEST_ID, talkToGuard),
        ...classicTalkHooks(PLANNER, QUEST_ID, talkToPlanner),
        ...classicTalkHooks(SLAVES, QUEST_ID, talkToSlave),
        ...classicTalkHooks(SHABIM, QUEST_ID, talkToShabim),
        ...classicTalkHooks(TENT_GUARD, QUEST_ID, talkToTentGuard),
        ...classicTalkHooks(SIAD, QUEST_ID, talkToSiad),
        ...classicTalkHooks(ANA, QUEST_ID, talkToAna),
        ...classicTalkHooks(DRIVER, QUEST_ID, talkToDriver),
        attack(CAPTAIN, attacksCaptain),
        attack([...MERCENARIES, ...GUARDS], attacksMan),
        holdOut(GUARDS, FRUIT, holdsOutFruit),
        holdOut(SHABIM, ON_SHABIM, holdsOutToShabim),
        holdOut(TENT_GUARD, PLANS, showsPlansToGuard),
        { type: 'item_on_npc', npcs: ANA, walkTo: true, handler: usesOnAna },

        { type: 'npc_init', npcs: SLAVES, handler: swingsPick },
        { type: 'npc_init', npcs: SLAVES, handler: complains },
        { type: 'npc_init', npcs: 'rs:male_slave', handler: warns },
        { type: 'player_death_rules', priority: -100, handler: diesWithAna },
        CAMP_WATCH,
        { type: 'player_init', handler: watchesAtLogin },

        click(FOOTPRINTS, 'look at', looksAtFootprints),
        click(FOOTPRINTS, 'search', searchesFootprints),
        click(SCARF, 'inspect', inspectsCactus),
        click(CAMEL, 'talk-to', talksToCamel),

        click(bothOf(GATE), 'open', opensGate),
        useOn(bothOf(GATE), METAL_KEY, opensGate),
        click(bothOf(GATE), 'search', searchesGate),
        click(CELL_DOOR, 'open', triesCellDoor),
        useOn(CELL_DOOR, CELL_KEYS, unlocksCell),
        click(WINDOW, 'bend', bendsBars),
        click(WINDOW, 'escape', escapes),
        click(ROCK, 'climb', climbsRock),
        click(CLIFF.up, 'climb-up', climbsCliff),
        click(CLIFF.down, 'climb-down', dropsDown),

        click(bothOf(MINE_DOORS), 'open', opensMine),
        click(bothOf(MINE_DOORS), 'watch', watchesMine),
        click(bothOf(WAY_UP), 'open', leavesMine),
        click(CAVE, 'walk through', walksThroughCave),
        click(bothOf(PRISON_GATE), 'open', opensPrison),
        click(bothOf(PRISON_GATE), 'search', searchesPrison),
        click(bothOf(GOOD_MINE), 'open', opensGoodMine),
        useOn(bothOf(GOOD_MINE), IRON_KEY, opensGoodMine),
        click(bothOf(GOOD_MINE), 'search', searchesGoodMine),

        click(BOOKCASES.sailing, 'search', searchesBooks),
        click(DESK, 'search', searchesDesk),
        click(CHEST, 'open', opensChest),
        useOn(CHEST, BEDABIN_KEY, opensChest),

        click(TENT_DOOR, 'walk-through', opensTent),
        click(ANVIL, 'use', triesAnvil),
        { type: 'item_on_object', objectIds: refs(ANVIL), walkTo: true, handler: usesOnAnvil },
        { type: 'item_on_item', items: TIP_ON_FEATHER, handler: attachesFeathers },
        inPack(PLANS, 'read', readsPlans),

        click(CART, 'look at', looksAtCart),
        click(CART, 'search', searchesCart),
        useOn(CART, ANA_IN_BARREL, putsAnaInCart),
        click(FULL_BARREL, 'look-in', looksInFull),
        click(FULL_BARREL, 'search', searchesFull),
        click(EMPTY_BARREL, 'look in', looksInEmpty),
        click(EMPTY_BARREL, 'search', searchesEmpty),
        inPack(ANA_IN_BARREL, 'look', looksAtBarrel),
        click(BUCKET, 'look at', looksAtBucket),
        click(BUCKET, 'use', usesBucket),
        useOn(BUCKET, ANA_IN_BARREL, usesBucket),
        click(WINCH, 'look at', looksAtWinch),
        click(WINCH, 'operate', operatesWinch),
        click(HAULED_BARREL, 'look-in', looksInHauled),
        click(HAULED_BARREL, 'search', searchesHauled),
        click(WAGON, 'look at', looksAtWagon),
        click(WAGON, 'search', searchesWagon),
        useOn(WAGON, ANA_IN_BARREL, putsAnaOnWagon),
    ],
};
