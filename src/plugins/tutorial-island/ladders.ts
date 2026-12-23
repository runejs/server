import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { wait } from './survival-tasks';

const CLIMB_UP = 828;
const CLIMB_DOWN = 827;
/** The caves lie this far north of the island on the map. */
const UNDERGROUND = 6400;

const climb = async (player: Player, animation: number, north: number): Promise<void> => {
    player.playAnimation(animation);
    await wait(player, 0);
    player.teleport(new Position(player.position.x, player.position.y + north, player.position.level));
};

/** Between the island and its caves, straight down and up (Lost City 377's climb_ladder). */
export const climbDown = (player: Player): Promise<void> => climb(player, CLIMB_DOWN, UNDERGROUND);
export const climbUp = (player: Player): Promise<void> => climb(player, CLIMB_UP, -UNDERGROUND);
