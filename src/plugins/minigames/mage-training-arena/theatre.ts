import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Arena, openArena } from '@engine/world/arena';
import type { WorldItem } from '@engine/world/items/world-item';
import { oneFloor } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { Grab } from '@plugins/skills/magic/telegrab-rules';
import { MAZES, type Maze, SQUARE, awayFrom, slideFrom, wayTo } from './mazes';
import { earn, keptOf, pointsOf } from './points';
import { ENTRANCE, type Room } from './rooms';

/**
 * The Telekinetic Theatre: a statue in one of ten mazes, which Telekinetic Grab sends towards whoever casts it until a wall stops it, and
 * which is a guardian again on the exit square (Jagex's manual, article 2334, 9 December 2006; OSRS recording 1757, 44 casts and five mazes).
 * In 2006 the statue is an item on the ground (the 435's 6888, "Observe" and "Reset"), each player's own.
 *
 * Everybody has their maze to themselves, and of the map no more than the one level it is on (recorded, all six): others lie above most of them, and
 * would be all that "Observe" shows.
 *
 * UNVERIFIED (MTA-5): how it went then, and what one saw of it: an item cannot glide, so it is gone as the spell reaches it and lies where it
 * stops. A film of 2006-07 of a maze being solved would settle it.
 */
export const STATUE = 'rs:guardian_statue';
export const GUARDIAN = 'rs:maze_guardian';

/**
 * The tiles it goes a tick, from its first: recorded, 44 of 44, but in a game whose statue is known to be quicker than 2006's, by how much
 * nobody says (the OSRS wiki: it "now moves faster" since 8 May 2024). The one place the pace is written.
 */
const TILES_A_TICK = 2;
const CYCLES_A_TICK = 30;

const PANEL = { widgetId: 198, points: 3, solved: 5 };
const SOUND = { stops: 'rs:sound/mta_move_statue', atGoal: 'rs:sound/mta_lock_statue', radius: 10 };

const POINTS_A_MAZE = 2;
const IN_A_ROW = 5;
const FOR_FIVE = { points: 8, experience: 1_000, runes: { itemId: 'rs:law_rune', amount: 10 } };

/** From above, and almost straight down: where the camera stands and looks, from the maze's corner, as "Observe" had it in the recording. */
const VIEW = { from: [5, 13, 2275], at: [5, 12, 200], speed: { base: 10, scale: 10 } } as const;
/**
 * UNVERIFIED (MTA-6): how far from the maze the view is one's own again: "a certain distance away from the perimeter" (2334), here as far as
 * the spell reaches, or as they stood when they asked for it: four of the mazes are entered from farther off. And that it is so as the maze
 * is solved. A film of 2006-07 with the view on would settle both.
 */
const VIEW_ENDS_BEYOND = 10;

interface Game {
    maze: Maze;
    statue: WorldItem | null;
    /** The spell is on its way, or the statue. */
    busy: boolean;
    /** Released, and waiting to be asked for the next. */
    guardian: Npc | null;
    observing: boolean;
}

const games = new Map<Player, Game>();
/** The private map of each who is in the theatre, the same from maze to maze. */
const maps = new Map<Player, Arena>();

const tile = ([x, y]: [number, number], { level }: Maze): Position => new Position(x, y, level);

const showPanel = (player: Player): void => {
    player.outgoingPackets.updateWidgetString(PANEL.widgetId, PANEL.points, `${pointsOf(player).telekinetic}`);
    player.outgoingPackets.updateWidgetString(PANEL.widgetId, PANEL.solved, `${keptOf(player).mazes ?? 0}`);
};

/** Lays the statue down for its player alone, which it stays: it cannot be traded. */
const lay = (player: Player, game: Game, at: Position): void => {
    game.statue = player.instance.spawnWorldItem(gameId(STATUE), at, { owner: player });
};

const takeUp = (game: Game): void => {
    game.statue?.instance.despawnWorldItem(game.statue);
    game.statue = null;
};

const ownView = (player: Player, game: Game): void => {
    if (game.observing) {
        game.observing = false;
        player.camera.reset();
    }
};

const putAway = (player: Player): void => {
    const game = games.get(player);
    if (!game) {
        return;
    }
    games.delete(player);
    takeUp(game);
    ownView(player, game);
    game.guardian?.despawn();
};

/** Another maze than the last: "you will be presented with a different maze" (2334). */
const nextMaze = (player: Player): Maze => {
    const kept = keptOf(player);
    const others = MAZES.map((_, index) => index).filter(index => index !== kept.lastMaze);
    kept.lastMaze = others[randomBetween(0, others.length - 1)];
    return MAZES[kept.lastMaze];
};

/** Has the player in a private map with this maze and nothing else. */
const takeTo = (player: Player, maze: Maze): void => {
    const arrive = tile(maze.arrive, maze);
    let map = maps.get(player);
    if (map) {
        player.teleport(arrive, true, true);
    } else {
        map = openArena(player, { around: arrive, within: SQUARE, returnTo: ENTRANCE });
        maps.set(player, map);
        keptOf(player).inMaze = true;
        map.onClose(reason => {
            maps.delete(player);
            putAway(player);
            if (reason !== 'logout') {
                delete keptOf(player).inMaze;
            }
        });
    }
    map.instance.cutOut = oneFloor(maze.cut, maze.level);
};

/** Brings the player to a maze they have not just had, the statue where it begins. */
export const bringToMaze = (player: Player): void => {
    putAway(player);
    const maze = nextMaze(player);
    const game: Game = { maze, statue: null, busy: false, guardian: null, observing: false };
    games.set(player, game);
    takeTo(player, maze);
    lay(player, game, tile(maze.statue, maze));
    player.interfaceState.openScreenOverlayWidget(PANEL.widgetId);
    showPanel(player);
};

/** The maze is done: its points, and the bonus with every fifth in a row. */
const solved = async (player: Player, game: Game, at: Position): Promise<void> => {
    const kept = keptOf(player);
    kept.mazes = (kept.mazes ?? 0) + 1;
    // What a full hat has no room for is not received
    const received = earn(player, 'telekinetic', POINTS_A_MAZE);
    player.sendMessage(`Congratulations! You have received ${received} Telekinetic Pizazz Points!`);
    if (kept.mazes >= IN_A_ROW) {
        const { points, experience, runes } = FOR_FIVE;
        kept.mazes = 0;
        const bonus = earn(player, 'telekinetic', points);
        player.skills.addExp('magic', experience);
        giveOrDrop(player, { itemId: gameId(runes.itemId), amount: runes.amount });
        // One line in the recordings: more than the chatbox of 2006 is wide
        player.sendMessage([
            `Congratulations on solving five mazes in a row, have ${bonus} bonus points,`,
            `${runes.amount} law runes and extra magic XP!`,
        ]);
    }
    showPanel(player);
    ownView(player, game);
    const guardian = await activeWorld.spawnNpc(GUARDIAN, at, 'SOUTH', 0, player.instance, { respawn: false });
    if (games.get(player) === game) {
        game.guardian = guardian;
    } else {
        guardian.despawn();
    }
};

/**
 * The spell cast on the statue. Its experience comes with the cast, and it is heard at the statue in the tick before it moves (recorded).
 *
 * UNVERIFIED (MTA-7): that the spell is cast, and paid for, from a corner too, or where a wall is next to the statue: "you will still be getting
 * magic experience for moving the statue incorrectly", says the guardian, and no cast like it is recorded. One would settle it.
 */
export const grabStatue = (player: Player, item: WorldItem, grab: Grab): boolean => {
    const game = games.get(player);
    if (item.itemId !== gameId(STATUE)) {
        return false;
    }
    if (game && game.statue === item && !game.busy) {
        void send(player, game, item.position, grab);
    }
    return true;
};

const send = async (player: Player, game: Game, from: Position, grab: Grab): Promise<void> => {
    game.busy = true;
    const way = wayTo(game.maze, player.position);
    const cycles = grab.cast(cycles => Math.floor(cycles / CYCLES_A_TICK));
    player.skills.addExp('magic', grab.experience);
    const to = way ? slideFrom(from, way, (one, next) => player.pathfinding.canMoveTo(one, next)) : from;
    const tiles = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));

    await schedule(Math.ceil(cycles / CYCLES_A_TICK));
    if (games.get(player) !== game) {
        return;
    }
    if (tiles === 0) {
        game.busy = false;
        return;
    }
    takeUp(game);
    await schedule(Math.ceil(tiles / TILES_A_TICK));
    if (games.get(player) !== game) {
        return;
    }
    game.busy = false;
    const { instanceId } = player.instance;
    activeWorld.playLocationSound(to, instanceId, SOUND.stops, 1, SOUND.radius, SOUND.radius);
    if (to.equalsIgnoreLevel(tile(game.maze.goal, game.maze))) {
        activeWorld.playLocationSound(to, instanceId, SOUND.atGoal, 1, SOUND.radius, SOUND.radius);
        await solved(player, game, to);
    } else {
        lay(player, game, to);
    }
};

/** Puts the statue back where it began, the count of mazes left as it is. */
export const resetStatue = (player: Player, item: WorldItem): void => {
    const game = games.get(player);
    if (game?.statue === item && !game.busy) {
        takeUp(game);
        lay(player, game, tile(game.maze.statue, game.maze));
    }
};

/** To the view from above, or back to one's own: "selecting this option again will return the camera back to your control" (2334). */
export const observe = async (player: Player, item: WorldItem): Promise<void> => {
    const game = games.get(player);
    if (!game || game.statue !== item) {
        return;
    }
    if (game.observing) {
        ownView(player, game);
        return;
    }
    game.observing = true;
    const endsBeyond = Math.max(VIEW_ENDS_BEYOND, awayFrom(game.maze, player.position));
    const [x, y] = game.maze.corner;
    player.camera.moveTo({ x: x + VIEW.from[0], y: y + VIEW.from[1], height: VIEW.from[2] }, VIEW.speed);
    player.camera.lookAt({ x: x + VIEW.at[0], y: y + VIEW.at[1], height: VIEW.at[2] }, VIEW.speed);
    while (game.observing) {
        await schedule(1);
        if (games.get(player) === game && awayFrom(game.maze, player.position) > endsBeyond) {
            ownView(player, game);
        }
    }
};

export const THEATRE: Room = {
    kind: 'telekinetic',
    name: 'Telekinetic Theatre',
    portal: 'rs:object/10778',
    level: 33,
    areas: [SQUARE],
    out: new Position(3363, 3316, 0),
    leaves: [],
    begin: bringToMaze,
    showPoints: showPanel,
    has: player => games.has(player),
    wasIn: player => {
        const { inMaze = false } = keptOf(player);
        delete keptOf(player).inMaze;
        return inMaze;
    },
    end: player => {
        putAway(player);
        player.interfaceState.closeScreenOverlayWidget(PANEL.widgetId);
    },
};
