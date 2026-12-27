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

/** With a rope in the pack the click is as good as the rope used on it, without one it is refused (3199, t10382 and t8616). */
export const climbsDown: objectInteractionActionHandler = async ({ player }) => {
    if (player.inventory.has('rs:rope')) {
        await ropeOnCrevice({ player });
    } else {
        await dialogue([player], [text => 'That looks too steep to safely climb down with just your bare hands.']);
    }
};

const CLIMBS = 828;
export const climbsUp: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(CLIMBS);
    await player.delayManager.scriptDelay(0);
    player.sendMessage('You climb up the rope.');
    player.teleport(AT_THE_TOP.copy());
};

export const opensGeniesDoor: objectInteractionActionHandler = ({ player, object }) => passes(player, object, 'rs:sound/creakydoor_open');
