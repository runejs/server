import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';

/**
 * The two tunnels down to the Kalphite Hive and on to the Queen's chamber, as LC 377's kalphite_locs has them: a rope
 * used on a bare tunnel entrance is tied there (the entrance becomes its roped form for 200 ticks, the OSRS duration
 * LC names) and used up; a rope on a roped one gets "There's already a rope attached to this entrance." (a 2006
 * video); Climb-down on a roped entrance and Climb-up on the rope below move the player at once, no animation and no
 * arrive delay (a video LC cites).
 *
 * UNVERIFIED (CB-10): that the rope stays 200 ticks is Lost City 377's, credited to OSRS. A recording of one tied and
 * left would settle it.
 */
const ROPE = findItem('rs:rope')!.gameId;
const ROPE_STAYS_TICKS = standsFor(200);

interface Tunnel {
    bare: number;
    roped: number;
    exit: number;
    /** Where Climb-down lands. */
    below: Position;
    /** Where Climb-up on the rope below lands. */
    above: Position;
}

const TUNNELS: Tunnel[] = [
    // The desert east of the Shantay Pass down into the Hive
    { bare: 3827, roped: 3828, exit: 3829, below: new Position(3483, 9510, 2), above: new Position(3226, 3108, 0) },
    // The Hive down into the Queen's chamber
    { bare: 3830, roped: 3831, exit: 3832, below: new Position(3508, 9493, 0), above: new Position(3508, 9497, 2) },
];

const tieRope: itemOnObjectActionHandler = ({ player, object, item }) => {
    const tunnel = TUNNELS.find(each => each.bare === object.objectId);
    if (!tunnel || item.itemId !== ROPE) {
        return;
    }
    player.removeFirstItem(ROPE);
    void player.instance.replaceGameObject(tunnel.roped, object, ROPE_STAYS_TICKS);
};

const alreadyRoped: itemOnObjectActionHandler = ({ player }) => {
    player.sendMessage("There's already a rope attached to this entrance.");
};

const climbDown: objectInteractionActionHandler = ({ player, object }) => {
    const tunnel = TUNNELS.find(each => each.roped === object.objectId);
    if (tunnel) player.teleport(tunnel.below);
};

const climbUp: objectInteractionActionHandler = ({ player, object }) => {
    const tunnel = TUNNELS.find(each => each.exit === object.objectId);
    if (tunnel) player.teleport(tunnel.above);
};

const ids = (pick: (tunnel: Tunnel) => number) => TUNNELS.map(tunnel => `rs:object/${pick(tunnel)}`);

const plugin: ContentPlugin = {
    pluginId: 'rs:kalphite_tunnels',
    hooks: [
        { type: 'item_on_object', objectIds: ids(tunnel => tunnel.bare), itemIds: ROPE, walkTo: true, handler: tieRope },
        { type: 'item_on_object', objectIds: ids(tunnel => tunnel.roped), itemIds: ROPE, walkTo: true, handler: alreadyRoped },
        { type: 'object_interaction', objectIds: ids(tunnel => tunnel.roped), options: 'climb-down', walkTo: true, handler: climbDown },
        { type: 'object_interaction', objectIds: ids(tunnel => tunnel.exit), options: 'climb-up', walkTo: true, handler: climbUp },
    ],
};

export default plugin;
