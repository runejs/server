import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import { type LeverPull, pullLever } from '@plugins/objects/levers/lever-teleport';

/**
 * The Mage Arena's levers. The 435 map has the later entrance OSRS kept, not 2004scape's barrier and cellar ladder:
 * a lever in the webbed house north-west of the arena down to the cave under it and one back up, and a pair over
 * the arena's wall. Timed and worded from live OSRS recordings (research/MAGE-ARENA.md): the cave levers pull with
 * 2140 `macro_lever_switch_down` and sound 2400 a tick later, the wall levers with 2710 and their own 2711 and no
 * lever sound; each sends the player as the normal teleport does.
 */
const CAVE_PULL = { animation: 2140, soundAt: 1, castAt: 2, arriveAt: 5 };
const WALL_PULL = { animation: 2710, leverAnimation: 2711, castAt: 1, arriveAt: 4 };

const LEVERS: Record<number, LeverPull> = {
    // magearena_lever_to_cellar, in the house
    5959: { ...CAVE_PULL, destination: new Position(2539, 4712, 0), arrival: "... and teleport into the mage's cave." },
    // magearena_lever_from_cellar, in the cave
    5960: { ...CAVE_PULL, destination: new Position(3090, 3956, 0), arrival: "... and teleport out of the mage's cave." },
    // magearena_lever_in, outside the wall
    9706: { ...WALL_PULL, destination: new Position(3105, 3951, 0), arrival: '... and get teleported into the arena!' },
    // magearena_lever_out, inside it
    9707: { ...WALL_PULL, destination: new Position(3105, 3956, 0), arrival: '... and get teleported out of the arena!' },
};

const pull: objectInteractionActionHandler = ({ player, object }) => {
    const lever = LEVERS[object.objectId];
    if (lever) {
        void pullLever(player, object, lever);
    }
};

export default {
    pluginId: 'rs:mage_arena_levers',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: Object.keys(LEVERS).map(Number),
            options: 'pull',
            walkTo: true,
            scriptArriveDelay: true,
            handler: pull,
        },
    ],
};
