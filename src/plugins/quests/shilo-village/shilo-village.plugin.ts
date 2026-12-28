import { PASS } from '@engine/action/hook/action-hook';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { withstandCrumbling } from '@plugins/combat/core/spell-targets';
import { setDropRule, setPickupRule } from '@plugins/items/item-rules';
import { tells } from '@plugins/npcs/before-their-quests/tells';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { buriesCorpse } from './burial';
import {
    CARVED_DOORS,
    OPEN_DOORS,
    climbsRocks,
    entersHill,
    opensCarvedDoors,
    opensExit,
    opensGate,
    searchesCarvedDoors,
    searchesExit,
    searchesGate,
    searchesPalms,
    touchesCoins,
    triesShard,
    unlocksExit,
    unlocksHill,
} from './hill';
import { SHILO_VILLAGE_JOURNAL } from './journal';
import { talkToMosol } from './mosol';
import { FISSURE, LIGHTS, MOUND, ROPED_FISSURE, digsMound, lightsFissure, looksAtMound, ropesFissure, searchesMound } from './mound';
import { NAZASTAROOL, nazastaroolFalls, refusesRemains, searchesHerDolmen } from './nazastarool';
import { RASHILIYIA } from './queen';
import { SKELETONS_DOORS, givesBone, opensSkeletonsDoor, searchesSkeletonsDoor } from './skeletons-door';
import { climbsHandholds, crawlsIntoRocks, inspectsDolmen, laysToRest, looksAtRocks, searchesDolmen } from './sons-tomb';
import { Item, QUEST_ID, shiloVarps } from './stages';
import {
    STONES_TOOLS,
    cutsPlaque,
    investigatesStone,
    isInTemple,
    leavesTemple,
    looksAtGallows,
    looksAtStone,
    movesRocks,
    searchesGallows,
    searchesSacks,
    wrigglesThrough,
} from './temple';
import {
    activatesCrystal,
    carvesKey,
    carvesPommel,
    dropsThing,
    inspectsShard,
    readsCrumpled,
    readsNotes,
    readsPlaque,
    readsTattered,
    stringsBeads,
} from './things';
import { talkToTrufitus } from './trufitus';
import { followsLedge, looksAtFall, looksAtTable, worksOnTable } from './ways-out';

setDropRule('shilo-village things', dropsThing);
setPickupRule('shilo-village remains', refusesRemains);
setPickupRule('shilo-village coins', (player, itemId) => (itemId === gameId(Item.falseCoins) ? touchesCoins(player) : undefined));
// "You can't use the crumble undead spell on these zombies": tip.it's guide, 9 October 2006. UNVERIFIED (CB-130): that the line is the spell's own
withstandCrumbling(NAZASTAROOL);

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const objects = (ids: readonly number[]) => ids.map(object);
const clicked = { type: 'object_interaction', walkTo: true } as const;
const usedOn = { type: 'item_on_object', walkTo: true } as const;
const inPack = { type: 'item_interaction', widgets: widgets.inventory } as const;

const AH_ZA_RHOON: Area = { x: 2880, y: 9280, w: 64, h: 128, level: 0 };
const MOUNDS = objects([MOUND, FISSURE, ROPED_FISSURE]);
const FISSURES = objects([FISSURE, ROPED_FISSURE]);

/** The spade digs into the mound from beside it too, and is passed on everywhere else. */
const BY_THE_MOUND: Area = { x: 2920, y: 2998, w: 4, h: 2, level: 0 };
const THE_MOUND = new Position(2921, 2999, 0);
const digsBesideMound: itemInteractionActionHandler = async ({ player }) => {
    if (!areaContains(BY_THE_MOUND, player.position)) {
        return PASS;
    }
    const mound = [MOUND, FISSURE, ROPED_FISSURE]
        .map(id => activeWorld.findObjectAtLocation(player, id, THE_MOUND).object)
        .find(found => found !== null);
    if (!mound) {
        return PASS;
    }
    await digsMound({ player, object: mound });
};

export default {
    pluginId: 'rs:shilo_village_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 112,
            name: 'Shilo Village',
            points: 2,
            journalHandler: SHILO_VILLAGE_JOURNAL,
            varps: shiloVarps,
            onComplete: {
                /**
                 * As on both wikis' pictures (21 November 2007 and 15 March 2013), the beads' size measured by them. UNVERIFIED (CB-131): the jingle,
                 * which nobody has named. A film with its sound settles it.
                 */
                questCompleteWidget: {
                    title: 'You have completed the Shilo Village Quest!',
                    rewardText: ['3875 Crafting XP', 'Access to Shilo Village', 'Access to Gem Rocks'],
                    itemId: gameId(Item.beads),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('crafting', 3875);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks('rs:mosol_rei', QUEST_ID, talkToMosol),
        // Before the quest and after it, ahead of what Jungle Potion has him say to who has done that
        ...classicTalkHooks('rs:trufitus', QUEST_ID, talkToTrufitus).map(hook => ({ ...hook, priority: Math.max(hook.priority ?? 0, -9) })),

        // The mound
        { ...clicked, objectIds: MOUNDS, options: 'look-at', scriptArriveDelay: true, handler: looksAtMound },
        { ...clicked, objectIds: MOUNDS, options: 'search', scriptArriveDelay: true, handler: searchesMound },
        { ...usedOn, objectIds: MOUNDS, itemIds: Item.spade, handler: digsMound },
        { ...inPack, itemIds: Item.spade, options: 'dig', priority: 1, mayPass: true, handler: digsBesideMound },
        { ...usedOn, objectIds: FISSURES, itemIds: Item.rope, handler: ropesFissure },
        { ...usedOn, objectIds: FISSURES, itemIds: [...LIGHTS], handler: lightsFissure },

        // Ah Za Rhoon
        { type: 'area_enter', areas: AH_ZA_RHOON, handler: isInTemple },
        { type: 'area_leave', areas: AH_ZA_RHOON, handler: leavesTemple },
        { ...clicked, objectIds: object(2221), options: 'look-at', handler: looksAtStone },
        { ...clicked, objectIds: object(2221), options: 'investigate', handler: investigatesStone },
        { ...usedOn, objectIds: object(2221), itemIds: STONES_TOOLS, handler: cutsPlaque },
        { ...clicked, objectIds: object(2220), options: 'search', handler: wrigglesThrough },
        { ...clicked, objectIds: object(2222), options: 'search', handler: movesRocks },
        { ...clicked, objectIds: object(2223), options: 'search', handler: searchesSacks },
        { ...clicked, objectIds: object(2224), options: 'look-at', handler: looksAtGallows },
        { ...clicked, objectIds: object(2224), options: 'search', handler: searchesGallows },
        { ...clicked, objectIds: object(2226), options: 'look-at', handler: looksAtTable },
        { ...clicked, objectIds: object(2226), options: 'craft', handler: worksOnTable },
        { ...clicked, objectIds: object(2225), options: 'look-at', handler: looksAtFall },
        { ...clicked, objectIds: object(2225), options: 'search', handler: followsLedge },

        // Its things
        { ...inPack, itemIds: Item.plaque, options: 'read', handler: readsPlaque },
        { ...inPack, itemIds: Item.tattered, options: 'read', handler: readsTattered },
        { ...inPack, itemIds: Item.crumpled, options: 'read', handler: readsCrumpled },
        { ...inPack, itemIds: Item.notes, options: 'read', handler: readsNotes },
        { ...inPack, itemIds: Item.zadimus, options: 'bury', handler: buriesCorpse },
        { ...inPack, itemIds: Item.shard, options: 'inspect', handler: inspectsShard },
        { ...inPack, itemIds: Item.crystal, options: 'activate', handler: activatesCrystal },
        { type: 'item_on_item', items: [{ item1: gameId(Item.chisel), item2: gameId(Item.pommel) }], handler: carvesPommel },
        { type: 'item_on_item', items: [{ item1: gameId(Item.wire), item2: gameId(Item.boneBeads) }], handler: stringsBeads },
        { type: 'item_on_item', items: [{ item1: gameId(Item.chisel), item2: gameId(Item.shard) }], handler: carvesKey },

        // The son's tomb
        { ...clicked, objectIds: object(2234), options: 'investigate', handler: looksAtRocks },
        { ...clicked, objectIds: object(2234), options: 'search', handler: crawlsIntoRocks },
        { ...clicked, objectIds: object(2236), options: 'climb', scriptArriveDelay: true, handler: climbsHandholds },
        { ...clicked, objectIds: object(2235), options: 'inspect', handler: inspectsDolmen },
        { ...clicked, objectIds: object(2235), options: 'search', handler: searchesDolmen },
        { ...usedOn, objectIds: object(2235), itemIds: Item.remains, handler: laysToRest },

        // Rashiliyia's
        { ...clicked, objectIds: object(2237), options: 'search', handler: searchesPalms },
        { ...clicked, objectIds: objects(CARVED_DOORS), options: 'open', handler: opensCarvedDoors },
        { ...clicked, objectIds: objects(CARVED_DOORS), options: 'search', handler: searchesCarvedDoors },
        { ...usedOn, objectIds: objects(CARVED_DOORS), itemIds: Item.shard, handler: triesShard },
        { ...usedOn, objectIds: objects(CARVED_DOORS), itemIds: Item.key, handler: unlocksHill },
        { ...clicked, objectIds: objects(OPEN_DOORS), options: 'enter', handler: entersHill },
        { ...clicked, objectIds: objects([2242, 2243]), options: 'open', handler: opensExit },
        { ...clicked, objectIds: objects([2242, 2243]), options: 'search', handler: searchesExit },
        { ...usedOn, objectIds: objects([2242, 2243]), itemIds: Item.key, handler: unlocksExit },
        { ...clicked, objectIds: objects([2255, 2256]), options: 'open', handler: opensGate },
        { ...clicked, objectIds: objects([2255, 2256]), options: 'search', handler: searchesGate },
        { ...clicked, objectIds: object(2257), options: 'climb', handler: climbsRocks },
        { ...clicked, objectIds: objects(SKELETONS_DOORS), options: 'open', handler: opensSkeletonsDoor },
        { ...clicked, objectIds: objects(SKELETONS_DOORS), options: 'search', handler: searchesSkeletonsDoor },
        { ...usedOn, objectIds: objects(SKELETONS_DOORS), itemIds: Item.bones, handler: givesBone },
        { ...clicked, objectIds: object(2258), options: ['look-at', 'search'], handler: searchesHerDolmen },
        { type: 'npc_death', npcs: NAZASTAROOL, handler: nazastaroolFalls },
        tells(RASHILIYIA, `Rashiliyia doesn't seem interested in talking to you.`),
    ],
};
