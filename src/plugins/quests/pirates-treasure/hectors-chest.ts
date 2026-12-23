import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showLocAs } from '@plugins/quests/personal-locs';
import { CHEST_KEY, PIRATE_MESSAGE, Stage, setStage, stageOf } from './stages';

/**
 * One-Eyed Hector's chest in his old room upstairs in Varrock's Blue Moon Inn (2079, open 2080): 2004scape's
 * pirate_message.rs2. It is locked; Frank's key opens it, and all it holds is the pirate message, whose reading
 * sends the player to Falador's park. The chest stands open for the player alone, for 2004scape's 10 ticks.
 */

const OPEN_CHEST = 2080;
const OPEN_TICKS = standsFor(10);
const LOCKED = 'rs:sound/locked';
const CHEST_OPEN = 'rs:sound/chest_open';
/** p_delay(1) before the lid lifts, and p_delay(7) before the message is taken. */
const UNLOCKING = 1;
const LOOKING_IN = 7;

/**
 * The 435's scroll (220): twelve yellow lines, 1 to 12, which are 2004scape's scroll:com_2 to com_13. The message
 * is on its fourth and fifth.
 */
export const SCROLL = 220;
const SCROLL_LINES = Array.from({ length: 12 }, (_, line) => line + 1);
export const MESSAGE = ['', '', '', 'Visit the city of the White Knights, in the park', 'Saradomin points to the X which marks the spot.'];

export const openChest: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('The chest is locked.');
    player.playSound(LOCKED);
};

export const keyOnChest: itemOnObjectActionHandler = async ({ player, object }) => {
    try {
        await player.delayManager.scriptDelay(UNLOCKING);
        showLocAs(player, object, OPEN_CHEST, OPEN_TICKS);
        player.playSound(CHEST_OPEN);
        player.sendMessage("All that's in the chest is a message...");
        await player.delayManager.scriptDelay(LOOKING_IN);
    } catch {
        return;
    }
    player.sendMessage('You take the message from the chest.');
    if (player.removeFirstItem(CHEST_KEY) !== -1) {
        giveOrDrop(player, { itemId: gameId(PIRATE_MESSAGE), amount: 1 });
    }
};

export const showMessage = (player: Player): void => {
    SCROLL_LINES.forEach((childId, line) => player.modifyWidget(SCROLL, { childId, text: MESSAGE[line] ?? '' }));
    player.interfaceState.openWidget(SCROLL, { slot: 'screen', multi: false });
};

/** Reading the message: the dig's whereabouts learnt. */
export const readMessage: itemInteractionActionHandler = ({ player }) => {
    if (stageOf(player) === Stage.receivedKey) {
        setStage(player, Stage.readNote);
    }
    showMessage(player);
};
