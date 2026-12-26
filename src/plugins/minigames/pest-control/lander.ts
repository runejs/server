import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';
import { serverConfig } from '@server/game/game-server';
import { at, inBox, lander } from './data';
import { PestControlGame } from './game';
import { pointsOf } from './points';

/** "The lander will leave after 5 minutes if 5 or more people are in the lander, or automatically when the lander is full (25 people)" (Jagex's guide). */
const DEPARTS_EVERY = 500;
const FEWEST_PLAYERS = 5;
export const MOST_PLAYERS = 25;
const TICKS_A_MINUTE = 100;
export const COMBAT_LEVEL = 40;

const WAITING = 407;
const Child = { DEPARTURE: 0, READY: 1, NEED: 2, POINTS: 3 };

/** Those on board in the order they came, and how often each has been left behind. */
const aboard = new Map<Player, { priority: number; offLogout: () => void; shown: string }>();
let departsIn = DEPARTS_EVERY;
let waits = false;

/** 2006's five, unless the server says otherwise: a small one would never sail. */
export const fewestPlayers = (): number => Math.max(1, serverConfig.pestControlMinimumPlayers ?? FEWEST_PLAYERS);

export const enoughAboard = (): boolean => aboard.size >= fewestPlayers();

const show = (player: Player): void => {
    const record = aboard.get(player)!;
    const minutes = Math.ceil(departsIn / TICKS_A_MINUTE);
    const texts: [number, string][] = [
        [Child.DEPARTURE, `Next Departure: ${minutes} min`],
        [Child.READY, `Players Ready: ${aboard.size}`],
        [Child.NEED, `(Need ${fewestPlayers()} to ${MOST_PLAYERS} players)`],
        [Child.POINTS, `Points: ${pointsOf(player)}`],
    ];
    const shown = JSON.stringify(texts);
    if (shown !== record.shown) {
        record.shown = shown;
        texts.forEach(([childId, text]) => player.modifyWidget(WAITING, { childId, text }));
    }
};

const goesAshore = (player: Player): void => {
    aboard.get(player)?.offLogout();
    aboard.delete(player);
    player.interfaceState.closeScreenOverlayWidget(WAITING);
};

/** Who sails: those left behind most often first, then as they came. */
export const whoSails = <T>(waiting: { who: T; priority: number }[]): T[] =>
    waiting
        .map((each, order) => ({ ...each, order }))
        .sort((one, other) => other.priority - one.priority || one.order - other.order)
        .slice(0, MOST_PLAYERS)
        .map(({ who }) => who);

const sail = async (): Promise<void> => {
    const sailing = whoSails([...aboard].map(([who, { priority }]) => ({ who, priority })));
    sailing.forEach(goesAshore);
    for (const [player, record] of aboard) {
        record.priority++;
        player.sendMessage(`You have been given priority level ${record.priority} over other players in joining the next game.`);
    }
    await PestControlGame.start(sailing);
};

const wait = async (): Promise<void> => {
    departsIn = DEPARTS_EVERY;
    while (aboard.size > 0) {
        await activeWorld.ticks(1);
        [...aboard.keys()].filter(player => !inBox(player.position, lander.bounds)).forEach(goesAshore);
        departsIn--;
        if (aboard.size >= MOST_PLAYERS || (departsIn <= 0 && enoughAboard())) {
            departsIn = DEPARTS_EVERY;
            await sail();
        } else if (departsIn <= 0) {
            departsIn = DEPARTS_EVERY;
        }
        aboard.forEach((_, player) => show(player));
    }
};

/** One wait at a time, and another at once if somebody boards as the last one ends. */
const keepWaiting = async (): Promise<void> => {
    waits = true;
    while (aboard.size > 0) {
        try {
            await wait();
        } catch (error) {
            logger.error('The lander stopped taking players.');
            logger.error(error);
            await activeWorld.ticks(1);
        }
    }
    waits = false;
};

/** Over the gangplank into the lander (recorded, OSRS: cap4041 t69 to t71). */
export const board: objectInteractionActionHandler = async ({ player }) => {
    if (player.skills.getCombatLevel() < COMBAT_LEVEL) {
        // UNVERIFIED (PC-4): the words, which are ours; the level is Jagex's guide's. A film of somebody refused would settle them.
        player.sendMessage(`You need a combat level of ${COMBAT_LEVEL} or more to board this lander.`);
        return;
    }
    player.teleport(at(lander.inside));
    player.sendMessage('You board the lander.');
    aboard.set(player, { priority: 0, shown: '', offLogout: player.onLogout(() => disembark(player)) });
    player.interfaceState.openScreenOverlayWidget(WAITING);
    show(player);
    if (!waits) {
        void keepWaiting();
    }
};

const disembark = (player: Player): void => {
    goesAshore(player);
    player.teleport(at(lander.outside));
};

export const climbOut: objectInteractionActionHandler = ({ player }) => {
    disembark(player);
    player.sendMessage('You leave the lander.');
};
