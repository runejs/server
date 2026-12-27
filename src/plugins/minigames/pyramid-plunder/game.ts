import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { logger } from '@runejs/common';
import { TrueDoors } from './doors';
import { leavesGuards } from './guards';
import { rockWhile } from './rocking';
import { CHAMBERS, levelFor } from './rooms';
import { TombsTreasures } from './treasures';

/**
 * A game of Pyramid Plunder: one player's five minutes in the tomb, which they share with everybody who plunders at the time. What is theirs alone, which urns
 * are empty, which doors they have opened and how the time goes, is in the 435's own varbits, by which its objects and window 428 change. All of it is recorded
 * (OSRS 1857, 552, 549 and 1843), tick by tick.
 */
export const Varbit = {
    URNS: [2346, 2347, 2348, 2349, 2350, 2351, 2352, 2353, 2354, 2355, 2356, 2357, 2358, 2359, 2360],
    PUSHING: 2361,
    LID: 2362,
    CHEST: 2363,
    /** The number of the chamber, and one. */
    ENTERED: 2364,
    TRAP: 2365,
    DOORS: [2366, 2367, 2368, 2369],
    OUTER_DOORS: [2371, 2372, 2373, 2374],
    PLAYED_BEFORE: 2370,
    CLOCK: 2375,
    LEVEL: 2376,
    CHAMBER: 2377,
} as const;

const WINDOW = 428;
/** "The game lasts for five minutes" (Jagex's manual, 2701, 21 October 2006): the window's bar counts to 500. */
export const LASTS_TICKS = 500;
/** Where one stands whose time is up. */
export const OUTSIDE = new Position(3288, 2801, 0);
/** All of the tomb: the chambers below, and the mummy's and the empty ones above them. */
export const TOMB: Area = { x: 1920, y: 4416, w: 64, h: 64 };
/** The chambers alone, which have its lowest floor to themselves. */
export const CHAMBERS_FLOOR: Area = { ...TOMB, level: 0 };

interface Game {
    /** From none, the first. */
    chamber: number;
    ticks: number;
}
const games = new Map<Player, Game>();
export const doors = new TrueDoors();
export const treasures = new TombsTreasures();

export const isPlundering = (player: Player): boolean => games.has(player);
/** The chamber somebody plunders in. */
export const chamberIn = (player: Player): number | undefined => games.get(player)?.chamber;

/** Has them in a chamber, everything there as nobody has touched it. */
export const putIn = (player: Player, chamber: number): void => {
    const game = games.get(player);
    if (!game) {
        return;
    }
    leavesGuards(player);
    game.chamber = chamber;
    const [x, y] = CHAMBERS[chamber].arrive;
    player.teleport(new Position(x, y, 0));
    [...Varbit.URNS, Varbit.PUSHING, Varbit.LID, Varbit.CHEST, ...Varbit.DOORS].forEach(varbit => setVarbit(player, varbit, 0));
    setVarbit(player, Varbit.CHAMBER, chamber + 1);
    setVarbit(player, Varbit.LEVEL, levelFor(chamber));
    setVarbit(player, Varbit.ENTERED, chamber + 2);
    setVarbit(player, Varbit.TRAP, 1);
};

/** It is over for them, however it ends: the window goes, and whoever they had woken. */
export const isOver = (player: Player): void => {
    if (games.delete(player)) {
        player.interfaceState.closeScreenOverlayWidget(WINDOW);
        leavesGuards(player);
    }
};

/** The door they came in by is shut again, wherever they went from the tomb (recorded also of a teleport: 552, t5358). */
export const shutsBehind = (player: Player): void => {
    Varbit.OUTER_DOORS.forEach(varbit => setVarbit(player, varbit, 0));
};

/** Out of the tomb and in front of the pyramid. */
export const leavesTomb = (player: Player): void => {
    isOver(player);
    player.teleport(OUTSIDE.copy());
    shutsBehind(player);
};

/** What it says to those whose time is up, once they stand outside. */
const mummySaysSo = (player: Player): void => {
    void dialogue(
        [player, { npc: 'rs:guardian_mummy', key: 'mummy' }],
        [mummy => [Mood.neutral, "You've had your five minutes of plundering. Now be off with you!"]],
    );
};

/** One more every tick, through all chambers, until the time is up or they are gone. */
const runsOut = async (player: Player, game: Game): Promise<void> => {
    try {
        while (games.get(player) === game && !player.hasLeft) {
            await activeWorld.ticks(1);
            if (games.get(player) !== game || player.hasLeft) {
                break;
            }
            setVarbit(player, Varbit.CLOCK, ++game.ticks);
            if (game.ticks < LASTS_TICKS) {
                continue;
            }
            player.sendMessage('Your time is up...');
            await activeWorld.ticks(1);
            if (games.get(player) === game && !player.hasLeft) {
                leavesTomb(player);
                mummySaysSo(player);
            }
        }
    } catch (error) {
        logger.error('Error in a game of Pyramid Plunder', error);
    } finally {
        if (games.get(player) === game) {
            isOver(player);
        }
    }
};

/** Whoever begins changes the true doors for everybody, and what lies behind the lids. */
export const begins = (player: Player): void => {
    if (games.has(player)) {
        return;
    }
    doors.begun();
    treasures.drawnAnew();
    const game: Game = { chamber: 0, ticks: 0 };
    games.set(player, game);
    setVarbit(player, Varbit.PLAYED_BEFORE, 1);
    setVarbit(player, Varbit.CLOCK, 0);
    putIn(player, 0);
    player.interfaceState.openScreenOverlayWidget(WINDOW);
    void runsOut(player, game);
    rockWhile(() => [...games.keys()]);
};
