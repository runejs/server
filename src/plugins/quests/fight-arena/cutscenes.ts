import { camLookAt, camMoveTo, camReset, rsCoord } from '@engine/world/actor/player/cutscene/runescript';
import { Cutscene, type Step, type Tile } from '@engine/world/actor/player/cutscene/schema';
import { BOUNCER, JEREMY, JUSTIN, LEAD_GUARD, OGRE, SCORPION } from './stages';

/**
 * Fight Arena's scripted moments, from Lost City 377's quest_arena scripts, played in the world everyone is in (`openly`): the
 * cell's own Jeremy walks out, the cages' own creatures come out, and others see the doors and gates open. On film too:
 * another player stands by at the fights (YouTube, Y6eWjQnV4Mo of 3 June 2007).
 *
 * The scripts' order is Lost City's; when each thing happens and where the camera stands are measured on film, for Lost
 * City calls its own numbers "eyeballed" and "guessed". The films, by YouTube id:
 * - e97JyqxsPc8 of 6 August 2006: the scorpion and Bouncer let out.
 * - Y6eWjQnV4Mo of 3 June 2007: every scene, and two players doing the quest side by side.
 * - nptASzjG_Xk, the restored game of August 2007: Jeremy, the way in and the ogre. It runs 1.79 times too fast (a
 *   hitsplat lasts 0.78 seconds in it, 1.4 in the client), and agrees with Y6eWjQnV4Mo once stretched.
 * The camera's places are those whose picture in our own client fits the films' stills best. The heights looked at on the
 * way in and as the ogre's scene opens make no difference to the picture (the client never pitches flatter than 128) and are
 * Lost City's.
 *
 * The open leaf is put down and the shut door taken away, and the map's own door is put back when they shut. Lost City's
 * invisible wall in the doorway (inviswall) is left out: nothing walks the stage but what the steps move. Sounds by the
 * 435's synth ids: door_open 62, and iron_door_open 71 for the cells, as heard on Oltfw1gvWjQ (17 March 2013) at Jeremy's cell (5:50.3),
 * as the player is locked up (7:35.0) and fetched (8:11.9); Lost City has grate_open there.
 */

const DOOR_OPEN_SOUND = 62;
const CELL_DOOR_SOUND = 71;
/**
 * 377's human_closedoorl and human_closedoorr. The guard does reach for the cell's door on film, as he shuts it
 * (Y6eWjQnV4Mo at 2:27) and before he opens it (NHsQfeSPUb0 at 3:10).
 *
 * UNVERIFIED (FAR-3): which of the two each is; Lost City asks "looks right?" itself. A film from closer by would settle it.
 */
const CLOSE_DOOR_LEFT = 552;
const CLOSE_DOOR_RIGHT = 553;
/** 377's ogre_attack (the ogre's attack_anim param) and human_unarmed_def. */
const OGRE_ATTACK = 359;
const UNARMED_DEFEND = 425;

/** The loc types: a straight wall and a diagonal one. */
const WALL = 0;
const DIAGONAL_WALL = 9;

/** The arena's door from the prison (377's fightarena_door2, a diagonal wall facing west) and its open leaf (loc_1532). */
export const ARENA_DOOR = 82;
const ARENA_DOOR_LEAF = 1532;
const ARENA_DOOR_AT = rsCoord('0_40_49_46_16');
/** ~door_open of a diagonal door facing west: one tile north, turned a quarter. */
const ARENA_DOOR_LEAF_AT = rsCoord('0_40_49_46_17');

/** The cells' doors (377's arena_prisondoor, arena_jeremydoor), and the gate leaf they swing to. */
export const PRISON_DOOR = 79;
export const JEREMYS_DOOR = 80;
/** Lost City's ctratgatea (37) without its Open: no leaf OSRS records at a door walked through can be clicked. */
const GATE_LEAF = 1541;
/** The player's cell, which Hengrad shares: its door faces south, and swings one tile south, facing west. */
const CELL_DOOR_AT = rsCoord('0_40_49_40_6');
const CELL_DOOR_LEAF_AT = rsCoord('0_40_49_40_5');
/** Jeremy's cell: its door faces west, and swings one tile west, facing north. */
const JEREMYS_DOOR_AT = rsCoord('0_40_49_57_31');
const JEREMYS_DOOR_LEAF_AT = rsCoord('0_40_49_56_31');

/** The cages' gates (377's arena_inactivegate_r and arena_inactivegate), both facing east. */
const CAGE_GATE_SOUTH = 78;
const CAGE_GATE_NORTH = 77;

const at = (tile: Tile, level = 0): Tile => ({ ...tile, level });

/** A door swung open: the shut one taken away, the leaf put down on the next tile. */
const swing = (tick: number, door: number, doorAt: Tile, leaf: number, leafAt: Tile, type: number, leafRotation: number): Step[] => [
    { at: tick, object: { remove: { id: door, at: doorAt } } },
    { at: tick, object: { add: { id: leaf, at: leafAt, type, rotation: leafRotation } } },
];

/** The door shut again: the leaf taken away, the map's door put back as it stood. */
const shut = (tick: number, door: number, doorAt: Tile, leaf: number, leafAt: Tile, type: number, rotation: number): Step[] => [
    { at: tick, object: { remove: { id: leaf, at: leafAt } } },
    { at: tick, object: { add: { id: door, at: doorAt, type, rotation } } },
];

/** A cage's two gates swung outward a tile, as arena_release_scorp's loc_del and loc_add have them. */
const openCage = (tick: number, south: Tile): Step[] => {
    const north = { x: south.x, y: south.y + 1 };
    return [
        { at: tick, object: { remove: { id: CAGE_GATE_SOUTH, at: south } } },
        { at: tick, object: { add: { id: CAGE_GATE_SOUTH, at: { x: south.x + 1, y: south.y }, type: WALL, rotation: 3 } } },
        { at: tick, object: { remove: { id: CAGE_GATE_NORTH, at: north } } },
        { at: tick, object: { add: { id: CAGE_GATE_NORTH, at: { x: north.x + 1, y: north.y }, type: WALL, rotation: 1 } } },
    ];
};

/** The gates back in the cage's doorway. */
const shutCage = (tick: number, south: Tile): Step[] => {
    const north = { x: south.x, y: south.y + 1 };
    return [
        { at: tick, object: { remove: { id: CAGE_GATE_SOUTH, at: { x: south.x + 1, y: south.y } } } },
        { at: tick, object: { add: { id: CAGE_GATE_SOUTH, at: south, type: WALL, rotation: 2 } } },
        { at: tick, object: { remove: { id: CAGE_GATE_NORTH, at: { x: north.x + 1, y: north.y } } } },
        { at: tick, object: { add: { id: CAGE_GATE_NORTH, at: north, type: WALL, rotation: 2 } } },
    ];
};

/** Each creature's place just inside its cage's gate (377's $scorp_spawn, $bouncer_spawn, and a tile east of $ogre_to). */
export const OGRE_CAGE = rsCoord('0_40_49_47_29');
export const SCORPION_CAGE = rsCoord('0_40_49_47_23');
export const BOUNCER_CAGE = rsCoord('0_40_49_47_26');
/** The ogre's way on film, straight out, north, and west to Justin: eight tiles, the last where it strikes at him. */
const OGRES_WAY = [rsCoord('0_40_49_44_29'), rsCoord('0_40_49_44_32'), rsCoord('0_40_49_42_32')];
/** Where the arena entrance leaves the player. */
export const INSIDE_THE_ARENA = rsCoord('0_40_49_43_19');

/** Where Jeremy stops inside his gate (377's $move_to), and where the player waits beside it. */
export const JEREMY_STOPS = rsCoord('0_40_49_56_31');
const BESIDE_THE_GATE = rsCoord('0_40_49_57_32');

/**
 * Jeremy let out of his cell: jeremy_servil.rs2 `[label,free_jeremy_servil]` and the queues it starts on him
 * (`ai_queue10` to `ai_queue12`). No camera: the player walks to beside the door and faces south, the gate opens and Jeremy
 * runs ahead; then the arena entrance follows. Everything waits for the player's walk ($delay, their distance from where Jeremy
 * stops). On both films of 2007 he speaks a tick after the gate opens, it shuts a tick later, and the arena follows five ticks
 * after it opened, where Lost City has two, three and seven. Without Jeremy, when he is just running ahead of somebody else,
 * the player sees the gate open and follows all the same.
 */
export const jeremySetFree = (player: Tile, withJeremy: boolean): Cutscene => {
    const delay = Math.max(1, Math.max(Math.abs(player.x - JEREMY_STOPS.x), Math.abs(player.y - JEREMY_STOPS.y)));
    const later = delay - 1;
    const away = player.x !== BESIDE_THE_GATE.x || player.y !== BESIDE_THE_GATE.y;
    const jeremys = (...steps: Step[]): Step[] => (withJeremy ? steps : []);
    return Cutscene.parse({
        id: 'fight_arena_free_jeremy',
        stage: 'shared',
        player: { at: player },
        actors: withJeremy ? { jeremy: { npc: JEREMY, at: rsCoord('0_40_49_56_32') } } : {},
        fade: false,
        steps: [
            ...(away ? [{ at: 0, actor: 'player', walk: [BESIDE_THE_GATE], ticks: delay + 1 }] : []),
            // ai_queue10: npc_walk(0_40_49_56_31)
            ...jeremys({ at: later, actor: 'jeremy', walk: [JEREMY_STOPS], ticks: 1 }),
            // p_delay($delay): the gate opens
            { at: later + 2, actor: 'player', face: { x: BESIDE_THE_GATE.x, y: BESIDE_THE_GATE.y - 1 } },
            ...swing(later + 2, JEREMYS_DOOR, JEREMYS_DOOR_AT, GATE_LEAF, JEREMYS_DOOR_LEAF_AT, WALL, 1),
            { at: later + 2, sound: { id: CELL_DOOR_SOUND } },
            // ai_queue11, $delay + 1 ticks on: npc_tele(movecoord(0_40_49_56_31, 1, 0, 0))
            ...jeremys({ at: later + 2, actor: 'jeremy', teleport: JEREMYS_DOOR_AT }),
            // ai_queue12
            ...jeremys({ at: later + 3, actor: 'jeremy', say: "I'll run ahead.", walk: [rsCoord('0_40_49_57_26')], cutShort: true }),
            ...shut(later + 4, JEREMYS_DOOR, JEREMYS_DOOR_AT, GATE_LEAF, JEREMYS_DOOR_LEAF_AT, WALL, 0),
            // npc_del: his cell is empty until he comes back to it
            ...jeremys({ at: later + 6, actor: 'jeremy', despawn: true }),
        ],
        length: later + 7,
        end: 'stay',
    });
};

/**
 * The way into the arena through its door from the prison.
 *
 * From content-377/scripts/quests/quest_arena/scripts/quest_arena.rs2
 * last changed 91c0a0c7b 2026-08-14 chore: Syncing a few names and fixes
 * no "(377)" commit: carried over from 2004, or a later fix
 * [label,arena_enter]: 11 ticks
 * Lost City's camera is "eyeballed (cam packets) since OSRS has changed this part entirely", and it stands a little lower and
 * glides in two stages. Y6eWjQnV4Mo at 0:12 has one glide between Lost City's own two places, the door open from the first
 * tick to the third, and the player's camera back at the seventh.
 * The script's closing lines (Jeremy's, or the announcer's) are the quest's, after the cutscene.
 */
export const ARENA_ENTER: Cutscene = Cutscene.parse({
    id: 'fight_arena_enter',
    stage: 'shared',
    // p_teleport(0_40_49_47_16)
    player: { at: at(rsCoord('0_40_49_47_16')), face: 'WEST' },
    fade: false,
    steps: [
        camMoveTo(0, '0_40_49_45_24', 350, 0, 100),
        camLookAt(0, '0_40_49_43_17', 200, 0, 100),
        ...swing(1, ARENA_DOOR, ARENA_DOOR_AT, ARENA_DOOR_LEAF, ARENA_DOOR_LEAF_AT, DIAGONAL_WALL, 1),
        { at: 1, sound: { id: DOOR_OPEN_SOUND } },
        camMoveTo(1, '0_40_49_43_26', 350, 1, 10),
        camLookAt(1, '0_40_49_43_15', 270, 1, 10),
        // ~forcemove(movecoord(coord, -2, 0, 0))
        { at: 1, actor: 'player', walk: [rsCoord('0_40_49_45_16')], ticks: 2 },
        // ~forcemove(movecoord(coord, -2, 0, 2)); ~forcemove(movecoord(coord, 0, 0, 1))
        { at: 3, actor: 'player', walk: [rsCoord('0_40_49_43_18')], ticks: 2 },
        ...shut(3, ARENA_DOOR, ARENA_DOOR_AT, ARENA_DOOR_LEAF, ARENA_DOOR_LEAF_AT, DIAGONAL_WALL, 0),
        { at: 5, actor: 'player', walk: [INSIDE_THE_ARENA], ticks: 1 },
        camReset(7),
    ],
    length: 8,
    end: 'stay',
});

/**
 * The ogre let out on Justin Servil, watched from where the player stands.
 *
 * From content-377/scripts/quests/quest_arena/scripts/jeremy_servil.rs2
 * last changed 91c0a0c7b 2026-08-14 chore: Syncing a few names and fixes
 * no "(377)" commit: carried over from 2004, or a later fix
 * [label,ogre_attack_justin]: 11 ticks
 * The camera and the ticks are Y6eWjQnV4Mo's, from 1:18: it stands a tile east of Lost City's place and turns with the ogre
 * from a tick after the gate opens, the ogre walks without a stop, and strikes eight ticks after the gate. `p_delay($delay)`
 * is the ogre's walk to its gate from where it stands in the cage; every later step waits for it. Both are the world's own: Justin, whom the script walks out
 * to meet the ogre, and the ogre from its cage, which then fights the player. Without Justin, when he is in somebody else's
 * scene, the ogre comes out all the same.
 */
export const ogreAttacksJustin = (player: Tile, ogreAt: Tile, withJustin: boolean): Cutscene => {
    const cage = rsCoord('0_40_49_48_29');
    const delay = Math.max(Math.abs(ogreAt.x - cage.x), Math.abs(ogreAt.y - cage.y));
    const later = delay - 1;
    const justins = (...steps: Step[]): Step[] => (withJustin ? steps : []);
    return Cutscene.parse({
        id: 'fight_arena_ogre_attacks_justin',
        stage: 'shared',
        player: { at: player },
        actors: {
            ogre: { npc: OGRE, at: ogreAt },
            ...(withJustin ? { justin: { npc: JUSTIN, at: rsCoord('0_40_49_41_32') } } : {}),
        },
        fade: false,
        steps: [
            camReset(0),
            camMoveTo(0, '0_40_49_40_25', 400, 0, 100),
            camLookAt(0, '0_40_49_45_29', 200, 0, 100),
            // .npc_walk(0_40_49_40_32); .npc_facesquare(0_40_49_42_32)
            ...justins({ at: 0, actor: 'justin', walk: [rsCoord('0_40_49_40_32')], ticks: 10 + later }),
            // npc_walk(movecoord($ogre_to, 1, 0, 0))
            { at: 0, actor: 'ogre', walk: [OGRE_CAGE], ticks: delay + 1 },
            // p_delay($delay): the cage opens and the ogre comes out
            ...openCage(later + 2, rsCoord('0_40_49_46_29')),
            { at: later + 2, actor: 'ogre', walk: OGRES_WAY, ticks: 8 },
            camLookAt(later + 3, '0_40_49_41_32', 50, 1, 9),
            ...shutCage(later + 8, rsCoord('0_40_49_46_29')),
            // The ogre swings, Justin shies away
            ...justins({ at: later + 10, actor: 'justin', face: rsCoord('0_40_49_42_32') }),
            { at: later + 10, actor: 'ogre', anim: OGRE_ATTACK },
            ...justins({ at: later + 10, actor: 'justin', anim: UNARMED_DEFEND }),
            camReset(later + 11),
        ],
        length: later + 12,
        end: 'stay',
    });
};

/** Where the guard who takes the player to the cells comes from; he outlasts the cutscene (arena.ts). */
export const LEAD_GUARD_COMES = { at: rsCoord('0_40_49_47_5'), face: 'WEST' } as const;

/**
 * The player taken to the cells, after General Khazard's "Guards! Take him to the cells."
 *
 * From content-377/scripts/quests/quest_arena/scripts/general_khazard.rs2
 * last changed 91c0a0c7b 2026-08-14 chore: Syncing a few names and fixes
 * no "(377)" commit: carried over from 2004, or a later fix
 * [label,general_khazard_belong_nobody]: 16 ticks
 * The block's five opening lines are the General's conversation, before the cutscene; it starts at the script's
 * p_teleport(0_40_49_45_5), its tick 5. The camera and the ticks are Y6eWjQnV4Mo's, from 2:21: Lost City has the camera
 * 100 lower, its look a tile further east, and the walk and the gate a tick earlier.
 */
export const TO_THE_CELLS: Cutscene = Cutscene.parse({
    id: 'fight_arena_to_the_cells',
    stage: 'shared',
    player: { at: at(rsCoord('0_40_49_45_5')), face: 'WEST' },
    actors: {
        guard: { npc: LEAD_GUARD, ...LEAD_GUARD_COMES },
    },
    fade: false,
    steps: [
        camReset(0),
        camMoveTo(0, '0_40_49_47_3', 700, 0, 100),
        camLookAt(0, '0_40_49_41_5', 0, 0, 100),
        { at: 1, actor: 'guard', walk: [rsCoord('0_40_49_41_5')], ticks: 6 },
        // ~forcemove(0_40_49_40_5)
        { at: 1, actor: 'player', walk: [rsCoord('0_40_49_40_5')], ticks: 5 },
        ...swing(6, PRISON_DOOR, CELL_DOOR_AT, GATE_LEAF, CELL_DOOR_LEAF_AT, WALL, 0),
        { at: 6, sound: { id: CELL_DOOR_SOUND } },
        // ~forcemove(movecoord(coord, 0, 0, 1)): into the cell
        { at: 6, actor: 'player', walk: [CELL_DOOR_AT], ticks: 1 },
        // p_delay(0): "looks right?"
        { at: 8, actor: 'guard', anim: CLOSE_DOOR_LEFT },
        { at: 9, actor: 'guard', walk: [rsCoord('0_40_49_40_5')], ticks: 1 },
        ...shut(9, PRISON_DOOR, CELL_DOOR_AT, GATE_LEAF, CELL_DOOR_LEAF_AT, WALL, 3),
        // p_delay(1)
        camReset(10),
        {
            at: 10,
            dialogue: [
                {
                    who: 'npc',
                    actor: 'guard',
                    emote: 'SKEPTICAL',
                    text: "The General seems to have taken a liking to you. He'd normally kill imposters like you without a second thought.",
                },
            ],
        },
    ],
    length: 11,
    end: 'stay',
});

/**
 * The guard comes for the player in the cell and takes them out to the arena: hengrad.rs2 `[apnpc1,hengrad]` after
 * Hengrad's last line. No camera. The guard walks from the cells' west end ("the guard can get stuck at any point,
 * doesnt interrupt anything", Lost City's note): thirteen tiles, and he speaks after eight of them, nine ticks after Hengrad's box
 * is gone; the cell opens at fifteen, and the arena's door twenty ticks after it. So on Y6eWjQnV4Mo (3 June 2007) from 2:45.3 and on
 * Oltfw1gvWjQ (17 March 2013) from 8:02.6; Lost City has two ticks more before he speaks. Each door stands open for two ticks, not
 * its three. The player stands at the cell door as the script puts them ($delay_diff 0).
 */
export const OUT_TO_FIGHT: Cutscene = Cutscene.parse({
    id: 'fight_arena_out_to_fight',
    stage: 'shared',
    player: { at: at(CELL_DOOR_AT), face: 'SOUTH' },
    actors: {
        // npc_add(0_40_49_26_4, arena_leadguard, 100)
        guard: { npc: LEAD_GUARD, at: rsCoord('0_40_49_26_4'), face: 'EAST' },
    },
    fade: false,
    steps: [
        // p_delay(0); npc_walk(0_40_49_39_5)
        { at: 1, actor: 'guard', walk: [rsCoord('0_40_49_39_5')], ticks: 13 },
        { at: 9, actor: 'guard', say: 'Right you, move it.' },
        // p_delay(4 - $delay_diff)
        { at: 14, actor: 'guard', anim: CLOSE_DOOR_RIGHT },
        // p_delay(0): the cell door opens, and the player is put out
        ...swing(15, PRISON_DOOR, CELL_DOOR_AT, GATE_LEAF, CELL_DOOR_LEAF_AT, WALL, 0),
        { at: 15, sound: { id: CELL_DOOR_SOUND } },
        { at: 15, actor: 'player', teleport: CELL_DOOR_LEAF_AT },
        // p_delay(1)
        { at: 17, actor: 'guard', walk: [rsCoord('0_40_49_46_6')], ticks: 7 },
        { at: 17, actor: 'player', walk: [rsCoord('0_40_49_42_5'), rsCoord('0_40_49_47_6')], ticks: 7 },
        ...shut(17, PRISON_DOOR, CELL_DOOR_AT, GATE_LEAF, CELL_DOOR_LEAF_AT, WALL, 3),
        { at: 24, actor: 'guard', walk: [rsCoord('0_40_49_48_14')], ticks: 8 },
        { at: 24, actor: 'player', walk: [rsCoord('0_40_49_47_15')], ticks: 9 },
        // p_delay(1)
        { at: 35, actor: 'guard', say: 'Get out there!' },
        ...swing(35, ARENA_DOOR, ARENA_DOOR_AT, ARENA_DOOR_LEAF, ARENA_DOOR_LEAF_AT, DIAGONAL_WALL, 1),
        { at: 35, sound: { id: DOOR_OPEN_SOUND } },
        // ~forcemove(movecoord(coord, -4, 0, 4))
        { at: 35, actor: 'player', walk: [INSIDE_THE_ARENA], ticks: 4 },
        ...shut(37, ARENA_DOOR, ARENA_DOOR_AT, ARENA_DOOR_LEAF, ARENA_DOOR_LEAF_AT, DIAGONAL_WALL, 0),
        // npc_del
        { at: 39, actor: 'guard', despawn: true },
    ],
    length: 40,
    end: 'stay',
});

/**
 * A creature let out of its cage at the player: it walks to its gate, the gates swing open and it walks on out, the camera
 * gliding in from the arena's west side. The scorpion's and Bouncer's blocks are one script with the cage three tiles apart.
 *
 * From content-377/scripts/quests/quest_arena/scripts/quest_arena.rs2
 * last changed 91c0a0c7b 2026-08-14 chore: Syncing a few names and fixes
 * no "(377)" commit: carried over from 2004, or a later fix
 * [label,arena_release_scorp]: 6 ticks; [label,arena_release_bouncer]: 7 ticks
 * Lost City: "again, guessed numbers". The camera is e97JyqxsPc8's (0:40 and 1:16) and Y6eWjQnV4Mo's (3:12 and 3:51), which
 * agree. In the first the gates open when the creature has walked to them, as the ogre's do, it walks out where Lost City
 * moves it at once, and the camera is back two ticks later. Four films from 23 May 2007 on hold the scorpion's for five: it had
 * a new, bigger model since 8 May 2007, and the 435 has the old one.
 *
 * The wait for the gates is the creature's walk to them: on Oltfw1gvWjQ (17 March 2013) Bouncer stands behind his gate, seen before
 * the camera takes over (9:56 to 10:02.4), and it opens a tick later; the scorpion, further in, takes two (8:34.9).
 */
const release = (id: string, npc: string, cage: Tile, player: Tile, creatureAt: Tile, sounds: readonly number[] = []): Cutscene => {
    const delay = Math.max(Math.abs(creatureAt.x - cage.x), Math.abs(creatureAt.y - cage.y));
    const opens = delay + 1;
    return Cutscene.parse({
        id,
        stage: 'shared',
        player: { at: player },
        actors: { creature: { npc, at: creatureAt } },
        fade: false,
        steps: [
            camMoveTo(0, { x: cage.x - 11, y: cage.y }, 600, 0, 100),
            camLookAt(0, cage, 50, 0, 100),
            camMoveTo(0, { x: cage.x - 6, y: cage.y }, 400, 2, 6),
            ...(delay > 0 ? [{ at: 0, actor: 'creature', walk: [cage], ticks: opens }] : []),
            ...openCage(opens, { x: cage.x - 1, y: cage.y }),
            ...sounds.map(id => ({ at: opens, sound: { id } })),
            { at: opens, actor: 'creature', walk: [outOfCage(cage)], ticks: 2 },
            camReset(opens + 2),
        ],
        length: opens + 3,
        end: 'stay',
    });
};

/** Where a released creature stands as its cutscene ends, and starts its fight. */
export const outOfCage = (cage: Tile): Tile => ({ x: cage.x - 2, y: cage.y });

export const releaseScorpion = (player: Tile, creatureAt: Tile): Cutscene =>
    release('fight_arena_release_scorpion', SCORPION, SCORPION_CAGE, player, creatureAt);

/**
 * His cage alone is heard as it opens, and twice in the one tick: Oltfw1gvWjQ (17 March 2013) 10:03.15, where it stands at
 * 2.01 times the loudness the cells' doors have in that film. The ogre's and the scorpion's open in silence there.
 */
export const releaseBouncer = (player: Tile, creatureAt: Tile): Cutscene =>
    release('fight_arena_release_bouncer', BOUNCER, BOUNCER_CAGE, player, creatureAt, [CELL_DOOR_SOUND, CELL_DOOR_SOUND]);
