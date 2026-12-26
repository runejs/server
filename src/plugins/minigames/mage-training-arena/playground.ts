import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { itemName } from '@engine/action/unhandled';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { oneOf } from '@plugins/random-events/core/rewards';
import type { ItemSpell } from '@plugins/skills/magic/item-spell-rules';
import { earn, keptOf, pointsOf } from './points';
import type { Room } from './rooms';

/**
 * The Alchemists' Playground: five kinds of things in eight cupboards, worth 1 to 30 coins to either alchemy, and the coins put into the
 * collector (Jagex's manual, article 2334, 9 December 2006; lines, movements and sounds of an OSRS recording, 1757).
 */
interface Thing {
    item: string;
    /** The guardian's word for it (the kiteshield's is recorded, the rest the OSRS wiki's). */
    name: string;
    /** Its price on the screen, and the green arrow for one that costs no runes. */
    price: number;
    arrow: number;
}
export const THINGS: Thing[] = [
    { item: 'rs:leather_boots:6893', name: 'leather boots', price: 9, arrow: 14 },
    { item: 'rs:adamant_kiteshield:6894', name: 'adamant kite shield', price: 10, arrow: 15 },
    { item: 'rs:adamant_med_helm:6895', name: 'adamant medium helm', price: 11, arrow: 16 },
    { item: 'rs:emerald:6896', name: 'emerald', price: 12, arrow: 17 },
    { item: 'rs:rune_longsword:6897', name: 'rune long sword', price: 13, arrow: 18 },
];
const PANEL = { widgetId: 194, points: 3 };
const GUARDIAN = 'rs:alchemy_guardian';

/** The cupboards from the south-west and on clockwise, each shut one's number; open it is the next. */
export const CUPBOARDS = [10783, 10785, 10787, 10789, 10791, 10793, 10795, 10797];
export const COLLECTOR = 'rs:object/10734';

/** What the things are worth, down the list from one of them on: every set recorded is this one, begun at another place. */
const RING = [30, 15, 8, 5, 1];

/**
 * "Every 30 seconds or so" the values change, and "the 5 items will alternate in a clockwise direction between the 8 cupboards every time"
 * (the RuneScape wiki, 19 October 2006). Clockwise they lie in the order of the list, and three cupboards are empty (the same, 24 November
 * 2007; OSRS 1757 agrees at each of its finds, with the six cupboards of today).
 *
 * UNVERIFIED (MTA-11): that they go one cupboard on at a time, and that a thing is free to convert in every other period ("occasionally", to
 * Jagex; two of four recorded). A film of 2006-07 with the list in view over some minutes would settle both.
 */
const CHANGES_EVERY = 50;
const FREE_ONE_IN = 2;

const OPENS = { animation: 3032, sound: 'rs:sound/cupboard_open' };
const DEPOSITS = { movement: 832, sound: 'rs:sound/coins_jingle_1' };
/** The coins made in here are the 435's own for it (8890, Jagex's `magictraining_coins`), which cannot be traded; the bank pays in real ones. */
const COINS = 'rs:coins:8890';
const REAL_COINS = 'rs:coins';
const COINS_A_POINT = 100;
const EXPERIENCE_A_COIN = 2;
const ONE_BACK_IN = 10;
/** "Keep in mind that you will not be able to take more than 1000 coins back out with you", says the guardian. */
const MOST_BACK = 1_000;

const inside = new Set<Player>();
/** Where the first thing of the list lies, as a cupboard; where the ring of values begins; and what is free. */
let first = 0;
let ring = 0;
let free: Thing | null = null;
let changing = false;
let changesAt = 0;

/** What lies in a cupboard when the list begins at another. */
export const thingIn = (cupboard: number, begins: number): Thing | undefined =>
    THINGS[(cupboard - begins + CUPBOARDS.length) % CUPBOARDS.length];

/** What the things are worth, in the order of the list. */
export const pricesFrom = (begins: number): number[] => THINGS.map((_, index) => RING[(index + begins) % RING.length]);

const priceOf = (thing: Thing): number => pricesFrom(ring)[THINGS.indexOf(thing)];

const showPanel = (player: Player): void => {
    const { outgoingPackets } = player;
    outgoingPackets.updateWidgetString(PANEL.widgetId, PANEL.points, pointsOf(player).alchemist.toLocaleString('en-US'));
    for (const thing of THINGS) {
        outgoingPackets.updateWidgetString(PANEL.widgetId, thing.price, `${priceOf(thing)}`);
        outgoingPackets.toggleWidgetVisibility(PANEL.widgetId, thing.arrow, thing !== free);
    }
};

const change = (): void => {
    first = (first + 1) % CUPBOARDS.length;
    ring = (ring + randomBetween(1, RING.length - 1)) % RING.length;
    free = randomBetween(1, FREE_ONE_IN) === 1 ? oneOf(THINGS) : null;
    activeWorld.npcList
        .find(npc => npc?.exists && npc.key === GUARDIAN)
        ?.say(free ? `The ${free.name} is free to convert!` : 'The costs are changing!');
    inside.forEach(showPanel);
};

const keepChanging = async (): Promise<void> => {
    if (changing) {
        return;
    }
    changing = true;
    while (inside.size > 0) {
        changesAt = activeWorld.currentTick + CHANGES_EVERY;
        await schedule(CHANGES_EVERY);
        change();
    }
    changing = false;
};

/**
 * Searches a cupboard, a thing for each click.
 *
 * UNVERIFIED (MTA-12): that a shut one is opened and searched in one, like any other cupboard first the hand and then the door, and stays
 * open until the things change places: in OSRS they stand open since 8 May 2024. And the words for an empty one. A film of 2006-07 of the
 * room would settle both.
 */
export const searchCupboard = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!inside.has(player)) {
        return;
    }
    const index = CUPBOARDS.findIndex(shut => object.objectId === shut || object.objectId === shut + 1);
    if (object.objectId === CUPBOARDS[index]) {
        await afterTheGesture(player, OPENS, () => {
            void player.instance.replaceGameObject(object.objectId + 1, object, Math.max(1, changesAt - activeWorld.currentTick));
            if (inside.has(player)) {
                find(player, index);
            }
        });
        return;
    }
    find(player, index);
};

const find = (player: Player, index: number): void => {
    const thing = thingIn(index, first);
    if (!thing) {
        player.sendMessage('The cupboard is empty.');
        return;
    }
    if (!player.giveItem(thing.item)) {
        player.sendMessage('You have no free space to hold any more items.');
        return;
    }
    player.sendMessage(`You found: ${itemName(gameId(thing.item))}`);
};

/** Low and High Level Alchemy in the playground: as many coins by either, and nothing of one's own (2334). */
export const convertThing = (player: Player, { spell, item, slot, canCast, cast }: ItemSpell): boolean => {
    if (!inside.has(player) || !['rs:low_alch', 'rs:high_alch'].includes(spell)) {
        return false;
    }
    if ([COINS, REAL_COINS].some(coins => gameId(coins) === item.itemId)) {
        player.sendMessage('Coins are already made of gold.');
        return true;
    }
    const thing = THINGS.find(each => gameId(each.item) === item.itemId);
    if (!thing) {
        // UNVERIFIED (MTA-13): the words, which are ours; that it cannot be done is Jagex's
        player.sendMessage('You can only convert the items found in this room.');
        return true;
    }
    const as = { runeless: thing === free };
    if (canCast(as)) {
        player.removeItem(slot);
        cast(as);
        giveOrDrop(player, { itemId: gameId(COINS), amount: priceOf(thing) });
    }
    return true;
};

/**
 * What so many coins put into the collector bring: "for every 100 coins ... 1 pizazz point" (the RuneScape wiki, 19 October 2006), two
 * experience each, and a tenth of them back in the end.
 */
export const worthOf = (coins: number): { points: number; experience: number; back: number } => ({
    points: Math.floor(coins / COINS_A_POINT),
    experience: coins * EXPERIENCE_A_COIN,
    back: Math.floor(coins / ONE_BACK_IN),
});

export const depositCoins = (player: Player): void => {
    if (!inside.has(player)) {
        return;
    }
    const coins = player.inventory.amount(gameId(COINS));
    if (coins === 0) {
        // UNVERIFIED (MTA-13): in the pattern of the graveyard's own box, which is recorded; this one is not
        void dialogue([player], [text => `You don't have any coins to deposit.`]);
        return;
    }
    const kept = keptOf(player);
    const { points, experience, back } = worthOf(coins);
    player.removeFirstItem(COINS);
    player.playAnimation(DEPOSITS.movement);
    player.playSound(DEPOSITS.sound);
    // What a full hat has no room for is not earned
    const earned = earn(player, 'alchemist', points);
    player.skills.addExp('magic', experience);
    kept.coins = Math.min(MOST_BACK, (kept.coins ?? 0) + back);
    const inWords = (amount: number): string => amount.toLocaleString('en-US');
    // A box, as recorded
    const line = `You've just deposited ${inWords(coins)} coins, earning you ${earned} Alchemist Pizazz Points and ${inWords(experience)} magic XP. So far you're taking ${inWords(kept.coins)} coins as a reward when you leave!`;
    void dialogue([player], [text => line]);
    showPanel(player);
};

/** Pays what the collector owes into the bank, once; what finds no room there stays owed. */
const payBack = (player: Player): void => {
    const kept = keptOf(player);
    if (kept.coins && player.bank.add({ itemId: gameId(REAL_COINS), amount: kept.coins })) {
        player.sendMessage(`You've been awarded ${kept.coins.toLocaleString('en-US')} coins straight into your bank as a reward!`);
        kept.coins = 0;
    }
};

export const PLAYGROUND: Room = {
    kind: 'alchemist',
    name: "Alchemists' Playground",
    portal: 'rs:object/10780',
    level: 21,
    areas: [{ x: 3328, y: 9600, w: 64, h: 64, level: 2 }],
    out: new Position(3363, 3320, 0),
    leaves: [...THINGS.map(({ item }) => item), COINS],
    notWith: { isOne: itemId => itemId === gameId(REAL_COINS), called: 'coins' },
    /** "You will be warned when you try to exit too" (2334), in the words that the RuneScape wiki has on 24 November 2007. */
    warnsOf: player => (player.inventory.has(COINS) ? 'You still have coins in your inventory, do you still want to leave?' : null),
    begin: player => {
        inside.add(player);
        player.teleport(new Position(3363, 9623, 2));
        player.interfaceState.openScreenOverlayWidget(PANEL.widgetId);
        showPanel(player);
        void keepChanging();
    },
    showPoints: showPanel,
    has: player => inside.has(player),
    end: player => {
        inside.delete(player);
        payBack(player);
        player.interfaceState.closeScreenOverlayWidget(PANEL.widgetId);
    },
};
