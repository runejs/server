import type { ButtonAction } from '@engine/action/pipe/button.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { setDropRule, setKeepRule, setPickupRule } from '@plugins/items/item-rules';
import { addRandomEvent, eventOver, isFree, mayBeVisited } from './core/events';
import { Gesture, gesture, takesItsLeave } from './core/manners';
import { aGiftOf } from './core/rewards';
import { SMOKE_SOUND } from './core/smoke';
import { appears, tileBeside, vanish, visitorTicks, whileThere } from './core/visitors';

/**
 * The strange box the Mysterious Old Man gives: a turning cube with a shape and a number on three of its sides, and a question about
 * them. Whoever answers has a prize, but a box makes another of itself when it is answered wrong, left too long, dropped, or put away,
 * and the prize is for the last of them (Zybez, 14 August 2006).
 *
 * The script is Lost City 377's (macro_event_strange_box.rs2), from films it names: the words, 90 seconds from box to box, a box out of
 * the heap every ten seconds, how the cube turns. What the old man says is on film (Ww-PkAr4vt4). The prizes are tip.it's
 * (31 October 2006): coins, gems and halves of a key, by the odds of his gifts.
 *
 * UNVERIFIED (MR-63): that he never brings one to a player whose pack is full or who has one (the OSRS wiki says the first, and doubts
 * it), and that a box in the pack waits with making another until nothing is open. A film of a full pack would settle the first.
 */
const KEY = 'strange box';
const OLD_MAN = 'rs:mysterious_old_man';
const BOX = 'rs:strange_box';
const MOST = 28;
const REPLICATES_TICKS = 150;
const COMES_APART_TICKS = 16;
/** He gives it a second after his greeting. */
const GIVES_TICKS = 2;

const WINDOW = 190;
const SHAPES_IN = [0, 1, 2];
const NUMBERS_IN = [3, 4, 5];
const QUESTION = 6;
const BUTTONS = [7, 8, 9];
const ANSWERS = [10, 11, 12];
const ZOOM = 390;
/** How fast it turns about each axis, either way. */
const TURNS = { least: 7, most: 15 };

/** Each side's five shapes and ten numbers (macro_cube_circle1 and on; macro_cube_01 and on). */
const SHAPES = ['Circle', 'Hexagon', 'Square', 'Star', 'Triangle'];
const SIDES = [7005, 7020, 7035];
const picture = (side: number, place: number): number => gameId(`rs:unnamed_${SIDES[side] + place}`);

const SOLVE_THIS_TOO = 'You will need to solve this one too to get the reward.';
const GIVEN = 'You have been given a Mysterious box! Click on it and answer the question correctly to get the prize inside!';

const boxesOf = (player: Player): number => player.inventory.amount(gameId(BOX));

/** One more, in a slot of its own while there is one, else on the heap. */
const replicate = (player: Player): boolean => {
    const { inventory } = player;
    const boxes = boxesOf(player);
    if (boxes === 0 || boxes >= MOST) {
        return false;
    }
    const slot = inventory.getFirstOpenSlot();
    if (slot !== -1) {
        inventory.set(slot, { itemId: gameId(BOX), amount: 1 });
        return true;
    }
    const heap = inventory.findIndex(gameId(BOX));
    inventory.set(heap, { itemId: gameId(BOX), amount: inventory.items[heap]!.amount + 1 });
    return true;
};

/** One of a heap into a free slot. */
const comeApart = ({ inventory }: Player): void => {
    const heap = inventory.items.findIndex(item => item?.itemId === gameId(BOX) && item.amount > 1);
    const slot = inventory.getFirstOpenSlot();
    if (heap !== -1 && slot !== -1) {
        inventory.set(heap, { itemId: gameId(BOX), amount: inventory.items[heap]!.amount - 1 });
        inventory.set(slot, { itemId: gameId(BOX), amount: 1 });
    }
};

const takeOne = ({ inventory }: Player): void => {
    const slot = inventory.findIndex(gameId(BOX));
    const { amount } = inventory.items[slot]!;
    inventory.set(slot, amount > 1 ? { itemId: gameId(BOX), amount: amount - 1 } : null);
};

const lookedAfter = new WeakSet<Player>();

/** Has the boxes of a player do what they do for as long as there are any. */
const lookAfterBoxes = (player: Player): void => {
    if (lookedAfter.has(player) || boxesOf(player) === 0) {
        return;
    }
    lookedAfter.add(player);
    let replicatesIn = REPLICATES_TICKS;
    let comesApartIn = COMES_APART_TICKS;
    const watch = activeWorld.tickComplete.subscribe(() => {
        if (player.hasLeft || boxesOf(player) === 0) {
            watch.unsubscribe();
            lookedAfter.delete(player);
            return;
        }
        replicatesIn--;
        comesApartIn--;
        // Not under a trade's or a bank's hands
        if (!isFree(player)) {
            return;
        }
        if (comesApartIn <= 0) {
            comesApartIn = COMES_APART_TICKS;
            comeApart(player);
        }
        if (replicatesIn <= 0) {
            replicatesIn = REPLICATES_TICKS;
            if (replicate(player)) {
                player.sendMessage('Oh dear, you have taken so long that the cube has replicated.');
                player.sendMessage(SOLVE_THIS_TOO);
            }
        }
    });
};

const gives = async (player: Player, beside: Position): Promise<void> => {
    const visit = await appears(player, beside, OLD_MAN, true);
    visit.over = true;
    visit.done = true;
    const { npc } = visit;
    npc.onLeave(() => eventOver(player));
    player.playSound(SMOKE_SOUND.comes);
    npc.face(player, false, false);
    gesture(npc, Gesture.bow);
    npc.say(`Greetings ${player.displayName}!`);
    await visitorTicks(npc, GIVES_TICKS);
    while (mayBeVisited(player) && !isFree(player)) {
        await visitorTicks(npc, 1);
    }
    if (!mayBeVisited(player) || !player.inventory.hasSpace()) {
        vanish(visit);
        return;
    }
    npc.say(`Here you go ${player.displayName}, it's all yours!`);
    player.giveItem({ itemId: gameId(BOX), amount: 1 });
    lookAfterBoxes(player);
    player.sendMessage(GIVEN);
    void dialogue([player], [item => [BOX, GIVEN, { scale: 200, y: -16 }]]);
    await takesItsLeave(visit);
};

addRandomEvent({
    key: KEY,
    general: true,
    begin: player => {
        const beside = tileBeside(player);
        if (!beside || !player.inventory.hasSpace() || boxesOf(player) > 0) {
            return false;
        }
        whileThere(gives(player, beside));
        return true;
    },
});

const shuffled = (upTo: number): number[] =>
    Array.from({ length: upTo }, (_, each) => ({ each, order: random() }))
        .sort((a, b) => a.order - b.order)
        .map(({ each }) => each);

export interface Cube {
    shapes: number[];
    numbers: number[];
    question: string;
    answers: string[];
    right: number;
}

/** A shape and a number on each of three sides, no two alike, and the question. */
export const cube = (): Cube => {
    const shapes = shuffled(SHAPES.length).slice(0, SIDES.length);
    const numbers = shuffled(10).slice(0, SIDES.length);
    const right = Math.floor(random() * SIDES.length);
    return random() < 0.5
        ? { shapes, numbers, right, question: `What number is the ${SHAPES[shapes[right]]}?`, answers: numbers.map(String) }
        : {
              shapes,
              numbers,
              right,
              question: `Which shape has the number ${numbers[right]}?`,
              answers: shapes.map(shape => SHAPES[shape]),
          };
};

const turn = (): number => (random() < 0.5 ? -1 : 1) * (TURNS.least + Math.floor(random() * (TURNS.most - TURNS.least + 1)));

const asked = new WeakMap<Player, number>();

const open = ({ player }: { player: Player }): void => {
    lookAfterBoxes(player);
    const { shapes, numbers, question, answers, right } = cube();
    asked.set(player, right);
    player.interfaceState.openWidget(WINDOW, { slot: 'screen' });
    const { outgoingPackets: client } = player;
    SIDES.forEach((_, side) => {
        client.setItemOnWidget(WINDOW, SHAPES_IN[side], picture(side, shapes[side]), ZOOM);
        client.setItemOnWidget(WINDOW, NUMBERS_IN[side], picture(side, SHAPES.length + numbers[side]), ZOOM);
        client.updateWidgetString(WINDOW, ANSWERS[side], answers[side]);
    });
    client.updateWidgetString(WINDOW, QUESTION, question);
    const [x, y] = [turn(), turn()];
    [...SHAPES_IN, ...NUMBERS_IN].forEach(child => client.turnWidgetModel(WINDOW, child, x, y));
};

const answered = ({ player, buttonId }: ButtonAction): void => {
    const right = asked.get(player);
    if (right === undefined || !player.interfaceState.widgetOpen('screen', WINDOW) || boxesOf(player) === 0) {
        return;
    }
    asked.delete(player);
    player.interfaceState.closeAllSlots();
    if (BUTTONS.indexOf(buttonId) !== right) {
        if (!replicate(player)) {
            player.sendMessage('Oh dear, you have answered the question incorrectly.');
            return;
        }
        player.sendMessage('Oh dear, you have answered the question incorrectly and so the cube has');
        player.sendMessage('replicated.');
        player.sendMessage(SOLVE_THIS_TOO);
        return;
    }
    takeOne(player);
    if (boxesOf(player) > 0) {
        player.sendMessage('You have completed this cube, but there are more for you to do.');
        player.sendMessage('You will need to solve them too to get the reward.');
        return;
    }
    giveOrDrop(
        player,
        aGiftOf(
            'rs:coins',
            ...['sapphire', 'emerald', 'ruby', 'diamond'].map(gem => `rs:uncut_${gem}`),
            'rs:half_of_a_key',
            'rs:half_of_a_key:987',
        ),
    );
};

const isBox = (itemId: number): boolean => itemId === gameId(BOX);

/** It is not got rid of: there is one more instead, without a word. */
const makesAnother = (player: Player, itemId: number): boolean => {
    if (!isBox(itemId)) {
        return false;
    }
    replicate(player);
    return true;
};

setDropRule(KEY, (player, { itemId }) => makesAnother(player, itemId));
setKeepRule(KEY, makesAnother);
setPickupRule(KEY, (_player, itemId) =>
    isBox(itemId) ? ['The mystical powers surrounding this cube prevent you from taking it.'] : undefined,
);

export default {
    pluginId: 'rs:random_event_strange_box',
    hooks: [
        { type: 'player_init', handler: ({ player }) => lookAfterBoxes(player) },
        { type: 'item_interaction', itemIds: BOX, options: 'open', handler: open },
        { type: 'button', widgetId: WINDOW, buttonIds: BUTTONS, handler: answered },
    ],
} satisfies ContentPlugin;
