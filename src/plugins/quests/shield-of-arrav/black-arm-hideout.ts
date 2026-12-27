import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
import { BLACK_ARM_HALF, BlackArm, GANG_DOOR, gangsOf, isBlackArm, owns } from './stages';

/**
 * The Black Arm Gang's house off the alley: the door from Katrine's room to the gang's rooms (2399), bolted to all but
 * its members, and the cupboard upstairs (2400, open 2401) with the other half of the shield. 377's
 * quest_blackarmgang.rs2, and cupboards.rs2 for the cupboard, which opens and shuts without a message.
 */

/** The door standing open in its own look, as OSRS records it (cap3219 t3201, `blackarmdoor_open` there); 377 hangs another. */
const OPEN_DOOR = 1532;

const SHUT_CUPBOARD = 2400;
const OPEN_CUPBOARD = 2401;
const CUPBOARD_OPEN_TICKS = standsFor(300);
/** human_openchest and human_closechest; cupboard_open and cupboard_close by their 435 ids. */
const OPEN_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
const CUPBOARD_OPEN_SOUND = 'rs:sound/cupboard_open';
const CUPBOARD_CLOSE_SOUND = 'rs:sound/cupboard_close';

export const openBlackArmDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const leaving = onDoorAxis(player, object);
    // Out of it anybody may: who was in both gangs may have stood in there when they became a Phoenix alone
    if (!isBlackArm(player) && !leaving) {
        player.sendMessage('This door seems to be locked from the inside.');
        return;
    }
    player.sendMessage('You hear heavy bolts being drawn back as the door is unlocked.');
    await walkThroughDoor(player, object, OPEN_DOOR, leaving, GANG_DOOR);
};

const asShut = (object: LandscapeObject): LandscapeObject => ({ ...object, objectId: SHUT_CUPBOARD }) as LandscapeObject;

export const openCupboard: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: OPEN_ANIMATION, sound: CUPBOARD_OPEN_SOUND }, () =>
        showLocAs(player, asShut(object), OPEN_CUPBOARD, CUPBOARD_OPEN_TICKS),
    );

export const shutCupboard: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: CLOSE_ANIMATION, sound: CUPBOARD_CLOSE_SOUND }, () =>
        showLocAs(player, asShut(object), SHUT_CUPBOARD),
    );

/** The cupboard's half of the shield, once: never to a player who has it (carried or banked) or has finished as a Black Arm. */
export const searchCupboard: objectInteractionActionHandler = async ({ player }) => {
    if (gangsOf(player).blackArm === BlackArm.complete || owns(player, BLACK_ARM_HALF)) {
        await dialogue([player], [text => `The cupboard is bare.`]);
        return;
    }
    // 377 adds it once the box is read
    if (await dialogue([player], [item => [BLACK_ARM_HALF, `You find half a shield, which you take.`]])) {
        giveOrDrop(player, { itemId: gameId(BLACK_ARM_HALF), amount: 1 });
    }
};
