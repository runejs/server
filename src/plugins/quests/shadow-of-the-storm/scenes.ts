import { Cutscene, type Step } from '@engine/world/actor/player/cutscene/schema';

/**
 * The quest's scenes, to the tile and the tick of two recordings that agree in all of it: 572 (ticks 827, 1144, 1192 and 1357) and 3333
 * (1807, 2089, 2139 and 2452). Tiles are the real map's; the throne room is on level 2.
 */
const ROOM_LEVEL = 2;
const AT_ONCE = { base: 232, scale: 232 };
const SLOWLY = { base: 1, scale: 1 };

type Point = readonly [x: number, y: number, height: number];
const at = ([x, y, height]: Point) => ({ x, y, height });

/** Two packets as they stand in the recordings: where the camera stands and what it looks at, at once, and where it then drifts to. */
const picture = (tick: number, moveTo: Point, lookAt: Point, drift?: Point): Step[] => [
    { at: tick, camera: { moveTo: at(moveTo), lookAt: at(lookAt), speed: AT_ONCE } },
    ...(drift ? [{ at: tick, camera: { moveTo: at(drift), speed: SLOWLY } }] : []),
];

const TABS_LEFT = { but: ['friends', 'ignores', 'music'] };

/** Evil Dave takes the player through: 48 ticks round the room before anybody says a word. */
export const intoThroneRoom: Cutscene = Cutscene.parse({
    id: 'storm_into_throne_room',
    stage: 'shared',
    player: { at: { x: 2720, y: 4883, level: ROOM_LEVEL } },
    actors: { dave: { npc: 'rs:evil_dave:2910', at: { x: 2720, y: 4883 } }, denath: { npc: 'rs:denath', at: { x: 2720, y: 4912 } } },
    hides: { minimap: 'black', tabs: TABS_LEFT },
    steps: [
        { at: 0, jingle: 'rs:jingle_91' },
        { at: 0, dialogue: [{ who: 'text', text: 'Evil Dave escorts you into the demonic throne room.', continue: false }] },
        ...picture(1, [2715, 4883, 375], [2720, 4884, 350]),
        { at: 7, camera: { lookAt: at([2720, 4892, 375]), speed: SLOWLY } },
        ...picture(12, [2720, 4881, 300], [2720, 4884, 150]),
        { at: 12, camera: { moveTo: at([2720, 4891, 1000]), lookAt: at([2720, 4911, 150]), speed: SLOWLY } },
        ...picture(23, [2712, 4902, 600], [2720, 4902, 150]),
        ...picture(29, [2718, 4917, 325], [2720, 4912, 150], [2718, 4917, 325]),
        { at: 35, dialogue: [{ who: 'npc', actor: 'dave', emote: 'HAPPY', text: 'Master! This person wants to join us!' }] },
        { at: 35, camera: { moveTo: at([2718, 4909, 325]), speed: { base: 2, scale: 2 } } },
    ],
    length: 36,
    end: 'stay',
    fade: false,
});

const CHANTS_END = { anim: 2880, sound: 1315, heard: 5, glow: 480 };
/** He is a little behind the others (572 t1360). */
const GOLEM_CHANTS_END = { id: 2885, delay: 2 };

/** The end of a ritual, on the third tick after the last word: the seven raise their arms once more in a glow. */
export const armsRise = (tick: number, names: readonly string[], places: Record<string, { x: number; y: number }>): Step[] => [
    { at: tick, actor: 'player', anim: CHANTS_END.anim },
    ...names.flatMap((actor): Step[] => [
        { at: tick, actor, anim: actor === 'golem' ? GOLEM_CHANTS_END : CHANTS_END.anim, gfx: { id: CHANTS_END.glow } },
        { at: tick, sound: { id: CHANTS_END.sound, from: places[actor], radius: CHANTS_END.heard } },
    ]),
];

export const PORTAL = { id: 6282, at: { x: 2719, y: 4883 } };
export const CLOSING_PORTAL = 10251;
export const CIRCLE = { id: 10252, at: { x: 2719, y: 4899 } };
/** So long it lies there, all four times it is on record, whatever is read meanwhile (572 t1150 to 1159 and t1360 to 1369, 3333 t2095 and t2455). */
export const CIRCLE_LIES = 9;
const CIRCLE_SOUND = 1313;
export const COMES_OR_GOES = 482;

/** Where they all stand for the first ritual, and the player among them. */
export const FIRST_PLACES = {
    denath: { x: 2720, y: 4903 },
    matthew: { x: 2722, y: 4902 },
    jennifer: { x: 2723, y: 4900 },
    eric: { x: 2722, y: 4898 },
    dave: { x: 2720, y: 4897 },
    tanya: { x: 2718, y: 4898 },
    patrick: { x: 2717, y: 4900 },
} as const;
export const FIRST_OWN_PLACE = { x: 2718, y: 4902 };
export const SECOND_PLACES = {
    badden: { x: 2722, y: 4902 },
    golem: { x: 2723, y: 4900 },
    reen: { x: 2722, y: 4898 },
    dave: { x: 2720, y: 4897 },
    patrick: { x: 2718, y: 4898 },
    jennifer: { x: 2717, y: 4900 },
    matthew: { x: 2718, y: 4902 },
} as const;
export const SECOND_OWN_PLACE = { x: 2720, y: 4903 };

/** Each as they are without a sigil in their hands, and with one. */
export const LOOKS = {
    denath: ['rs:denath', 'rs:denath:2905'],
    matthew: ['rs:matthew', 'rs:matthew:2912'],
    jennifer: ['rs:jennifer', 'rs:jennifer:2914'],
    eric: ['rs:eric', 'rs:eric:2907'],
    dave: ['rs:evil_dave:2910', 'rs:evil_dave'],
    tanya: ['rs:tanya', 'rs:tanya:2916'],
    patrick: ['rs:patrick', 'rs:patrick:2918'],
    badden: ['rs:father_badden', 'rs:father_badden:2903'],
    reen: ['rs:father_reen', 'rs:father_reen:2900'],
    golem: ['rs:clay_golem:2927', 'rs:clay_golem:2928'],
} as const;
export type Name = keyof typeof LOOKS;

const actorsOf = (places: Record<string, { x: number; y: number }>) =>
    Object.fromEntries(Object.entries(places).map(([name, place]) => [name, { npc: LOOKS[name as Name][1], at: place }]));
const putDown = (tick: number, names: readonly string[]): Step[] =>
    names.map(actor => ({ at: tick, actor, transform: LOOKS[actor as Name][0] }));

const says = (actor: string, emote: string, text: string) => ({ at: 14, dialogue: [{ who: 'npc', actor, emote, text }] });

/** In which tick of it the circle is drawn, Denath's sigil falls, and the portal begins to close; sigil and portal stay so when it is over. */
export const CIRCLE_DRAWN = 3;
export const DENATH_IS_GONE = 12;
export const PORTAL_CLOSES = 16;

/**
 * Denath goes home, from the third tick after the fifth word (572 t1147, 3333 t2092) to Matthew's last but one words. What each says has
 * its own picture; they walk on while it is read.
 */
export const denathGoesHome: Cutscene = Cutscene.parse({
    id: 'storm_denath_goes_home',
    stage: 'shared',
    player: { at: { ...FIRST_OWN_PLACE, level: ROOM_LEVEL } },
    actors: actorsOf(FIRST_PLACES),
    steps: [
        ...armsRise(0, Object.keys(FIRST_PLACES), FIRST_PLACES),
        { at: CIRCLE_DRAWN, minimap: 'black' },
        { at: CIRCLE_DRAWN, tabs: 'hidden' },
        { at: 3, sound: { id: CIRCLE_SOUND } },
        { at: 3, camera: { moveTo: at([2720, 4907, 500]), speed: { base: 2, scale: 2 } } },
        { at: 3, dialogue: [{ who: 'text', text: 'A magic circle appears in the floor...', continue: false }] },
        { at: 3, actor: 'denath', walk: [{ x: 2720, y: 4900 }], forced: true },
        { at: 6, actor: 'denath', gfx: { id: COMES_OR_GOES } },
        { at: 9, actor: 'denath', anim: 2888 },
        { at: DENATH_IS_GONE, actor: 'denath', despawn: true },
        { at: DENATH_IS_GONE, sound: { id: 201, from: { x: 2720, y: 4900 }, radius: 5 } },
        ...putDown(14, ['matthew', 'jennifer', 'tanya', 'patrick', 'eric', 'dave']),
        ...picture(14, [2718, 4900, 300], [2723, 4899, 150], [2720, 4900, 300]),
        says('jennifer', 'SHOCKED', 'Oh my gods!'),
        says('eric', 'WORRIED', 'He disappeared!'),
        { at: 14, actor: 'patrick', anim: 857 },
        ...picture(14, [2722, 4900, 500], [2717, 4901, 150], [2718, 4900, 900]),
        says('patrick', 'WONDERING', "Where'd he go?"),
        ...picture(14, [2716, 4904, 300], [2719, 4902, 150]),
        { at: 14, actor: 'matthew', walk: [{ x: 2719, y: 4902 }], forced: true, cutShort: true },
        says('matthew', 'SHOCKED', 'Of course! How could we be so stupid?'),
        ...picture(14, [2722, 4904, 300], [2718, 4902, 150]),
        { at: 14, dialogue: [{ who: 'player', emote: 'POMPOUS', text: 'What happened?' }] },
        ...picture(14, [2720, 4907, 300], [2719, 4902, 150]),
        says('matthew', 'SHOCKED', 'What do you get when you perform a summoning ritual backwards?'),
        ...picture(14, [2722, 4896, 800], [2719, 4902, 150], [2722, 4894, 1200]),
        says('matthew', 'WORRIED', `Denath was Agrith-Naar all along! We've just helped him return to his own dimension!`),
        ...picture(14, [2717, 4905, 300], [2719, 4900, 150]),
        { at: 14, shake: { axis: 'height', jitter: 15, amplitude: 0, frequency: 0 } },
        { at: 14, sound: { id: 1487 } },
        { at: 14, dialogue: [{ who: 'text', text: '<col=800000>BOOM!</col>', continue: false }] },
        { at: 16, shake: { axis: 'height', jitter: 1, amplitude: 0, frequency: 0 } },
        ...picture(16, [2723, 4899, 300], [2719, 4902, 150]),
        { at: 16, dialogue: [{ who: 'npc', actor: 'jennifer', emote: 'WORRIED', text: 'What was that?!' }] },
        { at: 16, actor: 'jennifer', walk: [{ x: 2718, y: 4901 }], forced: true, cutShort: true },
        { at: 16, actor: 'patrick', walk: [{ x: 2717, y: 4901 }], forced: true, cutShort: true },
        { at: 16, camera: { moveTo: at([2718, 4906, 500]), lookAt: at([2720, 4883, 300]), speed: AT_ONCE } },
        { at: 16, camera: { moveTo: at([2718, 4890, 500]), speed: { base: 10, scale: 10 } } },
        { at: 16, sound: { id: 1311 } },
        { at: 16, dialogue: [{ who: 'npc', actor: 'tanya', emote: 'SHOCKED', text: `Look! The portal's closing!` }] },
        { at: 16, actor: 'dave', walk: [{ x: 2720, y: 4884 }], forced: true, cutShort: true },
        ...picture(16, [2722, 4887, 500], [2720, 4897, 150]),
        { at: 16, dialogue: [{ who: 'npc', actor: 'dave', emote: 'WORRIED', text: `I'm getting out of here!` }] },
        {
            at: 16,
            actor: 'tanya',
            walk: [
                { x: 2720, y: 4896 },
                { x: 2720, y: 4884 },
            ],
            forced: true,
            cutShort: true,
        },
        {
            at: 16,
            actor: 'eric',
            walk: [
                { x: 2720, y: 4896 },
                { x: 2720, y: 4884 },
            ],
            forced: true,
            cutShort: true,
        },
        { at: 16, camera: { moveTo: at([2718, 4905, 300]), speed: AT_ONCE } },
        { at: 16, dialogue: [{ who: 'npc', actor: 'matthew', emote: 'SHOCKED', text: `No, don't leave!` }] },
        { at: 16, camera: { moveTo: at([2717, 4903, 250]), lookAt: at([2719, 4902, 150]), speed: SLOWLY } },
        { at: 16, dialogue: [{ who: 'npc', actor: 'matthew', emote: 'WORRIED', text: 'Who knows what Denath could do now?' }] },
        ...picture(16, [2720, 4897, 350], [2719, 4902, 150], [2720, 4887, 350]),
        {
            at: 16,
            dialogue: [
                {
                    who: 'npc',
                    actor: 'matthew',
                    emote: 'WORRIED',
                    text: `We've got to perform the ritual again so you can kill Agrith-Naar. But we need eight people!`,
                },
            ],
        },
    ],
    length: 17,
    end: 'stay',
    fade: false,
});

/** Tanya, outside the door: 572 t1193 to 1203. The ghosts strike with the movement that is 5532 today and 123 in our cache. */
export const tanyasEnd: Cutscene = Cutscene.parse({
    id: 'storm_tanyas_end',
    stage: 'shared',
    player: { at: { x: 2721, y: 4911, level: 0 } },
    actors: {
        tanya: { npc: 'rs:unnamed_2929', at: { x: 2722, y: 4905 } },
        west: { npc: 'rs:unnamed_2930', at: { x: 2721, y: 4904 }, face: 'NORTHEAST' },
        south: { npc: 'rs:unnamed_2930', at: { x: 2722, y: 4904 }, face: 'NORTH' },
        east: { npc: 'rs:unnamed_2930', at: { x: 2723, y: 4904 }, face: 'NORTHWEST' },
    },
    steps: [
        ...picture(1, [2721, 4897, 350], [2722, 4911, 25]),
        { at: 1, actor: 'tanya', anim: 425 },
        { at: 1, sound: { id: 436 } },
        { at: 3, actor: 'tanya', anim: 425 },
        { at: 5, actor: 'tanya', anim: 836 },
        ...['west', 'south', 'east'].map(actor => ({ at: 7, actor, anim: 123 })),
        ...['tanya', 'west', 'south', 'east'].map(actor => ({ at: 8, actor, despawn: true })),
        { at: 8, sound: { id: 438 } },
        { at: 8, message: 'You see Tanya killed by ghosts!' },
    ],
    length: 11,
    end: 'stay',
    fade: false,
});

export const AGRITH_NAAR = 'rs:agrith_naar';
/** In which tick of the first scene he stands there. */
export const DEMON_STANDS = 3;
const demonSays = (tick: number, text: string) => ({ at: tick, dialogue: [{ who: 'npc', npc: AGRITH_NAAR, emote: 'ANGRY', text }] });
const FROM_THE_DOOR: [Point, Point] = [
    [2719, 4906, 500],
    [2720, 4899, 500],
];

/** Agrith-Naar comes: 572 t1360 to 1370, 3333 t2455 on, from the third tick after the fifth word. */
export const demonComes: Cutscene = Cutscene.parse({
    id: 'storm_demon_comes',
    stage: 'shared',
    player: { at: { ...SECOND_OWN_PLACE, level: ROOM_LEVEL } },
    actors: actorsOf(SECOND_PLACES),
    steps: [
        ...armsRise(0, Object.keys(SECOND_PLACES), SECOND_PLACES),
        { at: 0, minimap: 'black' },
        { at: 0, tabs: 'hidden' },
        { at: 0, shake: { axis: 'height', jitter: 0, amplitude: 0, frequency: 0 } },
        { at: 0, sound: { id: CIRCLE_SOUND } },
        ...picture(0, [2722, 4906, 500], FROM_THE_DOOR[1], FROM_THE_DOOR[0]),
        { at: DEMON_STANDS, sound: { id: 1312 } },
        demonSays(6, 'Matthew!'),
        demonSays(6, 'How dare you summon me?'),
    ],
    length: 7,
    end: 'stay',
    fade: false,
});

/** The blast lands late in its tick, and he falls with it (572 t1371, 3333 t2465). */
const AS_IT_LANDS = 30;

/** Matthew dies, and the player owns up: 572 t1370 to 1385. The fight begins in the tick the demon's last words are clicked away. */
export const matthewDies: Cutscene = Cutscene.parse({
    id: 'storm_matthew_dies',
    stage: 'shared',
    player: { at: { ...SECOND_OWN_PLACE, level: ROOM_LEVEL } },
    // The others stand and watch until it is over (572 t1385)
    actors: { ...actorsOf(SECOND_PLACES), demon: { npc: AGRITH_NAAR, at: CIRCLE.at } },
    hides: { minimap: 'black', tabs: 'all' },
    steps: [
        ...picture(0, ...FROM_THE_DOOR),
        { at: 0, actor: 'demon', anim: 69 },
        {
            at: 0,
            projectile: {
                from: 'demon',
                to: 'matthew',
                gfx: 130,
                startHeight: 43,
                endHeight: 31,
                delay: 51,
                duration: 56,
                slope: 16,
                offset: 64,
            },
        },
        { at: 0, sound: { id: 155 } },
        { at: 1, actor: 'matthew', say: 'Aaaargh!', anim: { id: 836, delay: AS_IT_LANDS }, gfx: { id: 131, height: 124 } },
        { at: 1, sound: { id: 156 } },
        { at: 1, sound: { id: 398 } },
        { at: 1, dialogue: [{ who: 'npc', actor: 'matthew', emote: 'SHOCKED', text: 'Aaaargh!', continue: false }] },
        { at: 4, actor: 'matthew', despawn: true },
        ...picture(8, [2718, 4896, 400], [2720, 4902, 150]),
        { at: 8, dialogue: [{ who: 'player', emote: 'ANGRY', text: `He didn't summon you.` }] },
        ...picture(8, [2719, 4899, 350], [2720, 4902, 150], [2719, 4899, 900]),
        { at: 8, actor: 'player', anim: 859 },
        { at: 8, dialogue: [{ who: 'player', emote: 'ANGRY', text: 'I did!' }] },
        ...picture(8, [2719, 4908, 500], [2720, 4899, 150], [2719, 4904, 1000]),
        demonSays(8, 'Then prepare to die!'),
    ],
    length: 9,
    end: 'stay',
    fade: false,
});
