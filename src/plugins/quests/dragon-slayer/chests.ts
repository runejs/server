import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
import { CRANDOR_MAP, dragonquest, gettingMapParts, giveOrDrop, ownsAnywhere } from './stages';

/**
 * The two chests that hold a piece of the map to Crandor, Melzar's (2603, open 2604) and the one behind the Dwarven
 * Mine's magic door (2587, open 2588): Lost City 377's funchest and oraclechest scripts, which are the same but for the
 * piece. Each opens for the player alone, for their 300 ticks; searched, it gives its piece to a player looking for the
 * pieces who has neither it nor the whole map, and shuts again.
 */

const OPEN_TICKS = standsFor(300);
/** human_openchest and human_closechest. */
const OPEN_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
const OPEN_SOUND = 'rs:sound/chest_open';
const CLOSE_SOUND = 'rs:sound/chest_close';

export interface MapChest {
    shut: number;
    open: number;
    /** The map piece in it. */
    piece: string;
}

/** The chest as the map has it, shut, wherever its open form was clicked. */
const asShut = (chest: MapChest, object: LandscapeObject): LandscapeObject => ({ ...object, objectId: chest.shut }) as LandscapeObject;

/** Whether the chest gives its piece: while the pieces are sought, to one without it or the whole map. */
export const chestGives = (player: Player, piece: string): boolean =>
    gettingMapParts(dragonquest(player)) && !ownsAnywhere(player, piece) && !ownsAnywhere(player, CRANDOR_MAP);

/** p_delay(0) after the animation, then the lid. */
const turnLid = async (player: Player, message: string, animation: number, sound: string): Promise<boolean> => {
    player.sendMessage(message);
    player.playAnimation(animation);
    player.playSound(sound);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return false;
    }
    return true;
};

export const openChest =
    (chest: MapChest): objectInteractionActionHandler =>
    async ({ player, object }) => {
        if (await turnLid(player, 'You open the chest.', OPEN_ANIMATION, OPEN_SOUND)) {
            showLocAs(player, asShut(chest, object), chest.open, OPEN_TICKS);
        }
    };

export const closeChest =
    (chest: MapChest): objectInteractionActionHandler =>
    async ({ player, object }) => {
        if (await turnLid(player, 'You close the chest.', CLOSE_ANIMATION, CLOSE_SOUND)) {
            showLocAs(player, asShut(chest, object), chest.shut);
        }
    };

/** Its piece found, or nothing, and the chest shut again (Lost City 377 shuts it itself). */
export const searchChest =
    (chest: MapChest): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const shut = asShut(chest, object);
        if (!chestGives(player, chest.piece)) {
            player.sendMessage('You find nothing in the chest.');
            showLocAs(player, shut, chest.shut);
            return;
        }
        if (await dialogue([player], [text => `You find a map piece in the chest.`])) {
            giveOrDrop(player, chest.piece);
        }
        showLocAs(player, shut, chest.shut);
    };
