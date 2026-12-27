import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';

/**
 * Sophanem's gate, which is the same object twice: both leaves swing out of the city for two ticks and whoever clicked goes through, with one sound (OSRS 331,
 * t1370, and 1857, t31686 and t31724).
 *
 * UNVERIFIED (PP-10): it lets everybody through only because Icthlarin's Little Helper is not built, which in 2006 one had to have begun. The day it is, the
 * unit beside this fails until the gate asks for it.
 */
const GATE = 'rs:object/6615';
const LEAF = 6615;
const OPEN_LEAF = 6616;

const throughGate: objectInteractionActionHandler = ({ player, object }) =>
    walkThroughDoubleDoor(
        player,
        object,
        { left: LEAF, right: LEAF, leftOpen: OPEN_LEAF, rightOpen: OPEN_LEAF },
        onDoorAxis(player, object),
        'rs:sound/grate_open',
    );

export default {
    pluginId: 'rs:sophanem',
    hooks: [{ type: 'object_interaction', objectIds: GATE, options: 'open', walkTo: true, handler: throughGate }],
} satisfies ContentPlugin;
