import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { areaContains } from '@engine/world/map/area';
import { IBANS_STAFF, fillsStaff } from '@plugins/combat/ibans-staff.plugin';
import { setPickupRule } from '@plugins/items/item-rules';
import { tells } from '@plugins/npcs/before-their-quests/tells';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { waitsThere } from '@plugins/quests/waits-there';
import { readsHistory, readsJournal } from './books';
import {
    KALRAG,
    climbsStairs,
    descendsStairs,
    fillsBucket,
    kalragDies,
    leapsGap,
    lightsTomb,
    opensShadowsChest,
    poursBrew,
    searchesSoullessCage,
    searchesTomb,
} from './cavern';
import { talkToDarkMage } from './dark-mage';
import { DEMONS, demonDies, discipleDies, talkToDisciple } from './disciples';
import { DOLLS_THINGS, rubsIntoDoll, searchesDoll } from './doll';
import { talkToKamen, talkToKlank, talkToNiloof } from './dwarves';
import {
    ARROW_KINDS,
    SHOOTS_FROM,
    climbsOutOfPit,
    climbsRockslide,
    crossesSwamp,
    entersPass,
    findsGrill,
    firesAtRope,
    leavesPass,
    pullsBridgeLever,
    squeezesOut,
    swingsBack,
    swingsOverPit,
    wrapsArrow,
} from './first-cave';
import { GRID, climbsFromSpikes, crossesGrid, pullsPortcullisLever } from './grid';
import { UNDERGROUND_PASS_JOURNAL } from './journal';
import {
    KOFTIK_AT_BRIDGE,
    KOFTIK_AT_GRID,
    KOFTIK_HIMSELF,
    KOFTIK_MAD,
    KOFTIK_OUTSIDE,
    entersLastCave,
    isLedOut,
    talkToKoftikAtBridge,
    talkToKoftikAtGrid,
    talkToKoftikOutside,
    talkToMadKoftik,
} from './koftik';
import {
    climbsIntoWell,
    climbsOutOfWell,
    putsOrbInWell,
    refusesSecondOrb,
    searchesCrate,
    searchesOrbsRock,
    takesTrappedOrb,
    throwsOrbIntoFurnace,
} from './orbs';
import { PALADIN_KEYS, paladinDies, talkToPaladin } from './paladins';
import {
    crossesBridge,
    crossesLedge,
    digsMud,
    feedsWell,
    goesBackToCells,
    leversBoulder,
    opensGreatDoors,
    passesTunnel,
    picksCage,
    picksShortcut,
    pushesBoulder,
    searchesBars,
    searchesSmashedCage,
    searchesUnicornsCage,
    squeezesIntoCave,
} from './second-cave';
import { SLAVE_KEYS, talkToSlave } from './slaves';
import { Item, OFFERINGS, ORBS, QUEST_ID, undergroundPassVarps } from './stages';
import { TABLET_IDS, readsInscription, readsTablet } from './tablets';
import { IBAN, ibanAwakes, opensTemple, throwsDollIn } from './temple';
import { FLAT_ROCK, TRAPS, laysPlank, searchesFlatRock, searchesHoles, standsOnTrap } from './traps';
import { WHISPERING, hearsWhisper } from './voices';
import {
    knocks,
    letsCatGo,
    looksThroughWindow,
    opensWitchsChest,
    opensWitchsDoor,
    picksUpCat,
    searchesWitchsChest,
    showsCat,
    talkToWitchsCat,
} from './witch';

setPickupRule('underground-pass orbs', refusesSecondOrb);

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const objects = (ids: readonly number[]) => ids.map(object);
/** The quest's objects, by what they are. */
const Loc = {
    caveMouth: 3213,
    caveExit: 3214,
    swamp: 3263,
    rocksOutOfPit: 3265,
    rockslide: 3309,
    guideRope: 3340,
    bridgeLever: 3241,
    hangingRope: 2274,
    holdsOutOfSpikes: 3365,
    portcullisLever: 3337,
    grating: 3235,
    grill: 3236,
    oddMarkings: 3234,
    trappedOrb: 3361,
    orbsFlatRock: 3339,
    furnace: 3294,
    well: 3264,
    rockpileOutOfWell: 3307,
    crate: 3360,
    cageBars: 3266,
    shortcutBars: 3268,
    mud: 3216,
    tunnelToCells: 3217,
    ledge: 3238,
    stoneBridge: 3276,
    pipeToUnicorn: 3237,
    unicornsCage: 3267,
    smashedCage: 3308,
    stairsDown: 3222,
    stairsUp: 3223,
    witchsWindow: 3362,
    witchsChest: 3272,
    witchsOpenChest: 3273,
    shadowsChest: 3274,
    brewBarrel: 3344,
    ibansWell: 3359,
    lastCave: 3224,
    swingRocks: [2275, 2276],
    allBars: [3266, 3268],
    tunnelMouths: [3218, 3219],
    greatDoors: [3220, 3221],
    brokenBridges: [3254, 3255],
    soullessCages: [3351, 3352],
    templeDoors: [3333, 3334],
} as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const usedOn = { type: 'item_on_object', walkTo: true } as const;
const inPack = { type: 'item_interaction', widgets: widgets.inventory } as const;
const onNpc = { type: 'npc_interaction', walkTo: true } as const;

const TOMBS = objects([3353, 3354]);
const BLOOD_WELL = object(3305);
const WITCHS_DOOR = object(3270);

/** The well fills the staff as well as it eats what it is given. */
const holdsStaffOverWell = async ({ player }: { player: Player }): Promise<void> => {
    player.sendMessage('You hold the staff above the well...');
    if (await waitsThere(player, 1)) {
        fillsStaff(player);
        player.sendMessage('...And feel the power of Zamorak flow through you.');
    }
};

/** A login is no step into anywhere, so whoever logged out on the grid or a trap is asked where they stand. */
const wakesOnBadGround = ({ player }: { player: Player }): void => {
    if (areaContains(GRID, player.position)) {
        void crossesGrid({ player });
    }
    TRAPS.filter(area => areaContains(area, player.position)).forEach(area => void standsOnTrap({ player, area }));
};

export default {
    pluginId: 'rs:underground_pass_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 126,
            name: 'Underground Pass',
            points: 5,
            journalHandler: UNDERGROUND_PASS_JOURNAL,
            varps: undergroundPassVarps,
            onComplete: {
                /**
                 * As on both wikis' pictures (21 March 2009 and 2 June 2013), the doll's size measured by them. UNVERIFIED (CB-127): the jingle, which
                 * nobody has named. A film with its sound settles it.
                 */
                questCompleteWidget: {
                    title: `You have completed the\n'Underground Pass Quest'!`,
                    rewardText: ['3000 Agility XP', '3000 Attack XP', 'Iban Staff'],
                    itemId: gameId(Item.doll),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('agility', 3000);
                    player.skills.addExp('attack', 3000);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(KOFTIK_OUTSIDE, QUEST_ID, talkToKoftikOutside),
        ...classicTalkHooks(KOFTIK_AT_BRIDGE, QUEST_ID, talkToKoftikAtBridge),
        ...classicTalkHooks(KOFTIK_AT_GRID, QUEST_ID, talkToKoftikAtGrid),
        ...classicTalkHooks(KOFTIK_MAD, QUEST_ID, talkToMadKoftik),
        ...classicTalkHooks(KOFTIK_HIMSELF, QUEST_ID, isLedOut),
        ...classicTalkHooks('rs:dark_mage', QUEST_ID, talkToDarkMage),
        { type: 'area_enter', areas: WHISPERING, handler: hearsWhisper },
        { type: 'player_init', handler: wakesOnBadGround },
        { ...clicked, objectIds: objects(TABLET_IDS), options: 'read', handler: readsTablet },

        // The first cave
        { ...clicked, objectIds: object(Loc.caveMouth), options: 'enter', handler: entersPass },
        { ...clicked, objectIds: object(Loc.caveExit), options: 'leave', handler: leavesPass },
        { ...clicked, objectIds: object(Loc.swamp), options: 'cross', handler: crossesSwamp },
        { ...clicked, objectIds: object(Loc.rocksOutOfPit), options: 'climb', handler: climbsOutOfPit },
        { ...clicked, objectIds: object(Loc.rockslide), options: 'climb-over', scriptArriveDelay: true, handler: climbsRockslide },
        {
            type: 'item_on_item',
            items: ARROW_KINDS.map(arrow => ({ item1: gameId(Item.cloth), item2: gameId(arrow) })),
            handler: wrapsArrow,
        },
        { ...clicked, objectIds: object(Loc.guideRope), options: 'fire-at', approachRange: SHOOTS_FROM, handler: firesAtRope },
        { ...clicked, objectIds: object(Loc.bridgeLever), options: 'pull', handler: pullsBridgeLever },
        { ...usedOn, objectIds: objects(Loc.swingRocks), itemIds: Item.rope, handler: swingsOverPit },
        { ...clicked, objectIds: object(Loc.hangingRope), options: 'swing-on', handler: swingsBack },
        { type: 'area_enter', areas: GRID, handler: crossesGrid },
        { ...clicked, objectIds: object(Loc.holdsOutOfSpikes), options: 'climb', handler: climbsFromSpikes },
        { ...clicked, objectIds: object(Loc.portcullisLever), options: 'pull', handler: pullsPortcullisLever },
        { ...clicked, objectIds: object(Loc.grating), options: 'squeeze-through', scriptArriveDelay: true, handler: squeezesOut },
        { ...clicked, objectIds: object(Loc.grill), options: 'squeeze-through', handler: findsGrill },

        // The orbs
        { type: 'area_enter', areas: TRAPS, handler: standsOnTrap },
        { ...clicked, objectIds: object(Loc.oddMarkings), options: 'search', handler: searchesHoles },
        { ...clicked, objectIds: object(FLAT_ROCK), options: 'search', handler: searchesFlatRock },
        { ...usedOn, objectIds: object(FLAT_ROCK), itemIds: Item.plank, handler: laysPlank },
        { ...clicked, objectIds: object(Loc.trappedOrb), options: 'take', handler: takesTrappedOrb },
        { ...clicked, objectIds: object(Loc.orbsFlatRock), options: 'search', handler: searchesOrbsRock },
        { ...usedOn, objectIds: object(Loc.furnace), itemIds: [...ORBS], handler: throwsOrbIntoFurnace },
        { ...clicked, objectIds: object(Loc.well), options: 'climb-down', handler: climbsIntoWell },
        { ...usedOn, objectIds: object(Loc.well), itemIds: [...ORBS], handler: putsOrbInWell },
        { ...inPack, itemIds: Item.journal, options: 'read', handler: readsJournal },

        // The second cave
        { ...clicked, objectIds: object(Loc.rockpileOutOfWell), options: 'climb', handler: climbsOutOfWell },
        { ...clicked, objectIds: object(Loc.crate), options: 'search', handler: searchesCrate },
        ...classicTalkHooks(SLAVE_KEYS, QUEST_ID, talkToSlave, { approachRange: 2 }),
        { ...clicked, objectIds: object(Loc.cageBars), options: 'pick-lock', handler: picksCage },
        { ...clicked, objectIds: object(Loc.shortcutBars), options: 'pick-lock', handler: picksShortcut },
        { ...clicked, objectIds: objects(Loc.allBars), options: 'search', handler: searchesBars },
        { ...usedOn, objectIds: object(Loc.mud), itemIds: Item.spade, scriptArriveDelay: true, handler: digsMud },
        { ...clicked, objectIds: object(Loc.tunnelToCells), options: 'enter', handler: goesBackToCells },
        { ...clicked, objectIds: object(Loc.ledge), options: 'cross', handler: crossesLedge },
        { ...clicked, objectIds: object(Loc.stoneBridge), options: 'cross', scriptArriveDelay: true, handler: crossesBridge },
        { ...clicked, objectIds: object(Loc.pipeToUnicorn), options: 'squeeze-through', handler: squeezesIntoCave },
        { ...clicked, objectIds: object(Loc.unicornsCage), options: 'search', handler: searchesUnicornsCage },
        { ...onNpc, npcs: 'rs:boulder:986', options: 'push', handler: pushesBoulder },
        { type: 'item_on_npc', npcs: 'rs:boulder:986', itemIds: Item.railing, walkTo: true, handler: leversBoulder },
        { ...clicked, objectIds: object(Loc.smashedCage), options: 'search', handler: searchesSmashedCage },
        { ...clicked, objectIds: objects(Loc.tunnelMouths), options: 'pass-through', handler: passesTunnel },
        ...classicTalkHooks(PALADIN_KEYS, QUEST_ID, talkToPaladin),
        { type: 'npc_death', npcs: PALADIN_KEYS, handler: paladinDies },
        { ...clicked, objectIds: BLOOD_WELL, options: 'search', handler: readsInscription },
        { ...usedOn, objectIds: BLOOD_WELL, itemIds: [...OFFERINGS], handler: feedsWell },
        { ...usedOn, objectIds: BLOOD_WELL, itemIds: IBANS_STAFF, handler: holdsStaffOverWell },
        { ...clicked, objectIds: objects(Loc.greatDoors), options: 'open', handler: opensGreatDoors },

        // The great cavern
        { ...clicked, objectIds: object(Loc.stairsDown), options: 'descend', handler: descendsStairs },
        { ...clicked, objectIds: object(Loc.stairsUp), options: 'ascend', handler: climbsStairs },
        { ...clicked, objectIds: objects(Loc.brokenBridges), options: 'cross', handler: leapsGap },
        ...classicTalkHooks('rs:niloof', QUEST_ID, talkToNiloof),
        ...classicTalkHooks('rs:klank', QUEST_ID, talkToKlank),
        ...classicTalkHooks('rs:kamen', QUEST_ID, talkToKamen),
        { ...clicked, objectIds: WITCHS_DOOR, options: 'open', handler: opensWitchsDoor },
        { ...clicked, objectIds: WITCHS_DOOR, options: 'knock', handler: knocks },
        { ...usedOn, objectIds: WITCHS_DOOR, itemIds: Item.cat, handler: showsCat },
        { ...clicked, objectIds: object(Loc.witchsWindow), options: 'search', handler: looksThroughWindow },
        tells('rs:kardia', `Kardia doesn't seem interested in talking.`),
        { ...onNpc, npcs: 'rs:witch_s_cat', options: 'pick-up', handler: picksUpCat },
        ...classicTalkHooks('rs:witch_s_cat', QUEST_ID, talkToWitchsCat),
        { ...inPack, itemIds: Item.cat, options: 'drop', handler: letsCatGo },
        { ...clicked, objectIds: object(Loc.witchsChest), options: 'open', scriptArriveDelay: true, handler: opensWitchsChest },
        { ...clicked, objectIds: object(Loc.witchsOpenChest), options: 'search', handler: searchesWitchsChest },
        { ...inPack, itemIds: Item.history, options: 'read', handler: readsHistory },
        { ...inPack, itemIds: Item.doll, options: 'search', handler: searchesDoll },
        {
            type: 'item_on_item',
            items: DOLLS_THINGS.map(thing => ({ item1: gameId(Item.doll), item2: gameId(thing) })),
            handler: rubsIntoDoll,
        },
        { ...clicked, objectIds: objects(Loc.soullessCages), options: 'search', handler: searchesSoullessCage },
        { ...clicked, objectIds: object(Loc.shadowsChest), options: 'open', handler: opensShadowsChest },
        { type: 'npc_death', npcs: DEMONS, handler: demonDies },
        { ...usedOn, objectIds: object(Loc.brewBarrel), itemIds: Item.bucket, handler: fillsBucket },
        { ...clicked, objectIds: TOMBS, options: 'search', handler: searchesTomb },
        { ...usedOn, objectIds: TOMBS, itemIds: Item.brew, handler: poursBrew },
        { ...usedOn, objectIds: TOMBS, itemIds: Item.tinderbox, handler: lightsTomb },
        { type: 'npc_death', npcs: KALRAG, handler: kalragDies },

        // The temple
        ...classicTalkHooks('rs:iban_disciple', QUEST_ID, talkToDisciple),
        { type: 'npc_death', npcs: 'rs:iban_disciple', handler: discipleDies },
        { ...clicked, objectIds: objects(Loc.templeDoors), options: 'open', handler: opensTemple },
        { type: 'npc_init', npcs: IBAN, handler: ibanAwakes },
        { ...usedOn, objectIds: object(Loc.ibansWell), itemIds: Item.doll, handler: throwsDollIn },
        { ...clicked, objectIds: object(Loc.lastCave), options: 'enter', handler: entersLastCave },
    ],
};
