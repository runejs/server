import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The rework's two cutscenes, from 2009scape's JulietCutscenePlugin and RJCutscenePlugin. 2009scape plays both in a
 * private copy of the region; here each is a private stage around the same tiles. 2009scape's camera packets snap
 * (accel 100) except the crypt's glide over Juliet (accel 55); its chatheads are mostly null (the default head, here
 * Mood.neutral), THINKING is Mood.confused and FURIOUS Mood.angry. 2009scape plays no jingles: the OSRS wiki puts
 * "Cadava Potion" (120) on Juliet's drink and "Romeo Falls in Love" (168) on Romeo's "Wow! You're a fox!".
 *
 * Each cutscene opens with the fade's four ticks of lightening before its first line, as 2009scape's StartPulse opens
 * the dialogue a tick after the fade: a line on tick 0 would hold the clock, and the fade with it, in the dark.
 */

/** The balcony door between Draul Leptoc's room and the balcony (435: wall 1533, type 0, rotation 2). */
const BALCONY_DOOR = { id: 1533, at: { x: 3164, y: 3433 } };

/**
 * Juliet drinks the potion on her balcony; her cousin Phillipa rehearses her grief until Draul Leptoc comes running.
 * 2009scape removes an object at (3165,3433,1), where 435 has none: the door that keeps Draul from the balcony is
 * 1533 beside it. 2009scape looks the camera at its own position; it looks at Juliet here. Juliet stands up again
 * after her death animation, as in 2009scape.
 * UNVERIFIED (MR-11): the fall (836) and the standing up. The cache has 3280 beside this scene's drink, which may be her
 * collapse. A film of the scene would settle it.
 */
export const JULIET_CUTSCENE: Cutscene = Cutscene.parse({
    id: 'romeo_and_juliet_balcony',
    stage: { around: { x: 3164, y: 3431, level: 1 }, radiusChunks: 1 },
    player: { at: { x: 3166, y: 3431 }, face: 'WEST' },
    actors: {
        juliet: { npc: 'rs:juliet', at: { x: 3165, y: 3431 }, face: 'EAST' },
        phillipa: { npc: 'rs:phillipa', at: { x: 3165, y: 3430 }, face: 'EAST' },
        draul: { npc: 'rs:draul_leptoc', at: { x: 3162, y: 3433 }, face: 'EAST' },
    },
    steps: [
        { at: 0, object: { remove: BALCONY_DOOR } },
        { at: 0, camera: { moveTo: { x: 3166, y: 3427, height: 390 }, lookAt: { x: 3165, y: 3431, height: 200 } } },
        { at: 0, actor: 'juliet', face: 'player' },
        { at: 0, actor: 'draul', face: 'player' },
        { at: 0, actor: 'phillipa', face: 'juliet' },
        { at: 0, actor: 'player', face: 'juliet' },
        {
            at: 4,
            dialogue: [
                { who: 'npc', actor: 'juliet', emote: Mood.neutral, text: `Oh, here's Phillipa, my cousin...she's in on the plot too!` },
                { who: 'npc', actor: 'juliet', emote: Mood.neutral, text: `She's going to make it seem even more convincing!` },
                { who: 'npc', actor: 'phillipa', emote: Mood.neutral, text: `Yes, I'm quite the actress! Good luck dear cousin!` },
                { who: 'npc', actor: 'juliet', emote: Mood.neutral, text: `Right...bottoms up!` },
            ],
        },
        // human_drink_from_vial_cadava, the 435 cache's drink of this update, the cadava potion in her hand
        { at: 5, actor: 'juliet', anim: 3284 },
        { at: 5, jingle: 120 },
        { at: 7, dialogue: [{ who: 'npc', actor: 'juliet', emote: Mood.confused, text: `Urk!` }] },
        { at: 8, actor: 'juliet', anim: 836 },
        {
            at: 11,
            dialogue: [
                { who: 'npc', actor: 'phillipa', emote: Mood.confused, text: `Oh no...Juliet has...died!` },
                { who: 'player', emote: Mood.neutral, text: `You might be more believable if you're not smiling when you say it...` },
                { who: 'npc', actor: 'phillipa', emote: Mood.neutral, text: `Oh yeah...you might be right...ok, let's try again.` },
                { who: 'npc', actor: 'phillipa', emote: Mood.neutral, text: `Oh no...Juliet has...died?` },
                { who: 'player', emote: Mood.neutral, text: `Perhaps a bit louder, like you're upset...that your cousin has died!` },
                {
                    who: 'npc',
                    actor: 'phillipa',
                    emote: Mood.neutral,
                    text: `Right...yes...Ok, ok, I think I'm getting my motivation now. Ok, let's try this again!`,
                },
                {
                    who: 'npc',
                    actor: 'phillipa',
                    emote: Mood.angry,
                    text: `OH NO...JULIET HAS...DIED?....Oooooohhhhhh....(sob), (sob).Juliet...my poor dead cousin!`,
                },
                { who: 'npc', actor: 'draul', emote: Mood.neutral, text: `What's all that screaming?` },
            ],
        },
        // Through the open balcony door to the tile north of the player, as 2009scape's pathfinder takes him
        {
            at: 12,
            actor: 'draul',
            walk: [
                { x: 3165, y: 3433 },
                { x: 3166, y: 3432 },
            ],
            ticks: 4,
        },
        {
            at: 12,
            dialogue: [{ who: 'npc', actor: 'draul', emote: Mood.neutral, text: `Oh no! My poor daughter...what has become of you?` }],
        },
        {
            at: 13,
            dialogue: [
                {
                    who: 'npc',
                    actor: 'phillipa',
                    emote: Mood.angry,
                    text: `Poor Juliet...make preparations for her body to be placed in the Crypt...`,
                },
            ],
        },
    ],
    length: 17,
    end: 'return',
});

/** The tile east of the crypt's west end where the walk from the tomb turns towards Juliet. */
const CRYPT_WEST_END = { x: 2326, y: 4645 };
/** Phillipa's walk from the tomb to Romeo's side: ten tiles, a tick each. */
const PHILLIPA_WALK_TICKS = 10;

/**
 * Romeo comes to the crypt for Juliet and meets Phillipa instead. Juliet is the crypt's own scenery (12133 at
 * 2322,4642), not an NPC. 2009scape adds a second, unconfigured Romeo by mistake; one is spawned here. Its look-at for
 * Romeo's walk is 44 tiles off, out of a camera's reach here: the camera looks over the body instead.
 */
export const CRYPT_CUTSCENE: Cutscene = Cutscene.parse({
    id: 'romeo_and_juliet_crypt',
    stage: { around: { x: 2328, y: 4644, level: 0 }, radiusChunks: 1 },
    player: { at: { x: 2334, y: 4646 } },
    actors: {
        romeo: { npc: 'rs:romeo', at: { x: 2334, y: 4645 }, face: 'EAST' },
        phillipa: { npc: 'rs:phillipa', at: { x: 2334, y: 4645 }, enters: 23 },
    },
    steps: [
        { at: 0, camera: { moveTo: { x: 2329, y: 4642, height: 450 }, lookAt: { x: 2336, y: 4646, height: 450 } } },
        {
            at: 4,
            dialogue: [
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `This is pretty scary...` },
                { who: 'player', emote: Mood.neutral, text: `Oh, be quiet...` },
                { who: 'player', emote: Mood.neutral, text: `We're here. Look, Juliet is over there!` },
            ],
        },
        {
            at: 5,
            camera: {
                moveTo: { x: 2328, y: 4648, height: 450 },
                lookAt: { x: 2324, y: 4642, height: 450 },
                speed: { base: 1, scale: 55 },
            },
        },
        { at: 10, camera: { moveTo: { x: 2329, y: 4642, height: 450 }, lookAt: { x: 2336, y: 4646, height: 450 } } },
        {
            at: 10,
            dialogue: [
                { who: 'player', emote: Mood.neutral, text: `You go over to her...and I'll go and wait over here...` },
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Ohhh, ok then...` },
            ],
        },
        { at: 11, camera: { moveTo: { x: 2322, y: 4639, height: 330 }, lookAt: { x: 2322, y: 4643, height: 150 } } },
        // Round the coffins and the wall between them on the way the client's pathfinder takes, as 2009scape's
        // addPath and Pathfinder do: a straight line from the tomb stops at the wall east of Juliet (2330,4643)
        { at: 11, actor: 'romeo', walk: [CRYPT_WEST_END, { x: 2323, y: 4643 }] },
        // Phillipa comes down the stairs as Romeo finds the body, and walks up to him while he talks to it
        { at: 23, actor: 'phillipa', walk: [CRYPT_WEST_END, { x: 2324, y: 4643 }], ticks: PHILLIPA_WALK_TICKS },
        {
            at: 23,
            dialogue: [
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Hey...Juliet...` },
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Juliet....?` },
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Oh dear...you seem to be dead.` },
            ],
        },
        // She speaks once she has arrived beside him
        {
            at: 23 + PHILLIPA_WALK_TICKS,
            dialogue: [{ who: 'npc', actor: 'phillipa', emote: Mood.neutral, text: `Hi Romeo...I'm Phillipa!` }],
        },
        { at: 24 + PHILLIPA_WALK_TICKS, actor: 'romeo', face: 'phillipa' },
        { at: 24 + PHILLIPA_WALK_TICKS, jingle: 168 },
        {
            at: 24 + PHILLIPA_WALK_TICKS,
            dialogue: [
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Wow! You're a fox!` },
                {
                    who: 'npc',
                    actor: 'phillipa',
                    emote: Mood.neutral,
                    text: `It's a shame about Juliet...but perhaps we can meet up later?`,
                },
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Who's Juliet?` },
            ],
        },
    ],
    length: 25 + PHILLIPA_WALK_TICKS,
    end: 'return',
});
