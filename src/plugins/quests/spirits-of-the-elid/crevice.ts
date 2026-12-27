import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { passes } from './doors';

/** The crevice west of Nardah, by a rope that is not used up, and up again: OSRS 1788, t5418 to t5434, and 3199, t8742. */
const AT_THE_BOTTOM = new Position(3374, 9305, 0);
const AT_THE_TOP = new Position(3375, 2904, 0);

export const ropeOnCrevice = async ({ player }: Pick<ItemOnObjectAction, 'player'>): Promise<void> => {
    // One is below as the box is clicked away
    if (await dialogue([player], [text => 'You climb down the rope.'])) {
        player.teleport(AT_THE_BOTTOM.copy());
    }
};

/** UNVERIFIED (SE-F): what "Climb-down" says to somebody without a rope; one without needs none since 2018. A film or recording of 2006-07 would settle it. */
export const climbsDown: objectInteractionActionHandler = async ({ player }) => {
    if (player.inventory.has('rs:rope')) {
        await ropeOnCrevice({ player });
    } else {
        player.sendMessage('You need a rope to climb down the crevice.');
    }
};

export const climbsUp: objectInteractionActionHandler = ({ player }) => {
    player.teleport(AT_THE_TOP.copy());
};

export const opensGeniesDoor: objectInteractionActionHandler = ({ player, object }) => passes(player, object, 'rs:sound/creakydoor_open');
