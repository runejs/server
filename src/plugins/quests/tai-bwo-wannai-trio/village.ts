import { PASS } from '@engine/action/hook/action-hook';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { mayPrayAtStatue } from './at-home';
import { isDone } from './stages';

/** The village's own: the sons' three houses, shut until the quest is done, and the statue Tinsay mends. quest_tbwt.rs2. */
const DOOR_OPEN = 780;
const BAMBOO = 'rs:sound/bamboodoor_open';

export const openBambooDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (!isDone(player)) {
        // Without a full stop: a picture of Lost City's shows it
        player.sendMessage('You do not have permission to enter here');
        return;
    }
    await walkThroughDoor(player, object, DOOR_OPEN, onDoorAxis(player, object), { sound: BAMBOO });
};

/** The altars' own hook answers whoever may. */
export const mayPray: objectInteractionActionHandler = ({ player }) => {
    if (mayPrayAtStatue(player)) {
        return PASS;
    }
    player.sendMessage('You do not have permission to pray here.');
};
