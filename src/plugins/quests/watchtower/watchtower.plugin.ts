import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { Mood } from '@plugins/quests/mesanim';
import { BUSHES, searchesBush } from './bushes';
import {
    CAVE_EXITS,
    CAVE_MOUTHS,
    NEAR_ROPE,
    ROPE_OUT,
    climbsIntoYanille,
    climbsRopeOut,
    entersCave,
    entersTobansTunnel,
    findsRope,
    leavesCave,
    leavesEnclave,
    leavesToban,
    searchesRock,
} from './caves';
import {
    GORAD,
    GREW,
    OG,
    TOBAN,
    goradFalls,
    keyOnTobansChest,
    opensTobansChest,
    paysChief,
    talkToGorad,
    talkToGrew,
    talkToOg,
    talkToToban,
} from './chiefs';
import { LUCKY_CHEST, SPIDER_CHEST, opensCityChest } from './city-chests';
import {
    ENCLAVE_GUARD,
    SHAMAN,
    blowComesBack,
    gateIsLocked,
    looksAtRock,
    minesRock,
    nightshadeOnGuard,
    potionOnShaman,
    searchesRobe,
    talkToEnclaveGuard,
    talkToShaman,
    triesEntrance,
    weaponsDoNothing,
} from './enclave';
import { pullsLever, readsScroll } from './ending';
import {
    CITY_GUARD,
    GATE_GUARD,
    GATE_LEAVES,
    GOLD_GUARD,
    WALL_GUARD,
    answersRiddle,
    climbsWall,
    goldForGuard,
    opensGate,
    showsGateGuard,
    showsWallGuard,
    talkToCityGuard,
    talkToGateGuard,
    talkToWallGuard,
} from './guards';
import { WATCH_JOURNAL } from './journal';
import { POTION_HOOKS } from './potion';
import { bitesRockCake } from './rock-cake';
import { ROPE_TREE, swingsToGrew } from './rope';
import { MAD, SCARED, TEACHERS, talkToMad, talkToScared, talkToTeacher } from './skavids';
import { QUEST_ID, watchVarps } from './stages';
import { DEATH_RUNE, GOLD_BAR, NIGHTSHADE, Part, RELIC, ROCK_CAKE, SPELL_SCROLL, TOBANS_KEY, gives } from './things';
import { WIZARD, holdsOut, talkToWizard } from './wizard';

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const heldOut = { type: 'item_on_npc', walkTo: true } as const;
const inInventory = { type: 'item_interaction', widgets: widgets.inventory } as const;
const PARTS = Object.values(Part);

const partsDoNotFit = ({ player }: { player: Player }): void => {
    player.sendMessage(`I think these fit together, but I can't seem to make them fit.`);
    player.sendMessage('I am going to need someone with experience to help me with this.');
};

export default {
    pluginId: 'rs:watch_tower',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 128,
            name: 'Watch Tower',
            points: 4,
            journalHandler: WATCH_JOURNAL,
            varps: watchVarps,
            onComplete: {
                /**
                 * Lost City's, whose first line is from a picture kept in December 2004. UNVERIFIED (MT-92): the lines below it, the relic, which the remake's picture
                 * has not, and the jingle. A picture or film of the scroll from before December 2006 would settle all three.
                 */
                questCompleteWidget: {
                    title: 'You have finished the Watchtower Quest.',
                    rewardText: ['15,250 Magic XP', '5,000 Coins', 'Watchtower Teleport Spell'],
                    itemId: gameId(RELIC),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('magic', 15250);
                    gives(player, 'rs:coins', 5000);
                    gives(player, SPELL_SCROLL);
                },
            },
        }),
    ],
    hooks: [
        // The tower
        ...classicTalkHooks(WIZARD, QUEST_ID, talkToWizard),
        { ...heldOut, npcs: WIZARD, handler: holdsOut },
        { ...clicked, objectIds: BUSHES.map(object), options: 'search', handler: searchesBush },
        { ...clicked, objectIds: object(2794), options: 'pull', handler: pullsLever },
        { ...inInventory, itemIds: SPELL_SCROLL, options: 'read', handler: readsScroll },
        // The chiefs and their parts
        ...classicTalkHooks(OG, QUEST_ID, talkToOg),
        ...classicTalkHooks(GREW, QUEST_ID, talkToGrew),
        ...classicTalkHooks(TOBAN, QUEST_ID, talkToToban),
        ...classicTalkHooks(GORAD, QUEST_ID, talkToGorad),
        { ...heldOut, npcs: [OG, GREW, TOBAN], handler: paysChief },
        { type: 'npc_death', npcs: GORAD, handler: goradFalls },
        { ...clicked, objectIds: object(2790), options: 'open', handler: opensTobansChest },
        { type: 'item_on_object', objectIds: object(2790), itemIds: TOBANS_KEY, walkTo: true, handler: keyOnTobansChest },
        { type: 'item_on_object', objectIds: object(ROPE_TREE), walkTo: false, handler: swingsToGrew },
        {
            type: 'item_on_item',
            items: PARTS.flatMap((item1, nth) => PARTS.slice(nth + 1).map(item2 => ({ item1, item2 }))),
            handler: partsDoNotFit,
        },
        // The city
        { ...clicked, objectIds: GATE_LEAVES.map(object), options: 'open', handler: opensGate },
        { ...clicked, objectIds: object(2832), options: 'climb-over', handler: climbsWall },
        ...classicTalkHooks([GATE_GUARD, GOLD_GUARD], QUEST_ID, talkToGateGuard),
        ...classicTalkHooks(WALL_GUARD, QUEST_ID, talkToWallGuard),
        ...classicTalkHooks(CITY_GUARD, QUEST_ID, talkToCityGuard),
        { ...heldOut, npcs: GATE_GUARD, handler: showsGateGuard },
        { ...heldOut, npcs: GOLD_GUARD, itemIds: GOLD_BAR, handler: goldForGuard },
        { ...heldOut, npcs: WALL_GUARD, handler: showsWallGuard },
        // Before the general hook for all that is eaten, which knows no such food and says nothing
        { ...inInventory, itemIds: ROCK_CAKE, options: 'eat', priority: 1, handler: bitesRockCake },
        { ...heldOut, npcs: CITY_GUARD, itemIds: DEATH_RUNE, handler: answersRiddle },
        {
            ...clicked,
            objectIds: [SPIDER_CHEST, LUCKY_CHEST].map(object),
            options: 'open',
            scriptArriveDelay: true,
            handler: opensCityChest,
        },
        plainTalk('rs:ogre_chieftain', [npc => [Mood.angry, `Grrr! Go away from me, vermin!`]]),
        plainTalk('rs:ogre_guard:861', [npc => [Mood.angry, `What do you want, small thing?\nLeave us alone!`]]),
        // Under it
        { ...clicked, objectIds: CAVE_MOUTHS.map(object), options: 'enter', handler: entersCave },
        { ...clicked, objectIds: CAVE_EXITS.map(object), options: 'leave', handler: leavesCave },
        { ...clicked, objectIds: object(2835), options: 'search', handler: searchesRock },
        { type: 'area_enter', areas: NEAR_ROPE, handler: findsRope },
        { ...clicked, objectIds: object(ROPE_OUT), options: 'climb', handler: climbsRopeOut },
        { ...clicked, objectIds: object(2823), options: 'climb-down', handler: climbsIntoYanille },
        { ...clicked, objectIds: object(2811), options: 'enter', handler: entersTobansTunnel },
        { ...clicked, objectIds: object(2812), options: 'climb-down', handler: leavesToban },
        ...classicTalkHooks(SCARED, QUEST_ID, talkToScared),
        ...classicTalkHooks(TEACHERS, QUEST_ID, talkToTeacher),
        ...classicTalkHooks(MAD, QUEST_ID, talkToMad),
        // The enclave
        { ...clicked, objectIds: object(2804), options: 'enter', handler: triesEntrance },
        ...classicTalkHooks(ENCLAVE_GUARD, QUEST_ID, talkToEnclaveGuard),
        { ...heldOut, npcs: ENCLAVE_GUARD, itemIds: NIGHTSHADE, handler: nightshadeOnGuard },
        { ...clicked, objectIds: [object(2814), object(2815)], options: 'open', handler: gateIsLocked },
        { ...clicked, objectIds: object(2813), options: 'enter', handler: leavesEnclave },
        ...classicTalkHooks(SHAMAN, QUEST_ID, talkToShaman),
        { ...heldOut, npcs: SHAMAN, handler: potionOnShaman },
        { type: 'combat_modifier', stages: ['maxHit', 'damage'], handler: weaponsDoNothing },
        { type: 'combat_hit', sources: 'player', targets: 'npc', npcs: SHAMAN, handler: blowComesBack },
        { ...clicked, objectIds: object(2816), options: 'prospect', handler: looksAtRock },
        { ...clicked, objectIds: object(2816), options: 'mine', handler: minesRock },
        { ...inInventory, itemIds: 'rs:shaman_robe', options: 'search', handler: searchesRobe },
        ...POTION_HOOKS,
    ],
};
