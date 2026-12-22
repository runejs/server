import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { Glide, glide, onObstacle, tick } from '../skills/agility/obstacles';

/**
 * The broken fence into the lumber yard north-east of Varrock, climbed over between its own tile and the one south of it (Lost
 * City 377's gertrudefence, quest_fluffs.rs2), one player at a time.
 */
// UNVERIFIED (CW-30): the look and pace are Lost City 377's. OSRS records another (cap1757 t8303: 882, over 104 client cycles and
// two tiles), but at a fence it has moved three tiles east. A video of 2006 would settle which this one had.
const FENCE = 'rs:object/2618';
const STEP_OVER = 839;
const OVER_CYCLES = 60;
/** How long the fence is taken from the start of a climb. */
const TAKEN_TICKS = 3;

/** The instances where somebody is on the fence. */
const taken = new Set<string>();

const climbOver = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        const northward = player.position.y < object.y;
        const north = new Position(object.x, object.y, object.level);
        const south = new Position(object.x, object.y - 1, object.level);
        player.teleport(northward ? south : north);
        await tick();
        const { instanceId } = player.instance;
        if (taken.has(instanceId)) {
            player.sendMessage('The fence is being climbed by someone else.');
            return;
        }
        taken.add(instanceId);
        void schedule(TAKEN_TICKS).then(() => taken.delete(instanceId));
        await glide(player, STEP_OVER, 0, northward ? north : south, 0, OVER_CYCLES, northward ? Glide.NORTH : Glide.SOUTH, 2);
    });

export default {
    pluginId: 'rs:lumber_yard_fence',
    hooks: [{ type: 'object_interaction', objectIds: FENCE, options: 'climb-over', walkTo: true, handler: climbOver }],
};
