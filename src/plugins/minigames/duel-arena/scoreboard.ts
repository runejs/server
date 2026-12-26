import type { Player } from '@engine/world/actor/player/player';
import { readWorldFile, writeWorldFile } from '@plugins/world/world-file';
import { logger } from '@runejs/common';

/** The scoreboard by the way in: "Last fifty duels on this server" (interface 108 of the 435), the last one first. */
const SCOREBOARD = 108;
/** Its fifty lines from the top; the first two are out of the order. */
const LINES = [93, 88, ...Array.from({ length: 48 }, (_, line) => 94 + line)];
const FILE = 'duel-scoreboard.json';

/** A duel as the board has it, in the words the cache's own lines have. */
export const lineOf = (winner: Player, loser: Player): string =>
    `${winner.displayName} (${winner.skills.getCombatLevel()}) beat ${loser.displayName} (${loser.skills.getCombatLevel()})`;

export const putOnBoard = (winner: Player, loser: Player): void => {
    try {
        writeWorldFile(FILE, [lineOf(winner, loser), ...readWorldFile<string[]>(FILE, [])].slice(0, LINES.length));
    } catch (error) {
        logger.error('The duel could not be put on the scoreboard.');
        logger.error(error);
    }
};

export const showBoard = (player: Player): void => {
    const duels = readWorldFile<string[]>(FILE, []);
    LINES.forEach((line, place) => player.outgoingPackets.updateWidgetString(SCOREBOARD, line, duels[place] ?? ''));
    player.interfaceState.openWidget(SCOREBOARD, { slot: 'screen' });
};
