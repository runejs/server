import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';

/**
 * The ladders of the Lava Maze in the Wilderness, down to its dungeon and up again: the one in the hut to the west leads to the King
 * Black Dragon's lever, the one in the middle of the maze to the dungeon's west. Lost City 377 (ladders.rs2 and lava_maze.rs2) moves
 * the player at once, without a reach or a word; the way down in the hut waits the arrive delay, the others do not. The Shortest
 * Path data has the same four landings.
 */
const LANDINGS: Record<string, [x: number, y: number]> = {
    'rs:object/1765': [3069, 10255],
    'rs:object/1766': [3016, 3849],
    'rs:object/1767': [3016, 10249],
    'rs:object/1768': [3070, 3856],
};
const ARRIVE_DELAYED = 'rs:object/1765';

const climbTo =
    ([x, y]: [x: number, y: number]): objectInteractionActionHandler =>
    ({ player }) =>
        player.teleport(new Position(x, y, 0));

const plugin: ContentPlugin = {
    pluginId: 'rs:lava_maze_ladders',
    hooks: Object.entries(LANDINGS).map(([ladder, landing]) => ({
        type: 'object_interaction',
        objectIds: ladder,
        options: ['climb-up', 'climb-down'],
        walkTo: true,
        scriptArriveDelay: ladder === ARRIVE_DELAYED,
        handler: climbTo(landing),
    })),
};

export default plugin;
