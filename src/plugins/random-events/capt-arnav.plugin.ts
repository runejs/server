import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { knocksOutWith } from './core/knock-out';
import { calls, isWoman, tells, vanishesSoon } from './core/manners';
import { oneOf, single } from './core/rewards';
import { SMOKE_SOUND } from './core/smoke';
import { type Act, type Visit, bringCaller, hasItsAnswer, talkTo, whileThere } from './core/visitors';

/**
 * Capt' Arnav, who comes to farmers: his treasure chest has a lock of three wheels, each to be turned to the picture of the word beneath it.
 * Who opens it has a ring, a necklace or a bar of gold, or 125 coins, each as likely (the OSRS wiki's count of 9,288; two of them recorded,
 * 91 and 1108). Who fails twice, or does not listen, is hit over the head and wakes up somewhere else.
 *
 * The window and its four pictures are the cache's; the words "BOWL" and "BAR", his faces and the chime are recorded in OSRS (1108). His
 * words are those the OSRS wiki keeps as the older game's.
 *
 * UNVERIFIED (MR-86): those words for 2006; the 12 ticks between them, which are the sandwich lady's on film, and fit the 51.6 seconds the
 * wiki has him wait; in what order the pictures are on a wheel; what a blow of his looks like; and that he goes to the same places as the others
 * do. A film of him would settle it.
 */
const ARNAV = 'rs:capt_arnav';
const WINDOW = 185;
const UNLOCK = 18;
const EVERY_TICKS = 12;
/** human_blunt_pound. */
const HITS = 401;
const TRIES = 2;

/** What is on every wheel, in this order from the top down. */
export const PICTURES = [
    { word: 'BOWL', model: 7753 },
    { word: 'RING', model: 7750 },
    { word: 'BAR', model: 7751 },
    { word: 'COINS', model: 7752 },
];
/** Of each wheel: the parts its three pictures are in, from the top down, its word, and its arrows. */
export const WHEELS = [
    { shows: [3, 6, 9], word: 15, up: 19, down: 22 },
    { shows: [4, 7, 10], word: 16, up: 20, down: 23 },
    { shows: [5, 8, 11], word: 17, up: 21, down: 24 },
];
const BUTTONS = [UNLOCK, ...WHEELS.flatMap(({ up, down }) => [up, down])];
const PRIZES = [single('rs:gold_ring'), single('rs:gold_necklace'), single('rs:gold_bar'), { ...single('rs:coins'), amount: 125 }];

interface Lock {
    visit: Visit;
    /** The picture in the middle of each wheel, and the one that it should be. */
    at: number[];
    wanted: number[];
    /** Unlocked with the wheels wrong. */
    failed?: true;
}
const locks = new WeakMap<Player, Lock>();
const failures = new WeakMap<Visit, number>();

const picture = (index: number): (typeof PICTURES)[number] => PICTURES[(index + PICTURES.length) % PICTURES.length];
const aPicture = (): number => Math.floor(random() * PICTURES.length);

const isOpenedBy = (at: number[], wanted: number[]): boolean => at.every((middle, wheel) => middle === wanted[wheel]);

/** The three pictures of a wheel that can be seen, from the top down. */
export const seenAt = (middle: number): number[] => [-1, 0, 1].map(step => picture(middle + step).model);

const showWheel = (player: Player, { at }: Lock, wheel: number): void =>
    seenAt(at[wheel]).forEach((model, row) => player.outgoingPackets.updateWidgetModel1(WINDOW, WHEELS[wheel].shows[row], model));

/** Shows the chest, until it is shut. Whether it was tried with the wrong combination. */
const triesTheLock = async (visit: Visit): Promise<boolean> => {
    const { player } = visit;
    const wanted = WHEELS.map(aPicture);
    let at = WHEELS.map(aPicture);
    while (isOpenedBy(at, wanted)) {
        at = WHEELS.map(aPicture);
    }
    const lock: Lock = { visit, at, wanted };
    locks.set(player, lock);
    player.interfaceState.openWidget(WINDOW, { slot: 'screen' });
    WHEELS.forEach(({ word }, wheel) => {
        player.outgoingPackets.updateWidgetString(WINDOW, word, PICTURES[wanted[wheel]].word);
        showWheel(player, lock, wheel);
    });
    await player.interfaceState.widgetClosed('screen');
    return lock.failed === true;
};

type Talk = Parameters<typeof dialogue>[1];

const asksForHelp = (child: 'laddie' | 'lassie'): Talk => [
    arnav => [
        Mood.neutral,
        `Ah, hello there, ${child}! Did ye know that your little farmin' patch there is the exact spot where I once buried an old treasure chest of mine.`,
    ],
    arnav => [
        Mood.neutral,
        `Problem is, these old hands o'mine aren't as useful as they used t'be, and the lock on that chest is a little bit too fiddly for ol' Cap'n Arnav. Could you help me out?`,
    ],
    player => [Mood.neutral, `Yes, I'll help you unlock your chest.`],
    arnav => [
        Mood.neutral,
        `There are three columns. What you need to do for me is to match up each picture with the word underneath the column, and then unlock the chest. Well - good luck to you, matey.`,
    ],
];

const EXPLAINS_AGAIN: Talk = [
    arnav => [Mood.angry, `Arrr! That be nowhere near close! Did ye not listen the first time around?`],
    player => [Mood.sad, `Sorry, I must have misunderstood your instructions. Could I hear them again please?`],
    arnav => [Mood.neutral, `Right, right. What you need to do is click on the arrows to roll the cylinders round to the different items.`],
    arnav => [
        Mood.neutral,
        `When the items in the middle row all match the words written under the column then you'll have solved the lock.`,
    ],
    arnav => [Mood.quiz, `Is that a little clearer?`],
    player => [Mood.happy, `Certainly, let me try again.`],
];

const askedBefore = new WeakSet<Visit>();

/** He tells what he wants, and shows the chest: again after a wrong try. Left alone with either, he waits for no more than his patience. */
const asks = async (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    if (visit.asking) {
        return;
    }
    visit.asking = true;
    askedBefore.add(visit);
    let talk: Talk | undefined = asksForHelp(isWoman(player) ? 'lassie' : 'laddie');
    while (talk && (await dialogue([player, { npc, key: 'arnav' }], talk)) && !visit.over) {
        talk = (await triesTheLock(visit)) && !visit.over ? EXPLAINS_AGAIN : undefined;
    }
    visit.asking = false;
};

const knocksOut = knocksOutWith({ animation: HITS, says: 'Captain Arnav hits you over the head.' });
const saysAndKnocksOut =
    (words: string): Act =>
    visit => {
        visit.npc.say(words);
        knocksOut(visit);
    };

const thanks = async (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    hasItsAnswer(visit);
    player.interfaceState.closeAllSlots();
    player.playSound('rs:sound/piratechest_coins');
    giveOrDrop(player, oneOf(PRIZES));
    whileThere(vanishesSoon(visit));
    await tells(
        player,
        npc,
        Mood.neutral,
        "Ah, well done matey, that's the right combination. Here, have a little somethin' for helpin' me out.",
    );
};

const unlocks = (lock: Lock): void => {
    const { visit, at, wanted } = lock;
    if (isOpenedBy(at, wanted)) {
        void thanks(visit);
        return;
    }
    const failed = (failures.get(visit) ?? 0) + 1;
    failures.set(visit, failed);
    lock.failed = true;
    visit.over = failed === TRIES;
    visit.player.interfaceState.closeAllSlots();
    if (visit.over) {
        saysAndKnocksOut("That's the wrong combination, that is!!!")(visit);
    }
};

const pressed = ({ player, buttonId }: ButtonAction): void => {
    const lock = locks.get(player);
    if (!lock || lock.visit.over || !player.interfaceState.widgetOpen('screen', WINDOW)) {
        return;
    }
    if (buttonId === UNLOCK) {
        locks.delete(player);
        unlocks(lock);
        return;
    }
    const wheel = WHEELS.findIndex(({ up, down }) => buttonId === up || buttonId === down);
    if (wheel === -1) {
        return;
    }
    // Rolled up, what was below comes to the middle
    const step = buttonId === WHEELS[wheel].up ? 1 : -1;
    lock.at[wheel] = (lock.at[wheel] + step + PICTURES.length) % PICTURES.length;
    showWheel(player, lock, wheel);
};

/** Another call for one who has not listened yet. One who has, and let the chest be, is told of it again. */
const callsOr =
    (words: Act): Act =>
    visit => {
        if (!askedBefore.has(visit)) {
            words(visit);
            return;
        }
        visit.npc.say('Arrr! I wants me treasure!');
        whileThere(asks(visit));
    };

addRandomEvent({
    key: 'capt arnav',
    comesOf: ({ work }) => work === 'farming',
    begin: player =>
        bringCaller(player, {
            npc: ARNAV,
            smoke: true,
            greets: ({ npc }) => {
                player.playSound(SMOKE_SOUND.comes);
                npc.say(`'Ello ther, ${player.displayName}!`);
            },
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `I knows somethin' you should knows, ${who.displayName}.`),
                calls(who => `Did you hear me, ${who.displayName}?`),
                calls(() => "Shiver me' timbers, are you ignoring me???"),
                calls(() => "Parley wi' me, my old fruit!"),
                calls(who => `You'd better start listenin', young ${isWoman(who) ? 'lassie' : 'dog'}!!`),
                calls(who => `This be your last chance, ${who.displayName}!!`),
            ].map(callsOr),
            ignored: saysAndKnocksOut('Right, have it your way then, matey!!!'),
            loses: vanishesSoon,
        }),
});

export default {
    pluginId: 'rs:random_event_capt_arnav',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ARNAV,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                asks: true,
                toItsOwn: asks,
                again: ({ npc, player }) => tells(player, npc, Mood.neutral, "Arrr, I'd better be off."),
                toOthers: (player, npc) => tells(player, npc, Mood.neutral, "Arrr, you're not the person I be needin'."),
            }),
        },
        { type: 'button', widgetId: WINDOW, buttonIds: BUTTONS, handler: pressed },
        {
            type: 'widget_interaction',
            widgetIds: WINDOW,
            childIds: BUTTONS,
            handler: ({ player, childId }) => pressed({ player, widgetId: WINDOW, buttonId: childId }),
        },
    ],
} satisfies ContentPlugin;
