import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The rework's two cutscenes, each on a private stage: the words are 2009scape's (JulietCutscenePlugin, RJCutscenePlugin),
 * how they play is filmed. Its chatheads are mostly null (the default head, here Mood.neutral), THINKING is Mood.confused
 * and FURIOUS Mood.angry.
 *
 * The sound is a film's of 26 February 2013 (aY_iTO5mqSo), the game of August 2007: the jingle "Cadava Potion" (120) from 13:05.8, as
 * the balcony is seen, Juliet's gulp 7.7 seconds and four lines later (liquid, 13:13.49) and her cry as she falls (female_death,
 * 13:16.50); and "Romeo Falls in Love" (168) from 14:40.3, all through the crypt, 41 seconds before the scroll (15:21.3).
 */

/*
 * The cameras and the pauses that wait for nobody are those of a recording (OSRS, revision 240), as the TSPS project wrote them down
 * (docs/f2p-varrock-parity.md, RomeoAndJuliet.Quest.js at d9d9433); the films of 2007 show the same pictures.
 */

const CADAVA_POTION = 'rs:jingle_120';
const ROMEO_FALLS_IN_LOVE = 'rs:jingle_168';
const LIQUID = 2401;
const FEMALE_DEATH = 505;

/** The door from Juliet's room to its south balcony (435: wall 1533, type 0, rotation 3), and its open leaf. */
const BALCONY_DOOR = { id: 1533, at: { x: 3158, y: 3427 } };
const OPEN_LEAF = { id: 1534, at: { x: 3158, y: 3426 }, type: 0, rotation: 2 };

/** Where the player stands, and is left. */
const ON_THE_BALCONY = { x: 3157, y: 3425 };

/** Along the balcony from outside it, south-west; and rounder to the door as it opens. */
const ALONG_THE_BALCONY = { moveTo: { x: 3153, y: 3422, height: 375 }, lookAt: { x: 3156, y: 3425, height: 175 } };
const AT_THE_DOOR = { moveTo: { x: 3156, y: 3421, height: 425 }, lookAt: { x: 3157, y: 3426, height: 125 } };

/**
 * A line holds the clock until it is clicked away, and what stands at the same tick after it follows in the tick of the click: so all that
 * comes without a wait stands at one tick.
 */
const DRINKS = 2;
const LIES_THERE = DRINKS + 5;

/**
 * Juliet drinks the potion on her balcony; her cousin Phillipa rehearses her grief until Draul Leptoc comes running. The
 * words are 2009scape's, how it plays is on six films of 2007, all alike (research/CUTSCENES-ON-FILM.md 1; wOOq9nJ4ih4,
 * 12 July, 0:09 to 0:52, and QSFUImmUpKs, 7 June, 4:23 to 4:42): Phillipa and Juliet along the wall, the player before them; the door
 * shut until Draul opens it, as the camera glides round to it; his second line once he is out; Juliet lying where she fell to the end,
 * which 836, human_death, sees to: its last frame lasts; and the player left standing on the balcony.
 */
export const JULIET_CUTSCENE: Cutscene = Cutscene.parse({
    id: 'romeo_and_juliet_balcony',
    darkAfter: 3,
    stage: { around: { x: 3157, y: 3425, level: 1 }, radiusChunks: 1 },
    player: { at: ON_THE_BALCONY, face: 'NORTH' },
    actors: {
        juliet: { npc: 'rs:juliet', at: { x: 3157, y: 3426 }, face: 'SOUTH' },
        phillipa: { npc: 'rs:phillipa', at: { x: 3156, y: 3426 }, face: 'EAST' },
        draul: { npc: 'rs:draul_leptoc', at: { x: 3158, y: 3427 }, face: 'SOUTH' },
    },
    steps: [
        { at: 0, minimap: 'black' },
        { at: 0, tabs: 'hidden' },
        { at: 0, jingle: CADAVA_POTION },
        { at: 0, actor: 'juliet', face: 'player' },
        { at: 0, actor: 'draul', face: 'player' },
        { at: 0, actor: 'phillipa', face: 'juliet' },
        { at: 0, actor: 'player', face: 'juliet' },
        // Her room as the player sees it themselves, while it is still dusk, and then the camera with her first words (aY_iTO5mqSo, 13:05)
        { at: DRINKS, camera: ALONG_THE_BALCONY },
        {
            at: DRINKS,
            dialogue: [
                { who: 'npc', actor: 'juliet', emote: Mood.neutral, text: `Oh, here's Phillipa, my cousin...she's in on the plot too!` },
                { who: 'npc', actor: 'juliet', emote: Mood.neutral, text: `She's going to make it seem even more convincing!` },
                { who: 'npc', actor: 'phillipa', emote: Mood.neutral, text: `Yes, I'm quite the actress! Good luck dear cousin!` },
                { who: 'npc', actor: 'juliet', emote: Mood.neutral, text: `Right...bottoms up!` },
            ],
        },
        // She drinks as her last word is clicked away: human_drink_from_vial_cadava, the 435 cache's drink of this update, the cadava potion
        // in her hand. The waits from click to line are measured on aY_iTO5mqSo (13:13.4 to 13:36.2, fifteen stills a second)
        { at: DRINKS, actor: 'juliet', anim: 3284 },
        { at: DRINKS, sound: { id: LIQUID } },
        { at: DRINKS + 2, dialogue: [{ who: 'npc', actor: 'juliet', emote: Mood.confused, text: `Urk!` }] },
        { at: DRINKS + 3, actor: 'juliet', anim: 836 },
        { at: DRINKS + 3, sound: { id: FEMALE_DEATH } },
        {
            at: LIES_THERE,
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
                    text: `OH NO...JULIET HAS...DIED?....\nOooooohhhhhh....(sob), (sob).Juliet...my poor dead cousin!`,
                },
            ],
        },
        // At her last word he opens the door and speaks, and the camera glides round to it for some 1.4 seconds
        { at: LIES_THERE, object: { remove: BALCONY_DOOR } },
        { at: LIES_THERE, object: { add: OPEN_LEAF } },
        { at: LIES_THERE, camera: { ...AT_THE_DOOR, speed: { base: 5, scale: 5 } } },
        { at: LIES_THERE, actor: 'player', face: 'draul' },
        { at: LIES_THERE, dialogue: [{ who: 'npc', actor: 'draul', emote: Mood.neutral, text: `What's all that screaming?` }] },
        { at: LIES_THERE, actor: 'draul', walk: [{ x: 3158, y: 3426 }], ticks: 2 },
        {
            at: LIES_THERE + 2,
            dialogue: [{ who: 'npc', actor: 'draul', emote: Mood.neutral, text: `Oh no! My poor daughter...what has become of you?` }],
        },
        {
            at: LIES_THERE + 2,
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
    length: LIES_THERE + 3,
    end: { at: ON_THE_BALCONY },
});

/** The tile east of the crypt's west end where the walk from the tomb turns towards Juliet. */
const CRYPT_WEST_END = { x: 2326, y: 4645 };

/** The two of them by the stairs. */
const BY_THE_STAIRS = { moveTo: { x: 2330, y: 4641, height: 400 }, lookAt: { x: 2342, y: 4655, height: 25 } };
/** The look at Juliet: a swing to a view over the crypt, then past the coffin and right up to her. */
const OVER_THE_CRYPT = { moveTo: { x: 2334, y: 4647, height: 375 }, lookAt: { x: 2322, y: 4639, height: 250 } };
const PAST_THE_COFFIN = { moveTo: { x: 2330, y: 4647, height: 375 }, lookAt: { x: 2320, y: 4639, height: 250 } };
const CLOSE_TO_JULIET = { moveTo: { x: 2324, y: 4644, height: 250 }, lookAt: { x: 2320, y: 4639, height: 200 } };
const SWING = { base: 10, scale: 10 };
const GLIDE = { base: 5, scale: 5 };
/** Their first words in the light, and the look at Juliet as they are clicked away. */
const LOOK = 5;
const BACK = LOOK + 15;
/** He is told to go over to her, and goes as his answer is clicked away. */
const SENT_TO_HER = BACK + 1;
/** Her body from the side, as Romeo comes to it. */
const BESIDE_JULIET = { moveTo: { x: 2322, y: 4639, height: 300 }, lookAt: { x: 2328, y: 4654, height: 25 } };
const HE_SPEAKS = SENT_TO_HER + 14;

/**
 * Romeo comes to the crypt for Juliet and meets Phillipa instead. Juliet is the crypt's own scenery (12133 at
 * 2322,4642), not an NPC. 2009scape adds a second, unconfigured Romeo by mistake; one is spawned here. How it plays is on
 * three videos of 2007, all alike (research/CUTSCENES-ON-FILM.md 2; wOOq9nJ4ih4, 12 July, 1:51 to 2:31): the first two lines
 * in the dark, a moment of the ordinary view, and the cameras above.
 */
export const CRYPT_CUTSCENE: Cutscene = Cutscene.parse({
    id: 'romeo_and_juliet_crypt',
    darkAfter: 3,
    // The square has loaded by 15:20.5 and stays black, the scroll and the light come at 15:20.9 (aY_iTO5mqSo, 26 February 2013)
    darkWhenBack: 2,
    stage: { around: { x: 2328, y: 4644, level: 0 }, radiusChunks: 1 },
    // The two of them at the foot of the stairs, face to face
    player: { at: { x: 2333, y: 4646 }, face: 'SOUTH' },
    actors: {
        romeo: { npc: 'rs:romeo', at: { x: 2333, y: 4645 }, face: 'NORTH' },
        phillipa: { npc: 'rs:phillipa', at: { x: 2334, y: 4645 }, enters: HE_SPEAKS },
    },
    steps: [
        { at: 0, minimap: 'black' },
        { at: 0, tabs: 'hidden' },
        { at: 0, jingle: ROMEO_FALLS_IN_LOVE },
        // The first two lines are spoken in the dark
        { at: 0, darkness: 4 },
        {
            at: 0,
            dialogue: [
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `This is pretty scary...` },
                // So on film, with the space before the comma: aY_iTO5mqSo (26 February 2013), 14:42
                { who: 'player', emote: Mood.neutral, text: `Oh , be quiet...` },
            ],
        },
        { at: 0, fade: 'in' },
        { at: 3, camera: BY_THE_STAIRS },
        { at: LOOK, dialogue: [{ who: 'player', emote: Mood.neutral, text: `We're here. Look, Juliet is over there!` }] },
        { at: LOOK, camera: { ...OVER_THE_CRYPT, speed: SWING } },
        { at: LOOK + 5, camera: { ...PAST_THE_COFFIN, speed: GLIDE } },
        { at: LOOK + 8, camera: { ...CLOSE_TO_JULIET, speed: GLIDE } },
        { at: BACK, camera: BY_THE_STAIRS },
        {
            at: SENT_TO_HER,
            dialogue: [
                { who: 'player', emote: Mood.neutral, text: `You go over to her...and I'll go and wait over here...` },
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Ohhh, ok then...` },
            ],
        },
        // Round the coffins and the wall between them on the way the client's pathfinder takes, as 2009scape's
        // addPath and Pathfinder do: a straight line from the tomb stops at the wall east of Juliet (2330,4643)
        { at: SENT_TO_HER, actor: 'romeo', walk: [CRYPT_WEST_END, { x: 2323, y: 4643 }] },
        { at: SENT_TO_HER + 1, camera: BESIDE_JULIET },
        // Phillipa comes down the stairs as Romeo finds the body, and walks up to him while he talks to it
        { at: HE_SPEAKS, actor: 'phillipa', walk: [CRYPT_WEST_END, { x: 2325, y: 4644 }], cutShort: true },
        {
            at: HE_SPEAKS,
            dialogue: [
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Hey...Juliet...` },
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Juliet....?` },
                { who: 'npc', actor: 'romeo', emote: Mood.neutral, text: `Oh dear...you seem to be dead.` },
            ],
        },
        // She speaks as his last word is clicked away: she has come up to two tiles from him meanwhile, unless he was read in a hurry
        {
            at: HE_SPEAKS,
            dialogue: [{ who: 'npc', actor: 'phillipa', emote: Mood.neutral, text: `Hi Romeo...I'm Phillipa!` }],
        },
        { at: HE_SPEAKS, actor: 'romeo', face: 'phillipa' },
        {
            at: HE_SPEAKS,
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
    length: HE_SPEAKS + 1,
    end: 'return',
});
