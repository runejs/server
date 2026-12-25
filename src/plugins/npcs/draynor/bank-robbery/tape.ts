import { camLookAt, camMoveTo } from '@engine/world/actor/player/cutscene/runescript';
import { type ActorStep, Cutscene, type Step, type Tile } from '@engine/world/actor/player/cutscene/schema';
import { MARKET_GUARD, THIEF, marketFight } from './market-fight';

/**
 * The bank's recording of its robbery by the Wise Old Man (23 August 2005), played on the piece of Draynor kept for it at
 * 2128,4910, where the wall still stands. Everything on it is from OSRS recording 321, tick by tick: who stands, walks and
 * turns where, the cameras, spells, sounds and what the dead leave behind (research/ROBBERY-TAPE.txt, whose ticks are these
 * plus three). Films of 2006 play the same at the same pace (VoyR9OWoUOU, 7 August; Er2y_i9yTYw, 20 November), and where
 * they differ they are followed: a watchman comes for him and not a pillory guard, with other words, and the lightning
 * takes 44 off him and not 40.
 */
export const TAPE_LENGTH = 172;
/** The orb has cracked and it is dark at once. The film of November stays dark for seven ticks, until the player is back by the guard. */
const GOES_DARK = 165;

const WOM = 'wise_old_man';
const BANKERS = ['banker_1', 'banker_2', 'banker_3'] as const;
const PUREPKER = 'purepker895';
const QUTIEDOLL = 'qutiedoll';
const SP34KR = 'sp34kr';
const ELFINLOCKS = 'elfinlocks';
const WATCHMAN = 'watchman';
/** Olivia is off the stage while the camera is in the bank, and starts again from where she stood. */
const OLIVIA_BEFORE = 'olivia_before';
const OLIVIA = 'olivia';

const tile = (x: number, y: number): Tile => ({ x, y });

/** `desert_treasure_invisible_npc`, whose look the watching player has: they are nobody on the tape. */
const NOBODY = 'rs:unnamed_1957';

const WALL = tile(2128, 4910);
const ON_THE_RUG = tile(2132, 4908);
const DOOR = { id: 1530, at: tile(2128, 4915) };
const OPEN_DOOR = { id: 1536, at: tile(2128, 4914), type: 0, rotation: 0 };
const WHOLE_WALL = { id: 9150, at: WALL };
const BROKEN_WALL = { id: 9151, at: WALL, type: 10, rotation: 0 };
const CRACKED_ORB = 385;

const say = (at: number, actor: string, words: string): Step => ({ at, actor, say: words });
const anim = (at: number, actor: string, id: number): Step => ({ at, actor, anim: id });
const face = (at: number, actor: string, towards: Tile): Step => ({ at, actor, face: towards });
const teleport = (at: number, actor: string, to: Tile): Step => ({ at, actor, teleport: to });
/** Tile by tile as recorded, through the hole and round the counter. */
const walk = (at: number, actor: string, ...path: Tile[]): Step => ({ at, actor, walk: path, forced: true });
const leave = (at: number, actor: string): Step => ({ at, actor, despawn: true });
const hit = (at: number, actor: string, damage: number, left: number, of: number, more: Partial<ActorStep> = {}): Step => ({
    at,
    actor,
    hit: { damage, left, of },
    ...more,
});
const sound = (at: number, id: number, delay = 0): Step => ({ at, sound: { id, delay } });
const soundFrom = (at: number, id: number, from: Tile, radius: number, delay = 0): Step => ({ at, sound: { id, delay, from, radius } });
const drop = (at: number, where: Tile, item: string, amount = 1): Step => ({ at, groundItem: { add: { item, at: where, amount } } });
const clear = (at: number, where: Tile, item: string): Step => ({ at, groundItem: { remove: { item, at: where } } });

const HUMAN = { punch: 422, punchBlock: 425, hammer: 401, hammerBlock: 403, death: 836, pickUp: 827, reach: 832 };
const SOUND = {
    door: 62,
    waveCast: 134,
    waveHit: 135,
    teleOther: 199,
    teleport: 200,
    death: 512,
    hit: 513,
    skeleton: 906,
    charge: 1651,
    saradomin: 1659,
    smoke: 1930,
    punch: 2566,
    crush: 2567,
    pickUp: 2582,
    telegrab: 3006,
    telegrabHit: 3007,
};

/** His own earth wave: `wom_wall_crush`, from the staff. It lands in 86 client cycles, at the wall in 116. */
const wave = (at: number, from: Tile, to: Tile | string, duration = 86): Step[] => [
    { at, actor: WOM, anim: 1167, gfx: { id: 433, height: 92 } },
    { at, projectile: { gfx: 434, from, to, startHeight: 36, endHeight: 31, delay: 25, duration } },
];

/** The same at someone in the bank from behind the counter: they are a skeleton three ticks on, and ashes after three more. */
const waveInTheBank = (at: number, victim: string, stands: Tile): Step[] => [
    ...wave(at, tile(2129, 4910), victim),
    soundFrom(at, SOUND.waveCast, tile(2129, 4910), 10),
    soundFrom(at, SOUND.waveHit, tile(2129, 4910), 10, 86),
    { at: at + 2, actor: victim, gfx: { id: 432, delay: 30 } },
    soundFrom(at + 2, SOUND.skeleton, stands, 15),
    anim(at + 3, victim, 2553),
    leave(at + 5, victim),
    drop(at + 5, stands, 'rs:ashes'),
];

/** A death as any human's: gone in two ticks, with bones and what they carried where they fell. */
const dies = (at: number, actor: string, stands: Tile, coins: number): Step[] => [
    anim(at, actor, HUMAN.death),
    soundFrom(at, SOUND.death, stands, 15),
    leave(at + 2, actor),
    drop(at + 2, stands, 'rs:bones'),
    drop(at + 2, stands, 'rs:coins', coins),
];

const cameras: Step[] = [
    // Recorded as a glide of 10 and 10 from where the player looked, over in the dark: on both films the view stands still from the first
    // light on. Our client glides from wherever its last cutscene ended, which takes longer, so here it is a cut
    camMoveTo(2, tile(2139, 4910), 900, 10, 100),
    camLookAt(2, tile(2128, 4911), 25, 10, 100),
    camMoveTo(18, tile(2139, 4911), 950, 2, 1),
    camLookAt(18, tile(2130, 4908), 25, 2, 1),
    camMoveTo(24, tile(2139, 4905), 950, 1, 1),
    camLookAt(24, tile(2130, 4908), 125, 1, 1),
    camMoveTo(36, tile(2139, 4911), 975, 2, 1),
    camLookAt(36, tile(2130, 4912), 25, 1, 1),
    camMoveTo(42, tile(2135, 4913), 525, 2, 1),
    camLookAt(42, tile(2129, 4912), 175, 2, 1),
    camMoveTo(67, tile(2132, 4902), 500, 100, 10),
    camLookAt(67, tile(2128, 4910), 300, 100, 10),
    camMoveTo(91, tile(2139, 4904), 650, 6, 3),
    camLookAt(91, tile(2128, 4908), 200, 6, 3),
    camMoveTo(139, tile(2137, 4906), 400, 2, 1),
    camLookAt(139, tile(2131, 4906), 100, 2, 1),
    camMoveTo(158, tile(2136, 4906), 375, 1, 1),
    camLookAt(158, tile(2130, 4906), 100, 1, 1),
];

/**
 * The dark starts to lift two ticks before the first words, and with them what is left of it goes at once: both films are still half
 * dark in the still before the words, and light in the one that has them (VoyR9OWoUOU at 4.5 seconds, Er2y_i9yTYw at 60.3).
 */
const screen: Step[] = [
    { at: 0, actor: 'player', transform: NOBODY },
    { at: 0, darkness: 4 },
    { at: 6, fade: 'in' },
    { at: 8, darkness: 0 },
    // Where the player is counts for the sounds that come from a tile
    teleport(16, 'player', tile(2134, 4910)),
    teleport(35, 'player', tile(2129, 4915)),
    { at: 162, overlay: CRACKED_ORB },
    { at: GOES_DARK, darkness: 4 },
];

const market: Step[] = [
    say(8, MARKET_GUARD, 'Hey! Get your hands off there!'),
    anim(8, THIEF, HUMAN.reach),
    walk(11, MARKET_GUARD, tile(2123, 4913), tile(2122, 4914), tile(2121, 4915), tile(2120, 4915)),
    { at: 14, actor: MARKET_GUARD, face: THIEF },
    { at: 15, actor: THIEF, face: MARKET_GUARD },
];

/** The customers, up to his coming. */
const customers: Step[] = [
    face(1, QUTIEDOLL, tile(2134, 4906)),
    face(1, SP34KR, tile(2133, 4906)),
    face(1, OLIVIA_BEFORE, tile(2115, 4912)),
    leave(16, OLIVIA_BEFORE),
    walk(17, PUREPKER, tile(2135, 4913), tile(2134, 4912), tile(2133, 4911)),
    teleport(20, PUREPKER, tile(2132, 4909)),
    face(21, PUREPKER, tile(2131, 4909)),
    face(21, BANKERS[0], tile(2131, 4909)),
    say(22, QUTIEDOLL, 'Thx'),
    walk(23, QUTIEDOLL, tile(2132, 4906)),
    say(24, SP34KR, 'Yw'),
    say(24, ELFINLOCKS, 'Buying 2k nats - no noob offers'),
    face(24, BANKERS[2], tile(2131, 4906)),
    say(27, SP34KR, 'I h4ve n4ts'),
    say(30, ELFINLOCKS, 'You sell?'),
    walk(33, SP34KR, tile(2133, 4907)),
    say(34, SP34KR, 'Tr4de'),
    face(35, SP34KR, tile(2133, 4908)),
    face(35, OLIVIA, tile(2115, 4912)),
    walk(37, PUREPKER, tile(2132, 4910), tile(2132, 4911), tile(2131, 4912), tile(2130, 4913), tile(2128, 4913)),
    walk(37, QUTIEDOLL, tile(2132, 4913)),
    walk(37, OLIVIA, tile(2117, 4912), tile(2118, 4913), tile(2124, 4913)),
];

/** He opens the door on Purepker895, sends Olivia away, helps himself to the coins and breaks through the wall. */
const outside: Step[] = [
    walk(37, WOM, tile(2128, 4915)),
    ...wave(42, tile(2128, 4915), PUREPKER),
    { at: 42, actor: PUREPKER, gfx: { id: 435, height: 124, delay: 86 } },
    { at: 42, object: { remove: DOOR } },
    { at: 42, object: { add: OPEN_DOOR } },
    sound(42, SOUND.door),
    sound(42, SOUND.waveCast),
    sound(42, SOUND.waveHit, 86),
    say(44, QUTIEDOLL, 'Huh?'),
    face(44, QUTIEDOLL, tile(2131, 4913)),
    walk(45, WOM, tile(2128, 4914)),
    say(45, WOM, "Please don't block my line of fire!"),
    { at: 46, actor: PUREPKER, anim: 2553, gfx: { id: 432 } },
    soundFrom(46, SOUND.skeleton, tile(2128, 4913), 15),
    walk(47, QUTIEDOLL, tile(2133, 4912)),
    leave(48, PUREPKER),
    drop(48, tile(2128, 4913), 'rs:coins', 50),
    drop(48, tile(2128, 4913), 'rs:ashes'),
    say(48, OLIVIA, 'Hey, what are you doing?'),
    face(48, WOM, tile(2124, 4913)),
    walk(49, OLIVIA, tile(2125, 4913)),
    { at: 51, actor: WOM, anim: 1818, gfx: { id: 343 }, say: 'Olivia - please go away!' },
    sound(51, SOUND.teleOther),
    { at: 53, actor: OLIVIA, anim: 1816, gfx: { id: 342, height: 92 }, say: 'Eeeek!' },
    sound(53, SOUND.teleport),
    leave(55, OLIVIA),
    clear(55, tile(2128, 4913), 'rs:ashes'),
    say(57, WOM, 'Ah, now I can get on with it...'),
    face(57, WOM, tile(2128, 4911)),
    anim(58, WOM, HUMAN.pickUp),
    clear(59, tile(2128, 4913), 'rs:coins'),
    sound(59, SOUND.pickUp),
    ...wave(62, tile(2128, 4914), WALL, 116),
    sound(62, SOUND.waveCast),
    { at: 65, spotAnim: { id: 435, at: WALL } },
    { at: 65, object: { remove: WHOLE_WALL } },
    { at: 65, object: { add: BROKEN_WALL } },
    sound(65, SOUND.waveHit),
    walk(66, WOM, tile(2128, 4913)),
    teleport(67, WOM, tile(2127, 4911)),
    teleport(68, WOM, tile(2129, 4910)),
];

/** The bankers. */
const behindTheCounter: Step[] = [
    say(69, WOM, 'Could everyone please not move?'),
    face(69, WOM, tile(2130, 4909)),
    say(71, BANKERS[0], "Hey - you can't come in here!"),
    walk(72, BANKERS[0], tile(2130, 4910)),
    teleport(72, BANKERS[1], tile(2128, 4907)),
    say(73, BANKERS[2], 'Uh-oh!'),
    say(73, BANKERS[1], 'Oi!'),
    walk(73, BANKERS[1], tile(2128, 4909)),
    face(73, BANKERS[0], tile(2129, 4910)),
    walk(74, BANKERS[2], tile(2130, 4904)),
    { at: 75, actor: WOM, anim: HUMAN.hammer, face: tile(2130, 4910) },
    face(75, BANKERS[1], tile(2129, 4910)),
    sound(75, SOUND.hit, 1),
    anim(76, BANKERS[0], HUMAN.punchBlock),
    face(76, BANKERS[2], tile(2130, 4906)),
    soundFrom(76, SOUND.punch, tile(2130, 4910), 15),
    hit(77, BANKERS[0], 15, 0, 15),
    ...dies(78, BANKERS[0], tile(2130, 4910), 250),
    teleport(78, BANKERS[1], WALL),
    face(79, BANKERS[1], tile(2129, 4910)),
    anim(80, BANKERS[1], HUMAN.punch),
    sound(80, SOUND.punch),
    hit(81, WOM, 0, 1, 1, { anim: HUMAN.hammerBlock, face: WALL }),
    anim(83, WOM, HUMAN.hammer),
    hit(83, BANKERS[1], 11, 12, 23, { anim: HUMAN.punchBlock }),
    sound(83, SOUND.hit, 10),
    say(85, WOM, "I do wish you'd just stop it!"),
    anim(85, BANKERS[1], HUMAN.punch),
    sound(85, SOUND.punch),
    hit(86, WOM, 0, 1, 1, { anim: HUMAN.hammerBlock }),
    sound(86, SOUND.crush),
    anim(88, WOM, HUMAN.hammer),
    sound(88, SOUND.hit, 10),
    hit(90, BANKERS[1], 12, 0, 23, { anim: HUMAN.punchBlock }),
    face(90, WOM, tile(2130, 4904)),
    soundFrom(90, SOUND.punch, WALL, 15),
    ...dies(91, BANKERS[1], WALL, 250),
    walk(92, BANKERS[2], tile(2128, 4904)),
];

/** Those who saw him, and what one of them had on. */
const witnesses: Step[] = [
    say(93, ELFINLOCKS, "Hey - how'd he get in there?"),
    walk(94, ELFINLOCKS, ON_THE_RUG),
    say(94, BANKERS[2], 'Help! Help!'),
    face(94, BANKERS[2], tile(2129, 4906)),
    say(95, SP34KR, 'Hax!'),
    face(95, SP34KR, ON_THE_RUG),
    face(95, ELFINLOCKS, tile(2129, 4910)),
    face(95, WOM, ON_THE_RUG),
    say(97, WOM, 'My sincerest regrets, dear lady...'),
    ...waveInTheBank(99, ELFINLOCKS, ON_THE_RUG),
    drop(104, ON_THE_RUG, 'rs:blue_partyhat:2422'),
    face(101, WOM, tile(2133, 4907)),
    say(103, WOM, 'And also you, sir...'),
    ...waveInTheBank(105, SP34KR, tile(2133, 4907)),
    walk(108, QUTIEDOLL, tile(2133, 4908)),
    clear(111, ON_THE_RUG, 'rs:ashes'),
    say(111, QUTIEDOLL, 'How you do that?'),
    face(112, QUTIEDOLL, tile(2129, 4910)),
    say(115, WOM, 'Oh dear - another one...'),
    ...waveInTheBank(116, QUTIEDOLL, tile(2133, 4908)),
    walk(117, WOM, tile(2130, 4910)),
    clear(117, tile(2133, 4907), 'rs:ashes'),
    say(119, WOM, 'Ooh - a party hat?'),
    face(119, WOM, ON_THE_RUG),
    { at: 122, actor: WOM, anim: 723, gfx: { id: 142, height: 92 } },
    soundFrom(122, SOUND.telegrab, tile(2130, 4910), 10),
    {
        at: 122,
        projectile: { gfx: 143, from: tile(2130, 4910), to: ON_THE_RUG, startHeight: 35, endHeight: 0, delay: 48, duration: 86 },
    },
    { at: 122, spotAnim: { id: 144, at: ON_THE_RUG, height: 20, delay: 86 } },
    soundFrom(122, SOUND.telegrabHit, ON_THE_RUG, 10, 4),
    clear(124, tile(2133, 4908), 'rs:ashes'),
    clear(125, ON_THE_RUG, 'rs:blue_partyhat:2422'),
    { at: 128, actor: WOM, transform: 'rs:wise_old_man:2567' },
];

const theMoney: Step[] = [
    say(131, WOM, 'Now, my dear...'),
    walk(131, WOM, tile(2130, 4906)),
    say(133, BANKERS[2], 'Eeeek!'),
    face(133, BANKERS[2], tile(2130, 4907)),
    face(135, WOM, tile(2128, 4904)),
    say(136, WOM, 'Just give me the money, please.'),
    say(139, WATCHMAN, "Old man, you're under arrest!"),
    face(139, WOM, tile(2130, 4909)),
    sound(139, SOUND.smoke),
    walk(141, WATCHMAN, tile(2130, 4907)),
    say(143, WOM, 'Oh, am I?'),
    { at: 146, actor: WOM, gfx: { id: 111, height: 128, delay: 32 }, say: 'Ahh!' },
    sound(146, SOUND.charge),
    anim(148, WOM, 811),
    { at: 149, actor: WATCHMAN, gfx: { id: 76, height: 128, delay: 64 } },
    sound(149, SOUND.saradomin),
    // The bar as it is on the film of 7 August 2006
    hit(151, WATCHMAN, 44, 24, 30, { say: 'Aaargh!' }),
    { at: 153, actor: WOM, anim: 2555, say: 'Yah!' },
    anim(154, WATCHMAN, 2556),
    sound(154, SOUND.hit, 10),
    anim(156, WATCHMAN, 2557),
    soundFrom(156, SOUND.death, tile(2130, 4907), 15),
    soundFrom(156, SOUND.death, tile(2130, 4907), 10),
    leave(158, WATCHMAN),
    drop(158, tile(2130, 4907), 'rs:bones'),
    drop(158, tile(2130, 4907), 'rs:coins', 250),
    say(158, WOM, 'And YOU can stop spying on me!'),
    face(158, WOM, tile(2132, 4906)),
    // human_casting_tele_block_staff, at whoever is watching
    anim(160, WOM, 1820),
    {
        at: 160,
        projectile: {
            gfx: 434,
            from: tile(2130, 4906),
            to: tile(2137, 4906),
            startHeight: 36,
            endHeight: 36,
            delay: 25,
            duration: 86,
            slope: 0,
        },
    },
    sound(160, SOUND.saradomin),
];

/** The tape for one showing. The caption stays from closing the eyes until they are open again, as on the film of November. */
export const robberyTape = (random: () => number): Cutscene =>
    Cutscene.parse({
        id: 'draynor_bank_robbery',
        // The piece of map recording 321 is sent: two floors, without the roofs above them, so that one looks into the bank from above
        stage: { around: WALL, radiusChunks: 1, more: { west: 1 }, cut: 2 },
        player: { at: WALL },
        // Thirteen ticks from closing the eyes to the first words on the film of November, where OSRS has eleven
        darkAfter: 5,
        caption: 'You close your eyes and watch the recording...',
        hides: { minimap: 'black', tabs: { but: ['friends', 'ignores', 'logout', 'music'] } },
        actors: {
            [WOM]: { npc: 'rs:wise_old_man:2566', at: tile(2128, 4919) },
            [BANKERS[0]]: { npc: 'rs:banker:2568', at: tile(2130, 4909) },
            [BANKERS[1]]: { npc: 'rs:banker:2569', at: tile(2130, 4907) },
            [BANKERS[2]]: { npc: 'rs:banker:2570', at: tile(2130, 4906) },
            [PUREPKER]: { npc: 'rs:purepker895', at: tile(2136, 4914) },
            [QUTIEDOLL]: { npc: 'rs:qutiedoll', at: tile(2133, 4906), face: 'EAST' },
            [SP34KR]: { npc: 'rs:1337sp34kr', at: tile(2134, 4906), face: 'WEST' },
            [ELFINLOCKS]: { npc: 'rs:elfinlocks', at: tile(2133, 4908) },
            [THIEF]: { npc: 'rs:cool_mom227', at: tile(2120, 4916), face: 'NORTH' },
            [MARKET_GUARD]: { npc: 'rs:market_guard:2571', at: tile(2124, 4912) },
            [OLIVIA_BEFORE]: { npc: 'rs:olivia:2572', at: tile(2116, 4912), face: 'WEST' },
            [OLIVIA]: { npc: 'rs:olivia:2572', at: tile(2116, 4912), face: 'WEST', enters: 35 },
            [WATCHMAN]: { npc: 'rs:watchman:2573', at: tile(2130, 4909), enters: 139 },
        },
        steps: [
            ...screen,
            ...cameras,
            ...market,
            ...marketFight(random, { [THIEF]: tile(2120, 4916), [MARKET_GUARD]: tile(2120, 4915) }, GOES_DARK + 1),
            ...customers,
            ...outside,
            ...behindTheCounter,
            ...witnesses,
            ...theMoney,
        ].sort((a, b) => a.at - b.at),
        length: TAPE_LENGTH,
    });
