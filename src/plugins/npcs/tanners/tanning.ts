import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { screenAmount } from '@plugins/npcs/screen-amount';

/**
 * The tanners' own screen in the 435 (324, "What hides would you like tanning?"): eight hides, each with what it makes,
 * its price and Tan 1/5/X/All. The server fills it in as OSRS is recorded to (cap3276 at Ellis, cap1846 at Sbott:
 * the names, prices and their order), the hides pictured and coloured as the OSRS wiki's image of it.
 */

export const TANNING_SCREEN = 324;

interface Tanning {
    hide: string;
    leather: string;
    /** As the screen names it. */
    name: string;
    /** What he says to a player without the hides, and what the coins' refusals call the leather; nothing known for snakes. */
    none?: string;
    paysFor?: string;
}

const NO_COWHIDES = "You don't have any cowhides to tan.";
/** Lost City's hard leather line drops the s; its cowhide and coins lines are marked there as OSRS's. */
const NO_HARD_COWHIDES = "You don't have any cowhide to tan.";
// UNVERIFIED (MF-9): Lost City 377's own guess for dragonhides. A snake hide has no line in any source, so none is said.
const NO_DRAGONHIDES = "You don't have any dragonhides to tan.";

const TANNINGS: readonly Tanning[] = [
    { hide: 'rs:cowhide', leather: 'rs:leather', name: 'Soft leather', none: NO_COWHIDES, paysFor: 'soft leather' },
    { hide: 'rs:cowhide', leather: 'rs:hard_leather', name: 'Hard leather', none: NO_HARD_COWHIDES, paysFor: 'hard leather' },
    { hide: 'rs:snake_hide:7801', leather: 'rs:snakeskin', name: 'Snakeskin' },
    { hide: 'rs:snake_hide', leather: 'rs:snakeskin', name: 'Snakeskin' },
    { hide: 'rs:green_dragonhide', leather: 'rs:green_d_leather', name: "Green d'hide", none: NO_DRAGONHIDES, paysFor: 'dragon leather' },
    { hide: 'rs:blue_dragonhide', leather: 'rs:blue_d_leather', name: "Blue d'hide", none: NO_DRAGONHIDES, paysFor: 'dragon leather' },
    { hide: 'rs:red_dragonhide', leather: 'rs:red_dragon_leather', name: "Red d'hide", none: NO_DRAGONHIDES, paysFor: 'dragon leather' },
    { hide: 'rs:black_dragonhide', leather: 'rs:black_d_leather', name: "Black d'hide", none: NO_DRAGONHIDES, paysFor: 'dragon leather' },
];

export const HIDES: readonly string[] = [...new Set(TANNINGS.map(tanning => tanning.hide))];
export const LEATHERS: readonly string[] = [...new Set(TANNINGS.map(tanning => tanning.leather))];

/** What a tanner charges for each of the screen's eight, in its order. */
export type Prices = readonly [number, number, number, number, number, number, number, number];
export const USUAL_PRICES: Prices = [1, 3, 20, 15, 20, 20, 20, 20];
export const SBOTT_PRICES: Prices = [2, 5, 45, 25, 45, 45, 45, 45];

/** The screen's children, eight of each: the hide's picture, its name, its price, and the buttons All, X, 5 and 1. */
const PICTURES = 100;
const NAMES = 108;
const COSTS = 116;
const BUTTONS = 124;
const BUTTON_ROWS = 4;
export const TAN_BUTTONS = Array.from({ length: TANNINGS.length * BUTTON_ROWS }, (_, button) => BUTTONS + button);
/** How large a hide is drawn, in percent of its inventory size. */
const PICTURE_ZOOM = 250;
/** 15-bit colours: what the player can have tanned (00cfff on the wiki's image), and what they cannot (ff0000). */
const CAN = (25 << 5) | 31;
const CANNOT = 31 << 10;

const COINS = 'rs:coins';
/** Whose screen each player has open: Sbott charges more. */
const pricesAt = new WeakMap<Player, Prices>();

const held = (player: Player, key: string): number => player.inventory.amount(gameId(key));

/** How many hides of any kind the player carries: whether a tanner offers to tan them. */
export const hidesHeld = (player: Player): number => HIDES.reduce((sum, hide) => sum + held(player, hide), 0);

export const openTanning = (player: Player, prices: Prices): void => {
    pricesAt.set(player, prices);
    const coins = held(player, COINS);
    TANNINGS.forEach(({ hide, name }, index) => {
        // UNVERIFIED (MF-10): red for a hide carried without the coins for it. The wiki's image shows only hides had or not
        const colour = held(player, hide) > 0 && coins >= prices[index] ? CAN : CANNOT;
        player.outgoingPackets.setItemOnWidget(TANNING_SCREEN, PICTURES + index, gameId(hide), PICTURE_ZOOM);
        player.outgoingPackets.updateWidgetString(TANNING_SCREEN, NAMES + index, name);
        player.outgoingPackets.updateWidgetString(TANNING_SCREEN, COSTS + index, `${prices[index]} coins`);
        player.outgoingPackets.updateWidgetColor(TANNING_SCREEN, NAMES + index, colour);
        player.outgoingPackets.updateWidgetColor(TANNING_SCREEN, COSTS + index, colour);
    });
    player.interfaceState.openWidget(TANNING_SCREEN, { slot: 'screen' });
};

/**
 * A choice on the screen, which closes on it: as many hides as asked for and paid for, "The tanner tans 13 cowhides for
 * you." (recorded). Short of coins he does what they cover and says so, as Lost City's tanner does.
 */
export const tan = async (player: Player, buttonId: number): Promise<void> => {
    const prices = pricesAt.get(player);
    const index = (buttonId - BUTTONS) % TANNINGS.length;
    const tanning = TANNINGS[index];
    if (!prices || !tanning) {
        return;
    }
    player.interfaceState.closeAllSlots();
    const asked = await screenAmount(player, TANNING_SCREEN, buttonId);
    if (asked === null) {
        return;
    }
    const hide = gameId(tanning.hide);
    const hideName = findItem(hide)!.name.toLowerCase();
    const wanted = Math.min(asked, player.inventory.amount(hide));
    if (wanted < 1) {
        if (tanning.none) {
            player.sendMessage(tanning.none);
        }
        return;
    }
    const price = prices[index];
    const purse = player.inventory.findIndex(gameId(COINS));
    const coins = player.inventory.items[purse]?.amount ?? 0;
    const count = Math.min(wanted, Math.floor(coins / price));
    if (count < 1) {
        if (tanning.paysFor) {
            player.sendMessage(`You haven't got enough coins to pay for ${tanning.paysFor}.`);
        }
        return;
    }
    const left = coins - count * price;
    player.inventory.set(purse, left > 0 ? { itemId: gameId(COINS), amount: left } : null);
    for (const slot of player.inventory.findAll(hide).slice(0, count)) {
        player.inventory.set(slot, { itemId: gameId(tanning.leather), amount: 1 });
    }
    player.sendMessage(count === 1 ? `The tanner tans your ${hideName}.` : `The tanner tans ${count} ${hideName}s for you.`);
    if (count < wanted && tanning.paysFor) {
        player.sendMessage(`You haven't got enough coins to pay for more ${tanning.paysFor}.`);
    }
};
