import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isFree } from '@plugins/combat/core/squares';
import type { Home } from './home';

/**
 * Where a jester or a fairy stands who comes out of their box: any free tile up to three from its corner, in the room (OSRS, rsprox 75, 2742, 2743 and 2745: 22
 * times, one of them through a doorway). Never behind the wall the box stands against.
 */
const REACH = 3;

export const besideOf = (player: Player, home: Home, { x, y, level }: { x: number; y: number; level: number }, reach = REACH): Position => {
    const room = home.roomOf({ x, y, level });
    const across = 2 * reach + 1;
    const free = Array.from(
        { length: across ** 2 },
        (_, i) => new Position(x - reach + (i % across), y - reach + Math.floor(i / across), level),
    ).filter(tile => home.roomOf(tile) === room && isFree(player, tile));
    return free.length ? free[randomBetween(0, free.length - 1)] : player.position.copy();
};
