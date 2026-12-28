import type { ItemInteractionActionHook, itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { PASS } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { setPickupRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { WHEELS } from '@plugins/skills/crafting/spinning-wheel.plugin';
import {
    DRINKS,
    LIT_OBJECT,
    SALESMAN,
    STRANGE_OBJECT,
    WORKMAN,
    drinkOnWorkman,
    lightsObject,
    objectOnPipe,
    putsInPipe,
    talkToSalesman,
} from './beer';
import { BRUNDT, givesName, talkToBrundt } from './brundt';
import { tribesGear } from './gear';
import { DRAUGEN, draugenIsBeaten, findsNothingMore, locates } from './hunt';
import { FREMENNIK_TRIALS_JOURNAL } from './journal';
import { KOSCHEI, climbsDown, climbsUp, diesDownThere, fallsToKoschei, formIsBeaten, offTheRoof, toTheRoof, wakesAbove } from './koschei';
import {
    ASKELADDEN,
    FLEECE,
    LALLI,
    PET_ROCK,
    POT_TAKES,
    feedsRock,
    intoTheCauldron,
    spinsFleece,
    strokesRock,
    talkToAskeladden,
    talkToLalli,
    talksToRock,
    triesHisCave,
} from './lalli';
import {
    BLESSED_LYRE,
    BRANCH,
    FISH,
    LYRE,
    OLAF,
    TELEPORT_LYRES,
    UNSTRUNG,
    carvesLyre,
    cutsBranch,
    offersFish,
    playsHome,
    stringsLyre,
    talkToOlaf,
    triesPlainLyre,
} from './lyre';
import { DRINKERS, KEG, MANNI, WEAK_KEG, changesBeer, kegGuarded, talkToDrinker, talkToManni } from './manni';
import { climbsBack, climbsOut, climbsRope, goesDown, throughPortal } from './maze';
import { PEER, talkToPeer } from './peer';
import { HOUSE } from './peers-house';
import { FULL_TALISMAN, SIGLI, TALISMAN, talkToSigli } from './sigli';
import { BOUNCER, HECKLERS, opensStageDoor, playsBlessedLyre, talkToBouncer, talkToHeckler } from './stage';
import { QUEST_ID, isUnderWay, trialsVarps } from './stages';
import { SWENSEN, talkToSwensen } from './swensen';
import { THORVALD, sardineOnThorvald, talkToThorvald } from './thorvald';
import { TOWN } from './town';
import { CITIZENS, FISHERMAN, KEEPERS, SAILOR_OF_MISCELLANIA, sailsHome, talkToCitizen, talkToFisherman, talkToSailor } from './townsfolk';
import { SAILOR } from './trades';
import {
    ANIMAL_PARTS,
    ASKELADDEN_ON_THE_ISLAND,
    BARDUR,
    itemOnBardur,
    partOnAskeladden,
    talkToAskeladdenOnTheIsland,
    talkToBardur,
} from './waterbirth-folk';

const HELM = 'rs:fremennik_helm';
/** Jagex's manual (1838, 13 August 2006): the same for each. */
const EXPERIENCE = 2812.4;
const REWARDED = [
    'attack',
    'defence',
    'strength',
    'hitpoints',
    'woodcutting',
    'fletching',
    'fishing',
    'crafting',
    'agility',
    'thieving',
] as const;

const PIPE = 'rs:object/4162';
/** Thorvald's: down to Koschei or up on the roof, up from him, and off the roof. */
const WARRIORS_LADDER = { house: 'rs:object/4187', ground: 'rs:object/4188', roof: 'rs:object/4189' } as const;
/** Swensen's: down, back up, out at the far end, the ropes, and the portals, of which 4157 are the wrong ones. */
const MAZE = { down: 'rs:object/4158', back: 'rs:object/4159', out: 'rs:object/4160', rope: 'rs:object/4161' } as const;
const PORTALS = [
    'rs:object/4150',
    'rs:object/4151',
    'rs:object/4152',
    'rs:object/4153',
    'rs:object/4154',
    'rs:object/4155',
    'rs:object/4156',
    'rs:object/4157',
];

const ALTAR = 'rs:object/4141';
const SWAYING_TREE = 'rs:object/4142';
const LALLIS_CAVE = 'rs:object/4147';
const STAGE_DOOR = 'rs:object/4148';
const CAULDRON = 'rs:object/4149';

const clicked = (
    objectIds: string | string[],
    options: string,
    handler: objectInteractionActionHandler,
): ObjectInteractionActionHook & { type: 'object_interaction' } => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    scriptArriveDelay: true,
    handler,
});

const fromThePack = (
    itemIds: string | string[],
    options: string,
    handler: itemInteractionActionHandler,
): ItemInteractionActionHook & { type: 'item_interaction' } => ({
    type: 'item_interaction',
    widgets: widgets.inventory,
    itemIds,
    options,
    handler,
});

setPickupRule('fremennik-trials keg', kegGuarded);
setEquipRule('fremennik-trials gear', tribesGear);

export default {
    pluginId: 'rs:the_fremennik_trials_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 66,
            name: 'The Fremennik Trials',
            points: 3,
            journalHandler: FREMENNIK_TRIALS_JOURNAL,
            varps: trialsVarps,
            onComplete: {
                /** As it was in June 2008 and in March 2013, its second "the" and the helm's place too. UNVERIFIED (FT-19): that it was so in 2006, and the jingle. */
                questCompleteWidget: {
                    title: 'You have completed the The Fremennik Trials Quest!',
                    pointsText: '3 Quest Points, 2.8k XP in:',
                    rewardText: [
                        'Strength, Defence, Attack,',
                        'Hitpoints, Fishing, Thieving,',
                        'Agility, Crafting, Fletching,',
                        'Woodcutting',
                    ],
                    itemId: gameId(HELM),
                    modelZoom: 260,
                    modelDown: 40,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    // Asked for before the experience, so that it is said before any level that brings
                    givesName(player);
                    for (const skill of REWARDED) {
                        player.skills.addExp(skill, EXPERIENCE);
                    }
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(BRUNDT, QUEST_ID, talkToBrundt),
        ...classicTalkHooks(CITIZENS, QUEST_ID, talkToCitizen),
        ...classicTalkHooks(SWENSEN, QUEST_ID, talkToSwensen),
        ...classicTalkHooks(SIGLI, QUEST_ID, talkToSigli),
        ...classicTalkHooks(PEER, QUEST_ID, talkToPeer),
        ...classicTalkHooks(THORVALD, QUEST_ID, talkToThorvald),
        { type: 'item_on_npc', npcs: THORVALD, itemIds: 'rs:raw_sardine', walkTo: true, handler: sardineOnThorvald },
        ...classicTalkHooks(FISHERMAN, QUEST_ID, talkToFisherman),
        ...classicTalkHooks(SAILOR, QUEST_ID, talkToSailor),
        ...classicTalkHooks(SAILOR_OF_MISCELLANIA, QUEST_ID, sailsHome),
        ...KEEPERS,
        // On Waterbirth Island
        ...classicTalkHooks(ASKELADDEN_ON_THE_ISLAND, QUEST_ID, talkToAskeladdenOnTheIsland),
        { type: 'item_on_npc', npcs: ASKELADDEN_ON_THE_ISLAND, itemIds: ANIMAL_PARTS, walkTo: true, handler: partOnAskeladden },
        ...classicTalkHooks(BARDUR, QUEST_ID, talkToBardur),
        { type: 'item_on_npc', npcs: BARDUR, walkTo: true, handler: itemOnBardur },
        // Thorvald's
        clicked(WARRIORS_LADDER.house, 'climb-down', climbsDown),
        clicked(WARRIORS_LADDER.house, 'climb-up', toTheRoof),
        clicked(WARRIORS_LADDER.roof, 'climb-down', offTheRoof),
        clicked(WARRIORS_LADDER.ground, 'climb-up', climbsUp),
        { type: 'npc_defeat', npcs: KOSCHEI, handler: formIsBeaten },
        { type: 'player_defeat', handler: fallsToKoschei },
        { type: 'player_death', handler: diesDownThere },
        { type: 'player_init', handler: wakesAbove },
        ...HOUSE,
        ...TOWN,
        // Swensen's
        clicked(MAZE.down, 'climb-down', goesDown),
        clicked(MAZE.back, 'climb-up', climbsBack),
        clicked(MAZE.out, 'climb-up', climbsOut),
        clicked(MAZE.rope, 'climb-up', climbsRope),
        clicked(PORTALS, 'use', throughPortal),
        // Sigli's
        fromThePack(TALISMAN, 'locate', locates),
        fromThePack(FULL_TALISMAN, 'locate', findsNothingMore),
        { type: 'npc_defeat', npcs: DRAUGEN, handler: draugenIsBeaten },
        // Manni's trial
        ...classicTalkHooks(MANNI, QUEST_ID, talkToManni),
        ...classicTalkHooks(DRINKERS, QUEST_ID, talkToDrinker),
        { type: 'item_on_npc', npcs: WORKMAN, itemIds: DRINKS, walkTo: true, handler: drinkOnWorkman },
        {
            type: 'npc_interaction',
            npcs: SALESMAN,
            options: 'talk-to',
            walkTo: true,
            priority: 10,
            mayPass: true,
            handler: action => (isUnderWay(action.player) ? talkToSalesman(action) : PASS),
        },
        { type: 'item_on_item', items: [{ item1: 'rs:tinderbox', item2: STRANGE_OBJECT }], handler: lightsObject },
        { type: 'item_on_object', objectIds: PIPE, itemIds: LIT_OBJECT, walkTo: true, handler: objectOnPipe },
        { type: 'object_interaction', objectIds: PIPE, options: 'put-inside', walkTo: true, handler: putsInPipe },
        { type: 'item_on_item', items: [{ item1: WEAK_KEG, item2: KEG }], handler: changesBeer },
        // Olaf's
        ...classicTalkHooks(OLAF, QUEST_ID, talkToOlaf),
        ...classicTalkHooks(LALLI, QUEST_ID, talkToLalli),
        ...classicTalkHooks(ASKELADDEN, QUEST_ID, talkToAskeladden),
        ...classicTalkHooks(BOUNCER, QUEST_ID, talkToBouncer),
        ...classicTalkHooks(HECKLERS, QUEST_ID, talkToHeckler),
        { type: 'object_interaction', objectIds: LALLIS_CAVE, options: 'enter', walkTo: true, handler: triesHisCave },
        { type: 'item_on_object', objectIds: CAULDRON, itemIds: POT_TAKES, walkTo: true, handler: intoTheCauldron },
        fromThePack(PET_ROCK, 'feed', feedsRock),
        fromThePack(PET_ROCK, 'stroke', strokesRock),
        fromThePack(PET_ROCK, 'talk-to', talksToRock),
        { type: 'object_interaction', objectIds: SWAYING_TREE, options: 'cut-branch', walkTo: true, handler: cutsBranch },
        { type: 'item_on_item', items: [{ item1: 'rs:knife', item2: BRANCH }], handler: carvesLyre },
        { type: 'item_on_item', items: [{ item1: 'rs:golden_wool', item2: UNSTRUNG }], handler: stringsLyre },
        { type: 'item_on_object', objectIds: ALTAR, itemIds: FISH, walkTo: true, handler: offersFish },
        { type: 'item_on_object', objectIds: WHEELS, itemIds: FLEECE, walkTo: true, handler: spinsFleece },
        fromThePack(LYRE, 'play', triesPlainLyre),
        fromThePack(BLESSED_LYRE, 'play', playsBlessedLyre),
        fromThePack(TELEPORT_LYRES, 'play', playsHome),
        { type: 'object_interaction', objectIds: STAGE_DOOR, options: 'open', walkTo: true, handler: opensStageDoor },
    ],
};
