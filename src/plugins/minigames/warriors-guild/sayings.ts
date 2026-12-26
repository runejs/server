import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { randomBetween } from '@engine/util/rng';

/**
 * What the guild's people say to nobody, over their heads: Shanomi's ten in their order, the others' at random. Words, spelling and
 * times are recorded (OSRS 1685, 2262, 2278, 3144 and 3276: 70 of Lidio's, 77 of Lilly's, 26 of Kamfreena's, every gap a multiple of
 * its own), but for Anton's, which are the OSRS wiki's.
 *
 * UNVERIFIED (WG-22): that 2006 had them. A film of 2006-07 inside the guild would settle it.
 */
const SAYINGS: Record<string, { every: number; inOrder?: true; lines: string[] }> = {
    'rs:shanomi': {
        every: 15,
        inOrder: true,
        lines: [
            'Think not dishonestly.',
            'The Way in training is.',
            'Acquainted with every art become.',
            'Ways of all professions know you.',
            'Gain and loss between you must distinguish.',
            'Judgement and understanding for everything develop you must.',
            'Those things which cannot be seen, perceive them.',
            'Trifles pay attention even to.',
            'Do nothing which is of no use.',
            'Way of the Warrior this is.',
        ],
    },
    'rs:kamfreena': {
        every: 50,
        lines: [
            "Life isn't fair, that doesn't mean you can't win.",
            'Be master of your mind rather than mastered by your mind.',
            'A reflection on a pool of water does not reveal its depth.',
            "When you aim for perfection, you discover it's a moving target.",
            'He who speaks in anger makes his anger heard, but his words forgotten.',
            'Patience and persistence can bring down the tallest trees.',
        ],
    },
    'rs:lidio': {
        every: 40,
        lines: [
            'Come try my lovely pizza or maybe some fish!',
            'Stew to fill the belly, on sale here!',
            'Potatoes are filling and healthy too!',
        ],
    },
    'rs:lilly': {
        every: 30,
        lines: [
            'Pink bananas... mmmmm.',
            "Demons are a Ghoul's best Friend.",
            "It's not an optical illusion, it just looks like one.",
            "Don't look back, they might be gaining on you.",
            "If you don't care where you are, then you ain't lost.",
            'Madness takes its toll. Please have exact change.',
        ],
    },
    'rs:anton': {
        every: 35,
        lines: [
            'A fine selection of blades for you to peruse, come take a look!',
            'Armours and axes to suit your needs.',
            'Imported weapons from the finest smithys around the lands!',
            'Ow my toe! That armour is heavy.',
        ],
    },
};
export const SPEAKERS = Object.keys(SAYINGS);

export const speaksUp: npcInitActionHandler = async ({ npc }) => {
    const { every, inOrder, lines } = SAYINGS[npc.key];
    try {
        for (let said = 0; npc.exists; said++) {
            await npc.tickQueue.requestTicks({ ticks: every, pausable: true });
            npc.say(lines[inOrder ? said % lines.length : randomBetween(0, lines.length - 1)]);
        }
    } catch {
        // Gone from the world
    }
};
