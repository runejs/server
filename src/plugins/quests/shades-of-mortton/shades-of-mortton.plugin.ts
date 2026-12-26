import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { isPlayer } from '@engine/world/actor/util';
import type { World } from '@engine/world/world';
import { LOAR_SHADE, LOAR_SHADOW } from '@plugins/world/morytania/shades';
import { DOORS, ENTRANCES, goesIn, opensDoor } from './catacombs';
import { CHESTS, KEYS, opensChest, triesKey } from './chests';
import { LOOKS, talksTo, usesSerumOn } from './cures';
import {
    ASHES,
    ASHES_VIAL,
    TARROMIN,
    TARROMIN_VIAL,
    WATER,
    addsAshes,
    addsHerb,
    mixesAshes,
    readsDiary,
    searchesShelf,
    searchesTable,
    showsDiary,
} from './diary';
import { MORTTON_JOURNAL } from './journal';
import { PYRE_LOGS, SHADES } from './pyre-logs';
import { PYRE, laysRemains, lightsPyre, makesPyreLogs, usesOnPyre } from './pyres';
import { talkToRazmire, tradeWithRazmire } from './razmire';
import {
    DIARY,
    type Man,
    OLIVE_OIL,
    ONE_SHADE,
    PERMANENT_SERUM,
    QUEST_ID,
    SACRED_OIL,
    SERUM,
    Stage,
    TINDERBOX,
    mortonVarps,
    setStage,
    stageOf,
} from './stages';
import { lightsAltar, sanctifiesOil, sanctifiesSerum } from './temple/altar';
import { repairs } from './temple/builders';
import { joins } from './temple/loars';
import { ALTAR, WALLS } from './temple/temple';
import { shadeSlainThere, templesTick } from './temple/visitors';
import { talkToUlsquire } from './ulsquire';
import { AFFLICTED, LOCALS, talkToLocal, usesSerumOnLocal } from './villagers';

const EITHER_SERUM = [...SERUM, ...PERMANENT_SERUM];
const TALKS: [Man, typeof talkToRazmire][] = [
    ['razmire', talkToRazmire],
    ['ulsquire', talkToUlsquire],
];

const COUNTED = ["That's one Shade!", "That's two Shades!", "That's three Shades!", "That's four Shades!", "That's all five Shades!"];
/** Each of the five, told in the tick after it is gone: OSRS 1846, t7224 to 7269. */
const countsShade = async (player: Player): Promise<void> => {
    await activeWorld.ticks(1);
    const stage = stageOf(player);
    if (!player.inWorld || stage < Stage.killsShades || stage >= Stage.killedFive) {
        return;
    }
    player.sendMessage(COUNTED[(stage - Stage.killsShades) / ONE_SHADE]);
    setStage(player, stage + ONE_SHADE);
};
const shadeDies: npcDeathActionHandler = action => {
    shadeSlainThere(action);
    if (action.killer && isPlayer(action.killer)) {
        void countsShade(action.killer);
    }
};

const ticking = new WeakSet<World>();
const loarComes: npcInitActionHandler = action => {
    joins(action);
    if (!ticking.has(activeWorld)) {
        ticking.add(activeWorld);
        activeWorld.tickComplete.subscribe(templesTick);
    }
};

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;

export default {
    pluginId: 'rs:shades_of_mortton_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 109,
            name: "Shades of Mort'ton",
            points: 3,
            journalHandler: MORTTON_JOURNAL,
            varps: mortonVarps,
            onComplete: {
                /**
                 * UNVERIFIED (CQ-111 k): the title and the two lines. The title is Lost City's, by an undated picture; OSRS has "You have completed
                 * Shades of Mort'ton!" today. A dated picture of the scroll would settle it.
                 */
                questCompleteWidget: {
                    title: "'Shades of Mort'ton' Quest Complete!",
                    rewardText: ['2,000 Crafting XP', '2,000 Herblore XP'],
                    itemId: gameId('rs:silver_key_purple'),
                    modelZoom: 260,
                    // OSRS 1846, t10424
                    jingle: 'rs:quest_complete_3',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('crafting', 2000);
                    player.skills.addExp('herblore', 2000);
                },
            },
        }),
    ],
    hooks: [
        { type: 'object_interaction', objectIds: object(4062), options: 'search', walkTo: true, handler: searchesShelf },
        { type: 'object_interaction', objectIds: object(4064), options: 'search', walkTo: true, handler: searchesTable },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: DIARY, options: 'read', handler: readsDiary },
        { type: 'item_on_npc', npcs: 'rs:apothecary', itemIds: DIARY, walkTo: true, handler: showsDiary },
        { type: 'item_on_item', items: [{ item1: ASHES, item2: WATER }], handler: mixesAshes },
        { type: 'item_on_item', items: [{ item1: ASHES, item2: TARROMIN_VIAL }], handler: addsAshes },
        { type: 'item_on_item', items: [{ item1: TARROMIN, item2: ASHES_VIAL }], handler: addsHerb },
        ...TALKS.flatMap(([man, talks]) => {
            const npcs = Object.values(LOOKS[man]);
            return [
                {
                    type: 'npc_interaction',
                    npcs,
                    options: 'talk-to',
                    walkTo: true,
                    priority: 10,
                    mayPass: true,
                    handler: talksTo(man, talks),
                },
                { type: 'item_on_npc', npcs, itemIds: EITHER_SERUM, walkTo: true, handler: usesSerumOn(man, talks) },
            ];
        }),
        ...(['general', 'builders'] as const).map(shop => ({
            type: 'npc_interaction',
            npcs: LOOKS.razmire.himself,
            options: `trade-${shop}-store`,
            walkTo: true,
            first: true,
            handler: talksTo('razmire', tradeWithRazmire(shop)),
        })),
        { type: 'item_on_npc', npcs: AFFLICTED, itemIds: EITHER_SERUM, walkTo: true, handler: usesSerumOnLocal },
        {
            type: 'npc_interaction',
            npcs: LOCALS,
            options: 'talk-to',
            walkTo: true,
            priority: -10,
            mayPass: true,
            handler: talkToLocal,
        },
        { type: 'npc_init', npcs: LOAR_SHADOW, handler: loarComes },
        { type: 'npc_death', npcs: [LOAR_SHADOW, LOAR_SHADE], handler: shadeDies },
        { type: 'object_interaction', objectIds: WALLS, options: ['repair', 'reinforce'], walkTo: true, handler: repairs },
        { type: 'object_interaction', objectIds: object(ALTAR.sanctified), options: 'light', walkTo: true, handler: lightsAltar },
        { type: 'item_on_object', objectIds: object(ALTAR.sanctified), itemIds: TINDERBOX, walkTo: true, handler: lightsAltar },
        { type: 'item_on_object', objectIds: object(ALTAR.burning), itemIds: OLIVE_OIL, walkTo: true, handler: sanctifiesOil },
        { type: 'item_on_object', objectIds: object(ALTAR.burning), itemIds: SERUM, walkTo: true, handler: sanctifiesSerum },
        ...PYRE_LOGS.map(kind => ({
            type: 'item_on_item',
            items: SACRED_OIL.map(oil => ({ item1: oil, item2: kind.logs })),
            handler: makesPyreLogs(kind),
        })),
        {
            type: 'item_on_object',
            objectIds: object(PYRE),
            itemIds: [...PYRE_LOGS.flatMap(({ logs, pyreLogs }) => [logs, pyreLogs]), TINDERBOX],
            walkTo: true,
            handler: usesOnPyre,
        },
        {
            type: 'item_on_object',
            objectIds: PYRE_LOGS.map(({ laid }) => object(laid)),
            itemIds: Object.values(SHADES).map(({ remains }) => remains),
            walkTo: true,
            handler: laysRemains,
        },
        {
            type: 'object_interaction',
            objectIds: PYRE_LOGS.map(({ ready }) => object(ready)),
            options: 'light',
            walkTo: true,
            handler: lightsPyre,
        },
        {
            type: 'item_on_object',
            objectIds: PYRE_LOGS.map(({ ready }) => object(ready)),
            itemIds: TINDERBOX,
            walkTo: true,
            handler: lightsPyre,
        },
        { type: 'object_interaction', objectIds: ENTRANCES.map(object), options: 'open', walkTo: true, handler: goesIn },
        { type: 'item_on_object', objectIds: ENTRANCES.map(object), itemIds: KEYS, walkTo: true, handler: goesIn },
        {
            type: 'object_interaction',
            objectIds: DOORS.map(({ objectId }) => object(objectId)),
            options: 'open',
            walkTo: true,
            handler: opensDoor,
        },
        {
            type: 'object_interaction',
            objectIds: CHESTS.map(({ objectId }) => object(objectId)),
            options: 'open',
            walkTo: true,
            handler: opensChest,
        },
        {
            type: 'item_on_object',
            objectIds: CHESTS.map(({ objectId }) => object(objectId)),
            itemIds: KEYS,
            walkTo: true,
            handler: triesKey,
        },
    ],
};
