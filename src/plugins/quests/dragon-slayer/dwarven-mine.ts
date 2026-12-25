import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import type { MapChest } from './chests';
import { LOBSTER_POT, MINE_MAP_PART, Oracle, SILK, UNFIRED_BOWL, WIZARDS_MIND_BOMB, carries, stateOf, updateState } from './stages';

/**
 * The magic door in the Dwarven Mine beneath Ice Mountain (2586) and the chest behind it (2587, open 2588):
 * Lost City 377's magic_door.rs2. Shut to anyone the Oracle has not spoken to; from outside it takes the Oracle's four
 * things once (a wizard's mind bomb, silk, a lobster pot and an unfired bowl) and opens freely after. The chest holds
 * a piece of the map to Crandor (chests.ts).
 */

/** The door's swung leaf, of its own look; Lost City has a house's yellow one (1535). */
export const MAGIC_DOOR_LEAF = 1532;

/** The chest behind the door: oraclechestshut and oraclechestopen. */
export const MINE_CHEST: MapChest = { shut: 2587, open: 2588, piece: MINE_MAP_PART };

/** The Oracle's four things, all of which the door takes. */
export const DOOR_ITEMS = [WIZARDS_MIND_BOMB, UNFIRED_BOWL, LOBSTER_POT, SILK];

export const openMagicDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const oracle = stateOf(player).oracle;
    if (oracle < Oracle.spokenToOracle) {
        player.sendMessage('The door is locked.');
        return;
    }
    // On the door's axis is the chest's side of it
    const fromInside = onDoorAxis(player, object);
    if (!fromInside && oracle < Oracle.throughTheDoor) {
        if (!DOOR_ITEMS.every(item => carries(player, item))) {
            player.sendMessage('The door is locked.');
            return;
        }
        for (const item of DOOR_ITEMS) {
            player.removeFirstItem(item);
        }
        updateState(player, { oracle: Oracle.throughTheDoor });
        player.sendMessage('A strange glow appears around the silk, unfired bowl,');
        player.sendMessage("lobster pot and wizard's mind bomb in your inventory.");
    }
    await walkThroughDoor(player, object, MAGIC_DOOR_LEAF, fromInside);
};
