import { randomBetween } from '@engine/util/rng';

/** How a trip stands. */
export interface Condition {
    water: number;
    fish: number;
    ripped: boolean;
    minutesLeft: number;
}

/** One time in so many he says something. */
const CALLS_ONCE_IN = 5;

/**
 * What Murphy calls as he sails: how long is left, each minute, and else now and then what the boat wants most (Lost City 377, trawler_control.rs2). "Let's get
 * this net full with fishies!" is on film (scKmu6QETRw, 4 August 2007, 4:01).
 *
 * UNVERIFIED (MF-173): the others, which have Lost City alone. A film of a trip with him in view would settle them.
 */
const CALLS: { below: number; says: string[] }[] = [
    { below: 1, says: ["Let's get this net full with fishies!"] },
    { below: 20, says: ["Let's get this net full with fishies!", 'Blistering barnacles!', "That's the stuff, fill those holes!"] },
    { below: 30, says: ['The water is coming in matey!', "You'll need to start bailing soon!"] },
    {
        below: 80,
        says: [
            "It's a fierce sea today traveller.",
            'Land lubbers!',
            'My mother could bail better than that!',
            "We'll all end up in a watery grave!",
        ],
    },
    { below: Number.POSITIVE_INFINITY, says: ['Noooooo!', "We're all doomed!", "We're going under!", 'Mummy!'] },
];

export const callOf = ({ water, ripped, minutesLeft }: Condition, onTheMinute: boolean): string | undefined => {
    if (onTheMinute) {
        return `${minutesLeft} ${minutesLeft === 1 ? 'minute' : 'minutes'} left!`;
    }
    if (randomBetween(0, CALLS_ONCE_IN - 1) !== 0) {
        return undefined;
    }
    if (ripped) {
        return 'Arrh! Check that net!';
    }
    const { says } = CALLS.find(({ below }) => water < below)!;
    return says[randomBetween(0, says.length - 1)];
};
