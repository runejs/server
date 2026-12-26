import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { isDying } from '@plugins/combat/core/combat-state';
import { online } from '@plugins/player/trade/trade';
import type { Subscription } from 'rxjs';
import { ALL_GAMES, type BoardGame, type GameKey, TIMES, inGamesRoom } from './games';
import { rankOf } from './ranks';

/**
 * One player challenges another in the Games Room: which game, the time for a move, the rune, ranked or not; and the other takes it up. The order of
 * it, the refusals and the varbits are Lost City 377's (general/scripts/boardgames.rs2, playerchallenge.rs2). The line in the other's chatbox is on
 * film: "... wants a ranked game of Runelink, 30 seconds per move." (0FaoNp8lXK8, 25 October 2007).
 */
const SELECT = {
    widgetId: 31,
    select: [67, 68],
    ranks: [80, 81, 86, 89],
    buttons: { 76: 0, 78: 0, 77: 1, 79: 1, 84: 2, 85: 2, 87: 3, 88: 3 } as Record<number, number>,
};
/** What the select window ticks its game by. */
const SELECTED_VARP = 261;
/** Alike in the options window of every game. */
const Option = {
    TIMES: { 80: 0, 83: 0, 76: 1, 75: 1, 78: 2, 81: 2, 79: 3, 82: 3 } as Record<number, number>,
    /** Fire, water, earth, air, mind, body, nature, chaos, law, cosmic, blood and soul, 1 to 12. */
    PIECES: Object.fromEntries(
        [86, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110].flatMap((circle, at) => [
            [circle, at + 1],
            // The runes beside the circles, 87 and then 89 on
            [at === 0 ? 87 : 88 + at, at + 1],
        ]),
    ) as Record<number, number>,
    RANKED: [111, 112],
    CHALLENGE: [67, 68],
};
const Varbit = { TIME: 49, PIECE: 50, RANKED: 68 };

export const SELECT_WINDOW = SELECT.widgetId;
export const SELECT_BUTTONS = [...SELECT.select, ...Object.keys(SELECT.buttons).map(Number)];
export const OPTION_WINDOWS = ALL_GAMES.map(({ options }) => options);
export const OPTION_BUTTONS = [
    ...Object.keys(Option.TIMES).map(Number),
    ...Object.keys(Option.PIECES).map(Number),
    ...Option.RANKED,
    ...Option.CHALLENGE,
];

export interface Terms {
    game: BoardGame;
    /** The place of the time in {@link TIMES}. */
    time: number;
    ranked: boolean;
}

export interface Contestant {
    player: Player;
    piece: number;
}

/** Sets two down to a game: the one who asked, and the one who took it up. */
export type Begin = (terms: Terms, asker: Contestant, taker: Contestant) => void;
const begins = new Map<GameKey, Begin>();
/** Opens a game to be played. Those nobody has opened can be chosen, and nothing comes of it. */
export const setBoardGame = (key: GameKey, begin: Begin): void => void begins.set(key, begin);

/** Who is at a table, for whoever would ask them something else. */
const seated = new Set<(player: Player) => boolean>();
export const setSeatedRule = (rule: (player: Player) => boolean): void => void seated.add(rule);
const isSeated = (player: Player): boolean => [...seated].some(rule => rule(player));

interface Ask extends Terms {
    to: Player;
    piece: number;
    /** It has been sent, and can be taken up. */
    sent: boolean;
    /** The other's, that this one would take up. */
    answers: Ask | null;
    window: Subscription | null;
}

const asks = new WeakMap<Player, Ask>();

/** At first: 30 seconds, ranked, the fire rune. */
const AT_FIRST = { time: 1, ranked: true, piece: 1 };

const forget = (player: Player): void => {
    asks.get(player)?.window?.unsubscribe();
    asks.delete(player);
};
export const forgetChallenge = forget;

const busy = (player: Player): boolean => isSeated(player) || player.interfaceState.hasModalOpen() || player.lock.locked || isDying(player);

/** Opens a window of the challenge; closing it is thinking better of it. */
const open = (player: Player, ask: Ask, widgetId: number): void => {
    ask.window?.unsubscribe();
    player.interfaceState.openWidget(widgetId, { slot: 'screen' });
    ask.window = player.interfaceState.closed.subscribe(({ widget }) => {
        if (widget?.widgetId === widgetId && asks.get(player) === ask) {
            forget(player);
        }
    });
};

const show = (player: Player, { time, piece, ranked }: Ask): void => {
    setVarbit(player, Varbit.TIME, time);
    setVarbit(player, Varbit.PIECE, piece);
    setVarbit(player, Varbit.RANKED, ranked ? 1 : 0);
};

const openOptions = (player: Player, ask: Ask): void => {
    show(player, ask);
    open(player, ask, ask.game.options);
};

/** "Challenge" on a player, or taking up theirs from the chatbox: the same click. */
export const challenge = (player: Player, other: Player): void => {
    // Somewhere else it is another place's challenge: the Duel Arena's
    if (!inGamesRoom(player.position) || isSeated(player)) {
        return;
    }
    if (busy(other)) {
        // On film: YkJQDvB14-U, at 0:26, by way of Lost City 377
        player.sendMessage('Other player is busy at the moment.');
        return;
    }
    if (!inGamesRoom(other.position)) {
        player.sendMessage("You can't do that here.");
        return;
    }
    forget(player);
    const theirs = asks.get(other);
    if (theirs?.sent && theirs.to === player) {
        const { game, time, ranked } = theirs;
        const ask: Ask = { game, time, ranked, to: other, piece: theirs.piece === 1 ? 2 : 1, sent: false, answers: theirs, window: null };
        asks.set(player, ask);
        openOptions(player, ask);
        return;
    }
    const ask: Ask = { ...AT_FIRST, game: ALL_GAMES[0], to: other, sent: false, answers: null, window: null };
    asks.set(player, ask);
    player.outgoingPackets.updateClientConfig(SELECTED_VARP, ask.game.place);
    ALL_GAMES.forEach((game, at) =>
        player.outgoingPackets.updateWidgetString(SELECT.widgetId, SELECT.ranks[at], `${rankOf(player, game)} vs ${rankOf(other, game)}`),
    );
    open(player, ask, SELECT.widgetId);
};

/** A click in the "Select Game" window. */
export const select = (player: Player, button: number): void => {
    const ask = asks.get(player);
    if (!ask || ask.answers || ask.sent) {
        return;
    }
    const place = SELECT.buttons[button];
    if (place !== undefined) {
        ask.game = ALL_GAMES[place];
        player.outgoingPackets.updateClientConfig(SELECTED_VARP, place);
    } else if (!begins.has(ask.game.key)) {
        // Runesquares and Runeversi, for which no script of the time is known: as with every click that nothing answers
        player.sendMessage(NOTHING_INTERESTING);
    } else {
        openOptions(player, ask);
    }
};

/** Whether the one asked is still there to answer; says so and ends it when not. */
const isStillThere = (player: Player, { to }: Ask): boolean => {
    if (online(to)) {
        return true;
    }
    player.sendMessage('That player is no longer available.');
    player.interfaceState.closeAllSlots();
    forget(player);
    return false;
};

const send = (player: Player, ask: Ask): void => {
    const { to, game, time, ranked, answers } = ask;
    ask.window?.unsubscribe();
    player.interfaceState.closeAllSlots();
    const refusal = busy(to)
        ? 'Other player is busy at the moment.'
        : !inGamesRoom(to.position)
          ? 'Other player has left the area.'
          : // They have asked for something else since, or left the place and come back
            answers && asks.get(to) !== answers
            ? 'That player is no longer available.'
            : null;
    if (refusal) {
        forget(player);
        player.sendMessage(refusal);
        return;
    }
    if (!answers) {
        ask.sent = true;
        player.sendMessage('Sending challenge...');
        const wants = ranked ? `(${rankOf(player, game)}) wants a ranked game` : 'wants an unranked game';
        to.sendMessage(`${player.displayName}:${wants} of ${game.name}, ${TIMES[time].said} per move.:chalreq:`);
        return;
    }
    forget(player);
    forget(to);
    begins.get(game.key)!({ game, time, ranked }, { player: to, piece: answers.piece }, { player, piece: ask.piece });
};

/** A click in the options window of a game. One who takes up a challenge may only choose their rune, and not the other's. */
export const setOption = (player: Player, widgetId: number, button: number): void => {
    const ask = asks.get(player);
    if (!ask || ask.sent || ask.game.options !== widgetId || !isStillThere(player, ask)) {
        return;
    }
    const time = Option.TIMES[button];
    const piece = Option.PIECES[button];
    if (Option.CHALLENGE.includes(button)) {
        send(player, ask);
        return;
    }
    if (time !== undefined) {
        if (ask.answers) {
            player.sendMessage('You can not change the time per move when accepting a challenge.');
        } else {
            ask.time = time;
        }
    } else if (piece !== undefined) {
        if (ask.answers?.piece === piece) {
            player.sendMessage('Your opponent is using this piece, please choose another.');
        } else {
            ask.piece = piece;
        }
    } else if (Option.RANKED.includes(button)) {
        if (ask.answers) {
            player.sendMessage('You can not change the ranked option when accepting a challenge.');
        } else {
            ask.ranked = !ask.ranked;
        }
    }
    show(player, ask);
};
