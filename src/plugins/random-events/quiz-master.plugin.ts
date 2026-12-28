import type { WidgetInteractionAction } from '@engine/action/pipe/widget-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { red } from '@plugins/quests/journal-text';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { oneOf, single } from './core/rewards';
import { type Stay, roomEvent, stayIn, things } from './core/rooms';

/**
 * The Quiz Master and his show, "Odd One Out": three things are shown, two of a kind and one of another, and the player picks that
 * one. Four right, and they choose between 1,000 coins and the mystery box (Zybez, 14 August 2006; RuneHQ, 28 May 2006).
 *
 * The room, the words and their ticks are recorded in OSRS (86, 579 and 1858); the window and its ten things are the cache's. That it
 * is their lucky day is in RuneHQ too.
 *
 * "Answer four questions correctly in a row to be teleported back where you came from.", and his words as one begins and wins, are on a
 * film of 24 January 2007 too (xxWWetitUrI, 0:27 to 0:40): so a wrong answer starts the count again.
 */
const KEY = 'quiz';
const QUIZ_MASTER = 'rs:quiz_master';
const WINDOW = 191;
const SHOWN_IN = [5, 6, 7];
const ZOOM = 100;
const RIGHT_ONES = 4;
const CORRECT = 'rs:sound/quiz_correct';
const WINNER = 'rs:jingle_110';

/** quiz_sit */
const SITS = 2378;
const SITS_AGAIN_TICKS = 10;

/** Two of each kind: food, weapons, armour, tools and jewellery (macro_quiz_food1 and on). */
const KINDS = [
    ['rs:unnamed_6189', 'rs:unnamed_6190'],
    ['rs:unnamed_6191', 'rs:unnamed_6192'],
    ['rs:unnamed_6193', 'rs:unnamed_6194'],
    ['rs:unnamed_6195', 'rs:unnamed_6196'],
    ['rs:unnamed_6197', 'rs:unnamed_6198'],
];

const blue = (text: string): string => `<col=000080>${text}</col>`;

const NEXT = 'Okay, next question!';
const RIGHT = [
    "DING DING DING! That's RIGHT! Good for you!",
    'Absolutely RIGHT! Keep going for the win!',
    'COR-RECT!',
    "Hey, you're good at this! CORRECT!",
    "Wow, you're a smart one! You're absolutely RIGHT!",
    "YES! You're RIGHT!",
];
const WRONG = [
    "WRONG! That's just WRONG!",
    'BZZZZZZZ! WRONG!',
    "No, you're WRONG!",
    'No, sorry. Try harder!',
    'Better luck next time!',
    "Nope, that's not it.",
    "Huh...? Didn't you know that one?",
    "No, no, no... That's completely WRONG!",
    'WRONG WRONG WRONG!',
];

export interface Question {
    shown: string[];
    odd: number;
}

/** Two of one kind and one of another, in any order. */
export const question = (): Question => {
    const pair = Math.floor(random() * KINDS.length);
    const other = (pair + 1 + Math.floor(random() * (KINDS.length - 1))) % KINDS.length;
    const odd = Math.floor(random() * SHOWN_IN.length);
    const shown = KINDS[pair].slice();
    if (random() < 0.5) {
        shown.reverse();
    }
    shown.splice(odd, 0, oneOf(KINDS[other]));
    return { shown, odd };
};

/** What he says by the clock: nobody clicks through it. */
const says = async (stay: Stay, words: string, ticks: number): Promise<void> => {
    await stay.until(dialogue([stay.player, { npc: stay.host, key: 'master' }], [master => [Mood.happy, words]], { held: true }));
    await stay.ticks(ticks);
};

const picks = new WeakMap<Stay, (picked: number) => void>();

/** The window, until one of the three is picked. One who closes it has it again. */
const asks = async (stay: Stay, { shown }: Question): Promise<number> => {
    const { player } = stay;
    let picked: number | undefined;
    picks.set(stay, choice => {
        picked = choice;
    });
    while (picked === undefined) {
        if (!player.interfaceState.widgetOpen('chatbox', WINDOW)) {
            player.interfaceState.openWidget(WINDOW, { slot: 'chatbox' });
            shown.forEach((thing, place) => player.outgoingPackets.setItemOnWidget(WINDOW, SHOWN_IN[place], gameId(thing), ZOOM));
        }
        await stay.ticks(1);
    }
    picks.delete(stay);
    return picked;
};

const choosesPrize = async (stay: Stay): Promise<string | 'coins'> => {
    let prize: string | undefined;
    while (prize === undefined) {
        await stay.until(
            dialogue(
                [stay.player],
                [
                    (options, prizes) =>
                        titled('Select Your Prize', [
                            '1,000 Coins',
                            [execute(() => (prize = 'coins'))],
                            'Mystery Box',
                            [execute(() => (prize = 'box'))],
                        ]),
                ],
            ),
        );
        if (prize === undefined) {
            await stay.ticks(1);
        }
    }
    return prize;
};

const sits = async (stay: Stay): Promise<void> => {
    for (;;) {
        stay.player.playAnimation(SITS);
        await stay.ticks(SITS_AGAIN_TICKS);
    }
};

const CHAIR = new Position(1952, 4764, 1);

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: { npc: QUIZ_MASTER, says: player => `Hey ${player.displayName}! It's your lucky day!` },
        lands: CHAIR,
        // In the chair, and nowhere else
        bounds: { x: CHAIR.x, y: CHAIR.y, w: 1, h: 1, level: 1 },
        cast: [{ npc: QUIZ_MASTER, at: new Position(1952, 4768, 1), face: 'SOUTH' }],
        // OSRS, rsprox 86 tick 5588, 579 tick 20113 and 1858 tick 20061
        backInSilence: true,
        plays: async stay => {
            const { player } = stay;
            // It ends with the stay
            sits(stay).catch(() => undefined);
            await stay.ticks(1);
            // Broken there on film, 24 January 2007 (xxWWetitUrI, 0:40)
            player.sendMessage(['Answer four questions correctly in a row to be teleported back where', 'you came from.']);
            await stay.ticks(3);
            // UNVERIFIED (RW-1): "Gielinor" is Old School's transcript alone. A film of 2006 or 2007 would settle it
            await says(stay, 'WELCOME to the GREATEST QUIZ SHOW in the entire of Gielinor!', 3);
            const word = (letters: string): string => [...letters].map((letter, at) => (at % 2 ? blue : red)(letter)).join(' ');
            await says(stay, `${word('ODD')} ! ${word('ONE')} ! ${word('OUT')} !`, 3);
            await says(
                stay,
                `Please welcome our newest contestant: ${red(player.displayName)}! Four questions right, and then you win! You know the rules, so let's begin!`,
                5,
            );
            for (let right = 0; ; ) {
                const asked = question();
                const picked = await asks(stay, asked);
                if (picked !== asked.odd) {
                    right = 0;
                    await says(stay, `${oneOf(WRONG)} ${NEXT}`, 3);
                    continue;
                }
                right++;
                if (right === RIGHT_ONES) {
                    break;
                }
                player.playSound(CORRECT);
                await says(stay, `${oneOf(RIGHT)} ${NEXT}`, 3);
            }
            player.music.jingle(WINNER);
            await says(stay, `${blue('CONGRATULATIONS')}! You are a ${red('WINNER')}! Please choose your ${blue('PRIZE')}!`, 3);
            const prize = await choosesPrize(stay);
            return things(prize === 'coins' ? { itemId: gameId('rs:coins'), amount: 1000 } : single('rs:mystery_box'));
        },
    }),
);

const pick = ({ player, childId }: WidgetInteractionAction): void => {
    const stay = stayIn(player, KEY);
    if (stay) {
        picks.get(stay)?.(SHOWN_IN.indexOf(childId));
    }
};

export default {
    pluginId: 'rs:random_event_quiz_master',
    hooks: [{ type: 'widget_interaction', widgetIds: WINDOW, childIds: SHOWN_IN, handler: pick }],
} satisfies ContentPlugin;
