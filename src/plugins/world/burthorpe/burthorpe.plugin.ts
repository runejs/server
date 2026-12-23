import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/**
 * Burthorpe's ways out of the ordinary: down from the castle to the games room and up again, and the hermit's cave to the west.
 * The other stairs are with theirs (staircases.ts), Tenzing's gate and stile with the gates and the stiles, and the Rogues' Den
 * with its safes (rogues-den.plugin.ts).
 */

/** The stairs between the castle and the games room land one of six tiles, at random (Lost City 377, stairs.rs2). */
const GAMES_ROOM = new Position(2206, 4933, 1);
const CASTLE = new Position(2899, 3564, 0);
const landAbout = (player: Player, { x, y, level }: Position): void => {
    player.teleport(new Position(x + randomBetween(-1, 1), y + randomBetween(0, 1), level));
};

const IN_THE_CAVE = new Position(2269, 4752, 0);
const BEFORE_THE_CAVE = new Position(2858, 3577, 0);

const hook = (id: number, options: string, handler: (action: ObjectInteractionAction) => unknown, more = {}) => ({
    type: 'object_interaction',
    objectIds: `rs:object/${id}`,
    options,
    walkTo: true,
    handler,
    ...more,
});

export default {
    pluginId: 'rs:burthorpe',
    hooks: [
        // A tick after the player gets there, each of them, as recorded (cap3252 t4995 and t5018)
        hook(4624, 'climb-down', ({ player }) => landAbout(player, GAMES_ROOM)),
        hook(4627, 'climb-up', ({ player }) => landAbout(player, CASTLE)),
        // Two ticks after the player gets there, in and out, as recorded (cap3252 t5383 and t5606)
        hook(3735, 'enter', ({ player }) => player.teleport(IN_THE_CAVE), { scriptArriveDelay: true }),
        hook(3736, 'exit', ({ player }) => player.teleport(BEFORE_THE_CAVE), { scriptArriveDelay: true }),
    ],
};
