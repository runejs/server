import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { ACROSS_THE_BOOTH, standsBehindBooth } from '@plugins/objects/bank/bank.plugin';
import { ANIMATED, ANIMATOR, armourStruck, ownerDied, useAnimator } from './animator';
import {
    DEFENCE_BUTTONS,
    DEFENCE_POSTER,
    SEES_CATAPULT,
    SHIELD,
    TARGET,
    choosesDefence,
    leavesTarget,
    logsInUpstairs,
    readDefencePoster,
    seesCatapult,
    shieldUp,
} from './catapult';
import {
    CYCLOPES,
    DEFENDERS,
    ENCLOSURE,
    cyclopsDied,
    goThroughCyclopesDoors,
    leavesEnclosure,
    logsInAmongCyclopes,
    onlyMelee,
    showDefender,
} from './cyclopes';
import { DUMMY_OBJECTS, POSTER, SEEN_FROM, hitDummy, logsInBeside, readPoster, seesDummies } from './dummies';
import {
    ANIMATION_ROOM_DOORS,
    DUMMY_ROOM_DOOR,
    FRONT_DOOR,
    NORTHERN_HEAVY_DOOR,
    SOUTHERN_HEAVY_DOOR,
    TARGET_ROOM_DOOR,
    goThroughAnimationRoomDoors,
    goThroughDoor,
    goThroughFrontDoor,
    pushHeavyDoor,
} from './entrance';
import { talkToJade } from './jade';
import { KEG_OBJECTS, STORE_ROOM, diesUnderKegs, leavesStoreRoom, logsInBalancing, pickUpKeg } from './kegs';
import {
    claimShield,
    talkToAjjat,
    talkToGamfred,
    talkToGhommal,
    talkToHarrallak,
    talkToJimmy,
    talkToKamfreena,
    talkToReferee,
    talkToShanomi,
    talkToSloane,
} from './people';
import { SPEAKERS, speaksUp } from './sayings';
import { GROUND_ASHES, SHOT_PILES, dustHands, throwShot } from './shot-put';
import { SHANOMIS, claimTokens } from './tokens';

/**
 * The Warriors' Guild, west of Burthorpe, opened on 13 June 2006: its doors, its people and their book of tokens. Jagex's manual, article
 * 2626, has the rules.
 */
const JADE = 'rs:jade';
standsBehindBooth(JADE, talkToJade);

const REFEREES = ['rs:ref', 'rs:ref:4300'];
const TALKS: [string | string[], npcInteractionActionHandler][] = [
    ['rs:ghommal', talkToGhommal],
    ['rs:harrallak_menarous', talkToHarrallak],
    ['rs:shanomi', talkToShanomi],
    ['rs:ajjat', talkToAjjat],
    ['rs:sloane', talkToSloane],
    ['rs:gamfred', talkToGamfred],
    [REFEREES, talkToReferee],
    ['rs:jimmy', talkToJimmy],
    ['rs:kamfreena', talkToKamfreena],
];

/** Their talk gives way to any quest that speaks through them. */
const BEHIND_QUESTS = { mayPass: true, priority: -20 };

export default {
    pluginId: 'rs:warriors_guild',
    hooks: [
        { type: 'object_interaction', objectIds: FRONT_DOOR, options: 'open', walkTo: true, handler: goThroughFrontDoor },
        {
            type: 'object_interaction',
            objectIds: [TARGET_ROOM_DOOR, DUMMY_ROOM_DOOR],
            options: 'open',
            walkTo: true,
            handler: goThroughDoor,
        },
        {
            type: 'object_interaction',
            objectIds: ANIMATION_ROOM_DOORS,
            options: 'open',
            walkTo: true,
            // Two pairs of the same doors: the animation room's, and Kamfreena's on the top floor
            handler: details => (details.object.level === 0 ? goThroughAnimationRoomDoors(details) : goThroughCyclopesDoors(details)),
        },
        {
            type: 'object_interaction',
            objectIds: [NORTHERN_HEAVY_DOOR, SOUTHERN_HEAVY_DOOR],
            options: 'open',
            walkTo: true,
            // Two ticks from the tile to the push, by whose steps soever one came onto it (OSRS 1698, t3657 to t3659)
            scriptArriveDelay: true,
            handler: pushHeavyDoor,
        },
        ...TALKS.map(([npcs, handler]) => ({
            type: 'npc_interaction' as const,
            npcs,
            options: 'talk-to',
            walkTo: true,
            ...BEHIND_QUESTS,
            handler,
        })),
        {
            type: 'npc_interaction',
            npcs: JADE,
            options: 'talk-to',
            walkTo: true,
            approachRange: ACROSS_THE_BOOTH,
            ...BEHIND_QUESTS,
            handler: talkToJade,
        },
        {
            type: 'npc_interaction',
            npcs: ['rs:ajjat', 'rs:gamfred', 'rs:sloane', 'rs:kamfreena', ...REFEREES],
            options: 'claim-tokens',
            walkTo: true,
            handler: ({ player, npc }) => claimTokens(player, npc),
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:shanomi',
            options: 'claim-tokens',
            walkTo: true,
            handler: ({ player, npc }) => claimTokens(player, npc, SHANOMIS),
        },
        { type: 'npc_interaction', npcs: 'rs:gamfred', options: 'claim-shield', walkTo: true, handler: claimShield },
        { type: 'npc_init', npcs: SPEAKERS, handler: speaksUp },
        { type: 'item_on_object', objectIds: ANIMATOR, walkTo: true, scriptArriveDelay: true, handler: useAnimator },
        // Behind the hook that has a struck NPC strike back
        { type: 'combat_hit', npcs: ANIMATED, targets: 'npc', priority: -100, handler: armourStruck },
        { type: 'player_death', handler: ownerDied },
        { type: 'area_enter', areas: SEEN_FROM, handler: seesDummies },
        { type: 'player_init', handler: logsInBeside },
        { type: 'object_interaction', objectIds: DUMMY_OBJECTS, options: 'hit', walkTo: true, handler: hitDummy },
        { type: 'object_interaction', objectIds: POSTER, options: 'view', walkTo: true, handler: readPoster },
        { type: 'object_interaction', objectIds: DEFENCE_POSTER, options: 'view', walkTo: true, handler: readDefencePoster },
        { type: 'area_enter', areas: SEES_CATAPULT, handler: seesCatapult },
        { type: 'area_leave', areas: TARGET, handler: leavesTarget },
        { type: 'player_init', handler: logsInUpstairs },
        { type: 'equipment_change', itemIds: SHIELD, eventType: 'equip', handler: shieldUp },
        { type: 'button', ...DEFENCE_BUTTONS, handler: choosesDefence },
        { type: 'object_interaction', objectIds: SHOT_PILES, options: 'throw', walkTo: true, handler: throwShot },
        { type: 'item_interaction', itemIds: GROUND_ASHES, options: 'dust-hands', handler: dustHands },
        { type: 'object_interaction', objectIds: KEG_OBJECTS, options: 'pick-up', walkTo: true, handler: pickUpKeg },
        { type: 'area_leave', areas: STORE_ROOM, handler: leavesStoreRoom },
        { type: 'player_death_rules', handler: diesUnderKegs },
        { type: 'player_init', handler: logsInBalancing },
        { type: 'item_on_npc', npcs: 'rs:kamfreena', itemIds: DEFENDERS, walkTo: true, handler: showDefender },
        { type: 'area_leave', areas: ENCLOSURE, handler: leavesEnclosure },
        { type: 'player_init', handler: logsInAmongCyclopes },
        { type: 'npc_death', npcs: CYCLOPES, handler: cyclopsDied },
        { type: 'combat_modifier', stages: 'maxHit', combatTypes: ['ranged', 'magic'], handler: onlyMelee },
    ],
} satisfies ContentPlugin;
