import { objectNumber } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import type { LandscapeObject } from '@runejs/filestore';
import { type LeverPull, pullLever } from './lever-teleport';

/**
 * The lever in the house by West Ardougne's gate and its partner in the Deserted Keep, deep in the Wilderness, as
 * 2004scape's `wilderness_lever.rs2` has them: the lever goes down for 7 ticks, "You pull the lever..." two ticks
 * later, then the normal teleport. The first pull into the Wilderness warns, and a player may ask not to be warned
 * again. 2004scape pulls with 834 `human_leverdown` and says OSRS uses later sequences; the 435 cache has OSRS's
 * lever pull 2140, which the Mage Arena's levers use in live recordings, so these use it too.
 */
const IN_LEVER = 'rs:object/1814';
const OUT_LEVER = 'rs:object/1815';
// hauntedleverdown, for Lost City's 7 ticks
// UNVERIFIED (CW-58): OSRS shows Edgeville's lever, not one of these two, down for four (19 pulls). A recording of one of these
// would settle it.
const LEVER_DOWN = { objectId: 161, ticks: standsFor(7) };
export const PULL = { animation: 2140, pulledDown: LEVER_DOWN, soundAt: 0, messageAt: 2, castAt: 3, arriveAt: 6 };
const WARNING_OFF = 'wildernessLeverWarningOff';

const INTO_WILDERNESS: LeverPull = { ...PULL, destination: new Position(3154, 3924, 0), arrival: '...And teleport into the wilderness.' };
const OUT_OF_WILDERNESS: LeverPull = {
    ...PULL,
    destination: new Position(2562, 3311, 0),
    arrival: '...And teleport out of the wilderness.',
};

/**
 * The warning before the first pull into the Wilderness: true when the player goes ahead.
 */
const braveEnough = async (player: Player): Promise<boolean> => {
    if (player.savedMetadata[WARNING_OFF] === true) {
        return true;
    }
    let goAhead = false;
    await dialogue(
        [player],
        [
            text => 'Warning! Pulling the lever will teleport you deep into the wilderness.',
            // The question over the menu: Lost City 377, and OSRS at Edgeville's lever (1444 t137, 3275 t27094)
            options =>
                titled('Are you sure you wish to pull it?', [
                    "Yes I'm brave.",
                    [execute(() => (goAhead = true))],
                    'Eep! The wilderness... No thank you.',
                    [execute(() => (goAhead = false))],
                    "Yes please, don't show this message again.",
                    [
                        execute(() => {
                            player.savedMetadata[WARNING_OFF] = true;
                            goAhead = true;
                        }),
                    ],
                ]),
        ],
    );
    return goAhead;
};

const pullIn = async (player: Player, lever: LandscapeObject): Promise<void> => {
    if (await braveEnough(player)) {
        player.interfaceState.closeAllSlots();
        await pullLever(player, lever, INTO_WILDERNESS);
    }
};

const pull: objectInteractionActionHandler = ({ player, object }) => {
    if (object.objectId === objectNumber(IN_LEVER)) {
        void pullIn(player, object);
    } else {
        void pullLever(player, object, OUT_OF_WILDERNESS);
    }
};

export default {
    pluginId: 'rs:wilderness_levers',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [IN_LEVER, OUT_LEVER],
            options: 'pull',
            walkTo: true,
            scriptArriveDelay: true,
            handler: pull,
        },
    ],
};
