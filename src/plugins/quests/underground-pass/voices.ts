import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { Stage, stageOf } from './stages';

/**
 * Iban's whispering, in the chatbox alone, a while after one steps into certain corners of the pass: Lost City 377's, whose corners come from Jagex's
 * Ash by way of Old School. It draws among the first eight of these; "I will release you..." is on the film of May 2007, so all eleven are drawn here.
 */
export const WHISPERS = [
    "I see you adventurer... you can't hide.",
    'Make them all pay!',
    "Iban will save you... He'll save us all.",
    'Kill, maim... murder.',
    'Death is only the beginning.',
    'Blood, pain and hate.',
    "I'll swallow your soul.",
    'The power of the gods could be yours.',
    'Hear me...',
    'I will release you...',
    'Join us!',
];
const AFTER = [1, 15] as const;

/** The corners by map square, each eight tiles by eight. */
const CORNERS: [squareX: number, squareY: number, level: number, corners: [number, number][]][] = [
    [
        38,
        151,
        0,
        [
            [0, 48],
            [16, 16],
            [56, 24],
        ],
    ],
    [
        37,
        151,
        0,
        [
            [32, 16],
            [32, 0],
            [8, 24],
            [40, 40],
            [24, 40],
            [16, 48],
        ],
    ],
    [
        37,
        150,
        0,
        [
            [8, 40],
            [8, 0],
            [16, 32],
            [32, 32],
            [32, 16],
            [40, 0],
        ],
    ],
    [
        36,
        153,
        0,
        [
            [8, 8],
            [8, 24],
            [8, 32],
            [16, 8],
            [32, 0],
            [24, 40],
            [40, 8],
            [40, 24],
            [40, 48],
            [16, 48],
            [16, 56],
        ],
    ],
    [
        36,
        154,
        0,
        [
            [16, 0],
            [40, 0],
            [8, 8],
            [24, 24],
            [24, 48],
            [40, 24],
            [0, 56],
        ],
    ],
    [
        33,
        72,
        1,
        [
            [48, 32],
            [48, 40],
        ],
    ],
];
export const WHISPERING: Area[] = CORNERS.flatMap(([squareX, squareY, level, corners]) =>
    corners.map(([x, y]) => ({ x: squareX * 64 + x, y: squareY * 64 + y, w: 8, h: 8, level })),
);

/** A corner stepped into anew begins the wait afresh, so one who hurries through hears him once. */
const waiting = new WeakMap<Player, symbol>();
export const hearsWhisper = async ({ player }: AreaEnterAction): Promise<void> => {
    if (stageOf(player) >= Stage.ibanIsDead) {
        return;
    }
    const wait = Symbol('whisper');
    waiting.set(player, wait);
    await activeWorld.ticks(randomBetween(...AFTER));
    if (waiting.get(player) === wait && player.inWorld) {
        player.sendMessage(WHISPERS[randomBetween(0, WHISPERS.length - 1)]);
    }
};
