import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/**
 * Burthorpe's ways out of the ordinary: down from the castle to the games room and up again, the trapdoor to the Rogues' Den
 * behind the inn, and the hermit's cave to the west. The other stairs are with theirs (staircases.ts), Tenzing's gate and
 * stile with the gates and the stiles.
 */

/** The stairs between the castle and the games room land one of six tiles, at random (Lost City 377, stairs.rs2). */
const GAMES_ROOM = new Position(2206, 4933, 1);
const CASTLE = new Position(2899, 3564, 0);
const landAbout = (player: Player, { x, y, level }: Position): void => {
    player.teleport(new Position(x + randomBetween(-1, 1), y + randomBetween(0, 1), level));
};

const DEN = new Position(3061, 4985, 1);
const BEHIND_THE_INN = new Position(2906, 3537, 0);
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
        // A tick too, without a word or a reach, as recorded twice (cap3247 t1300, cap3131 t17378)
        hook(7257, 'enter', ({ player }) => player.teleport(DEN)),
        // UNVERIFIED (CW-49): the landing is OSRS's (Shortest Path), but how long the way out takes is that of the way in, and like
        // it says nothing, where Lost City 377 has "You walk through the passage...". A recording of a player leaving would settle it
        hook(7258, 'enter', ({ player }) => player.teleport(BEHIND_THE_INN)),
        // Two ticks after the player gets there, in and out, as recorded (cap3252 t5383 and t5606)
        hook(3735, 'enter', ({ player }) => player.teleport(IN_THE_CAVE), { scriptArriveDelay: true }),
        hook(3736, 'exit', ({ player }) => player.teleport(BEFORE_THE_CAVE), { scriptArriveDelay: true }),
    ],
};
