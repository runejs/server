import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { ACROSS_THE_BOOTH } from '@plugins/objects/bank/bank.plugin';
import { ANIMATED, ANIMATOR, armourStruck, ownerDied, useAnimator } from './animator';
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
import { SHANOMIS, claimTokens } from './tokens';

/**
 * The Warriors' Guild, west of Burthorpe, opened on 13 June 2006: its doors, its people and their book of tokens. Jagex's manual, article
 * 2626, has the rules.
 */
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
            handler: goThroughAnimationRoomDoors,
        },
        {
            type: 'object_interaction',
            objectIds: [NORTHERN_HEAVY_DOOR, SOUTHERN_HEAVY_DOOR],
            options: 'open',
            walkTo: true,
            handler: pushHeavyDoor,
        },
        ...TALKS.map(([npcs, handler]) => ({ type: 'npc_interaction' as const, npcs, options: 'talk-to', walkTo: true, handler })),
        {
            type: 'npc_interaction',
            npcs: 'rs:jade',
            options: 'talk-to',
            walkTo: true,
            approachRange: ACROSS_THE_BOOTH,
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
    ],
} satisfies ContentPlugin;
