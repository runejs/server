import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { waitsThere } from '@plugins/quests/waits-there';
import { COINS, haroldIsDrunk, haroldsMoney, owesPlayer, setHaroldsMoney } from './stages';

/**
 * The game of dice at Harold's table, window 99 (`death_dice` in Old School's list): two dice each, the higher sum wins, and he wins a tie. Drunk he
 * can't count, and loses always. death_harold.rs2.
 *
 * UNVERIFIED (CB-106): every tick, sound and jingle of it (the jingles by Jagex's names, dice_win and dice_lose), and the pile of coins for each
 * stake. That whoever shuts the window once he has thrown loses their stake is what he says himself; Lost City's own script forgets the stake
 * before it takes it. A film of 2005 to 2007 of a game would settle them.
 */
export const TABLE = 99;
export const ROLL = 28;
export const CONTINUE = 30;
const HAROLDS_DICE = [2, 1];
const PLAYERS_DICE = [3, 4];
const LAYERS = { roll: 27, continue: 29 };
const PLAYERS_NAME = 6;
const STAKES = [31, 32];
const LINE = 33;
/** What lies on the table, a pile for each of them. */
const PILES = [261, 262];
const AT_REST = 1149;
/** The die that falls on one; on two the next, and so on. */
const FALLS_ON_ONE = 1150;
const SHAKE = 'rs:sound/dice_shake';
/** p_delay(2) */
const BETWEEN = 2;

/** From how much on each pile lies there: one to four coins, then heaps of 5, 25, 100, 250 and 1,000. */
const HEAPS = [1, 2, 3, 4, 5, 25, 100, 250, 1000];
export const pileOf = (stake: number): number => HEAPS.filter(least => stake >= least).length;

export type Outcome = 'won' | 'lost' | 'brokeHim' | 'shortOfCoins';

const waitingFor = new WeakMap<Player, (button: number) => void>();
export const clicksAtTable: buttonActionHandler = ({ player, buttonId }) => waitingFor.get(player)?.(buttonId);
/** The window's Continue is of the kind a talk box has, which the client sends otherwise than a button. */
export const goesOnAtTable: widgetInteractionActionHandler = ({ player, childId }) => waitingFor.get(player)?.(childId);

/** Until the player clicks the button, or the window goes: whether they clicked. */
const clicks = (player: Player, button: number): Promise<boolean> =>
    new Promise(resolve => {
        const done = (clicked: boolean): void => {
            waitingFor.delete(player);
            closed.unsubscribe();
            resolve(clicked);
        };
        const closed = player.interfaceState.closed.subscribe(({ widget }) => {
            if (widget.widgetId === TABLE) {
                done(false);
            }
        });
        waitingFor.set(player, clicked => {
            if (clicked === button) {
                done(true);
            }
        });
        if (!sitsThere(player)) {
            done(false);
        }
    });
const sitsThere = (player: Player): boolean => player.interfaceState.findWidget(TABLE) !== null;

const says = (player: Player, line: string): void => player.modifyWidget(TABLE, { childId: LINE, text: line });
const shows = (player: Player, layer: keyof typeof LAYERS, shown: boolean): void =>
    player.outgoingPackets.toggleWidgetVisibility(TABLE, LAYERS[layer], !shown);

const laysTable = (player: Player, stake: number): void => {
    const { outgoingPackets } = player;
    PILES.forEach(varp => outgoingPackets.updateClientConfig(varp, pileOf(stake)));
    says(player, 'Harold rolls...');
    [...HAROLDS_DICE, ...PLAYERS_DICE].forEach(die => outgoingPackets.playWidgetAnimation(TABLE, die, AT_REST));
    player.modifyWidget(TABLE, { childId: PLAYERS_NAME, text: player.displayName });
    STAKES.forEach(childId => player.modifyWidget(TABLE, { childId, text: `${stake}` }));
    shows(player, 'roll', false);
    shows(player, 'continue', false);
    player.interfaceState.openWidget(TABLE, { slot: 'screen', multi: false });
};

const throwsDie = (player: Player, die: number): number => {
    const eyes = randomBetween(1, 6);
    player.outgoingPackets.playWidgetAnimation(TABLE, die, FALLS_ON_ONE + eyes - 1);
    player.playSound(SHAKE);
    return eyes;
};

const coinsOf = (player: Player): number => player.inventory.amount(gameId(COINS));

/** Settles between them, and says who has it. */
const pays = (player: Player, stake: number, won: boolean): Outcome => {
    if (coinsOf(player) < stake) {
        return 'shortOfCoins';
    }
    const left = haroldsMoney(player) - stake;
    if (won && left < 0) {
        owesPlayer(player);
        return 'brokeHim';
    }
    if (won) {
        giveOrDrop(player, { itemId: gameId(COINS), amount: stake });
        setHaroldsMoney(player, left);
        player.sendMessage('Harold has given you your winnings!');
        return 'won';
    }
    const purse = player.inventory.findIndex(gameId(COINS));
    const { amount } = player.inventory.items[purse]!;
    if (amount === stake) {
        player.removeItem(purse);
    } else {
        player.inventory.set(purse, { itemId: gameId(COINS), amount: amount - stake });
    }
    setHaroldsMoney(player, haroldsMoney(player) + stake);
    player.sendMessage('You give Harold his winnings.');
    return 'lost';
};

/** A whole game for the stake. Whoever gets up, or leaves the world, after Harold has begun has lost it. */
export const plays = async (player: Player, stake: number): Promise<Outcome> => {
    let outcome: Outcome | undefined;
    const getsUp = evenIfTheyLeave(player, () => {
        outcome ??= pays(player, stake, false);
    });
    laysTable(player, stake);

    let [his, theirs] = [0, 0];
    for (const die of HAROLDS_DICE) {
        await waitsThere(player, BETWEEN);
        his += throwsDie(player, die);
    }
    const stays = (await waitsThere(player, BETWEEN)) && sitsThere(player);
    if (stays) {
        shows(player, 'roll', true);
        says(player, 'Your roll...');
    }
    if (!stays || !(await clicks(player, ROLL))) {
        getsUp();
        return outcome!;
    }

    shows(player, 'roll', false);
    theirs += throwsDie(player, PLAYERS_DICE[0]);
    await waitsThere(player, BETWEEN);
    theirs += throwsDie(player, PLAYERS_DICE[1]);
    await waitsThere(player, BETWEEN);
    outcome ??= pays(player, stake, haroldIsDrunk(player) || theirs > his);
    getsUp();
    // By the dice, whatever he makes of them drunk
    const wins = theirs > his;
    if (sitsThere(player)) {
        says(player, wins ? 'You win!' : 'You lose!');
        player.music.jingle(wins ? 'rs:dice_win' : 'rs:dice_lose');
        shows(player, 'continue', true);
        await clicks(player, CONTINUE);
        player.interfaceState.closeAllSlots();
    }
    return outcome;
};
