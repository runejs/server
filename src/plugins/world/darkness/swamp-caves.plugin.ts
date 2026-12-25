import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { lightsOn } from '@plugins/items/light-sources';

/**
 * The hole in Lumbridge Swamp and the caves below it. The first time it wants a rope, tied for good, and from then on one climbs down
 * and up again: every line, tile and tick of it is recorded (OSRS, capture 75, from tick 11643), but for the line to one without a rope.
 *
 * One without a light is asked first whether they mean it, and one with a single lit candle is not (film, -kjkCmMh52k, 13 May 2007, 0:57).
 * What waits below without one is darkness.ts's.
 *
 * UNVERIFIED (CW-97): that it was so in 2006 already: nothing dated before that film has the question. An older film of one going down
 * without a light would settle it.
 */
const HOLE = 'rs:object/5947';
const CLIMBING_ROPE = 'rs:object/5946';
const ROPE = 'rs:rope';
const ROPE_TIED = 'ropeInSwampHole';
const BELOW = new Position(3167, 9573, 0);
const ABOVE = new Position(3168, 3172, 0);
const TIE = 827;
const CLIMB = 828;
const ROPE_THROWN = 1774;

const tieRope = async (player: Player): Promise<void> => {
    const slot = player.inventory.findIndex(gameId(ROPE));
    if (slot === -1 || player.savedMetadata[ROPE_TIED]) {
        return;
    }
    player.inventory.remove(slot);
    player.savedMetadata[ROPE_TIED] = true;
    player.playAnimation(TIE);
    player.playSound(ROPE_THROWN);
    await dialogue([player], [text => 'You tie the rope to the top of the hole and throw it down.']);
};

/** Whether they go: at once with a light, and without one only if they say so. */
const daresTheDark = async (player: Player): Promise<boolean> => {
    if (lightsOn(player).length > 0) {
        return true;
    }
    let dares = false;
    await dialogue(
        [player],
        [
            text => "The cave is very dark and you don't have a light source. Are you sure you want to go down?",
            options => ["I'm not scared of the dark!", [execute(() => (dares = true))], 'I am scared of the dark.', []],
        ],
    );
    return dares;
};

const climbDown: objectInteractionActionHandler = async ({ player }) => {
    if (player.savedMetadata[ROPE_TIED]) {
        if (!(await daresTheDark(player))) {
            return;
        }
        await player.delayManager.applyDelay(1);
        player.teleport(BELOW.copy());
        return;
    }
    if (!player.inventory.has(gameId(ROPE))) {
        // UNVERIFIED (CW-83): the line, 2009scape's. A recording, or a film before 2007, of one without a rope would settle it
        await dialogue([player], [text => 'There is a sheer drop below the hole. You will need a rope.']);
        return;
    }
    let ties = false;
    await dialogue(
        [player],
        [options => titled('Attach a rope to the top of the hole?', ['Yes.', [execute(() => (ties = true))], 'No.', []])],
    );
    if (ties) {
        await tieRope(player);
    }
};

const useRope: itemOnObjectActionHandler = ({ player }) => {
    if (player.savedMetadata[ROPE_TIED]) {
        // UNVERIFIED (CW-83): 2009scape's, too
        void dialogue([player], [text => 'There is already a rope tied to the entrance.']);
        return;
    }
    void tieRope(player);
};

const climbUp: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(CLIMB);
    await player.delayManager.applyDelay(1);
    player.teleport(ABOVE.copy());
};

const plugin: ContentPlugin = {
    pluginId: 'rs:swamp_caves',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: HOLE,
            options: 'climb-down',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbDown,
        },
        { type: 'item_on_object', objectIds: HOLE, itemIds: ROPE, walkTo: true, handler: useRope },
        {
            type: 'object_interaction',
            objectIds: CLIMBING_ROPE,
            options: 'climb',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbUp,
        },
    ],
};

export default plugin;
