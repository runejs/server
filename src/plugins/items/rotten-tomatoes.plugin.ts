import type { itemOnPlayerActionHandler } from '@engine/action/pipe/item-on-player.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import type { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { fliesTo } from '@plugins/random-events/core/tools';

/**
 * Rotten tomatoes, thrown at other players: sold by the pillories and the Duel Arena, or rotted in a compost bin to "use them on unsuspecting
 * players in the duel arena or pillory" (Jagex's manual, 1875, 2 November 2006). They land beside whoever they are meant for, and hurt nobody.
 *
 * The script is Lost City 377's (rotten_tomato.rs2). One thrown by a player in the street is recorded in OSRS (91), with the same flight, where it
 * is heard, and its splash on the ground.
 */
const TOMATO = 'rs:rotten_tomato';
const REACH = 10;
const EVERY_TICKS = 5;
const THROWS = 385;
const HELD = { id: 30, height: 96, delay: 0 };
const FLIES = 29;
const FLIGHT = { from: 40, to: 0, delay: 28, slope: 15, length: 18, offset: 32, step: 5 };
const SPLATS = 31;
const HEARD_FROM = 5;

const throwsAgain = new WeakMap<Player, number>();

const BESIDE_TRIES = 10;
/** One or two tiles from them, where they could walk straight to; at their feet when there is no such place. */
const besideThem = (other: Player): Position => {
    for (let tries = 0; tries < BESIDE_TRIES; tries++) {
        const tile = freeTileAround(other, other.position, 1, 2);
        if (tile && hasLineOfWalk(other.position, tile, other.instance)) {
            return tile;
        }
    }
    return other.position.copy();
};

const throwsAt = (player: Player, other: Player): void => {
    const now = player.tickQueue.currentTick;
    // Without a word
    if ((throwsAgain.get(player) ?? 0) > now || player.removeFirstItem(TOMATO) === -1) {
        return;
    }
    throwsAgain.set(player, now + EVERY_TICKS);
    const lands = besideThem(other);
    player.playAnimation(THROWS);
    player.playGraphics(HELD);
    const cycles = fliesTo(player, lands, FLIES, FLIGHT);
    const { instance } = player;
    instance.playGraphic(lands, SPLATS, 0, cycles);
    activeWorld.playLocationSound(player.position, instance.instanceId, 'rs:sound/thrown', 1, HEARD_FROM);
    activeWorld.playLocationSound(lands, instance.instanceId, 'rs:sound/apple_splat', 1, HEARD_FROM, HEARD_FROM, cycles);
};

const takesAim: itemOnPlayerActionHandler = ({ player, otherPlayer }) =>
    player.interact({
        target: { kind: 'actor', actor: otherPlayer },
        approachRange: REACH,
        arriveDelay: false,
        run: () => throwsAt(player, otherPlayer),
    });

export default {
    pluginId: 'rs:rotten_tomatoes',
    hooks: [{ type: 'item_on_player', itemIds: TOMATO, walkTo: false, handler: takesAim }],
} satisfies ContentPlugin;
