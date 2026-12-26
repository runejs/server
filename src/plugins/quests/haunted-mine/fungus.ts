import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Position } from '@engine/world/position';
import type { DropRule } from '@plugins/items/item-rules';
import { GLOWING_FUNGUS } from './stages';

/**
 * The glowing fungus, the only light for the mine's lowest level: it lasts no longer than its bearer stays below. hauntedmine_fungus.rs2;
 * the picking as in recording 1768 (t5212), the line at a death as on the film of 12 October 2006 (7Y4lFp9fcSk, 3:21).
 */
const ASHES = 'rs:ashes';
const PICK_SOUND = 'rs:sound/pick';
/** Picked, it stands there again the very next tick (t5213). */
const GONE_TICKS = 1;
const ASHES_LIE_TICKS = 200;

export const pickFungus: objectInteractionActionHandler = ({ player, object }) => {
    if (player.inventory.getOpenSlotCount() === 0) {
        player.sendMessage("You don't have enough inventory space to hold the fungus.");
        return;
    }
    void player.instance.hideGameObjectTemporarily(object, GONE_TICKS);
    player.giveItem(GLOWING_FUNGUS);
    player.playSound(PICK_SOUND);
    player.sendMessage('You pull the fungus from the water. It is very cold to the touch.');
};

/** Every one in the pack to ashes, where it lies; whether there was any. */
export const turnToAshes = (player: Player): boolean => {
    const ashes = { itemId: gameId(ASHES), amount: 1 };
    let any = false;
    for (
        let slot = player.inventory.findIndex(gameId(GLOWING_FUNGUS));
        slot !== -1;
        slot = player.inventory.findIndex(gameId(GLOWING_FUNGUS))
    ) {
        player.inventory.set(slot, ashes);
        player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, ashes);
        any = true;
    }
    return any;
};

/**
 * Lands the player outside by one of the mine's own ways, into the light of day. The fungus is ashes before they are out, or it would
 * crumble as for one who teleports; the box comes after, or the landing would shut it.
 */
export const intoTheSunlight = async (player: Player, landing: Position, how: 'crawl' | 'step'): Promise<void> => {
    const hadFungus = turnToAshes(player);
    player.teleport(landing.copy());
    player.stopAnimation();
    if (hadFungus) {
        await dialogue([player], [text => `As you ${how} out into the sunlight, the strange fungus you are carrying crumbles to dust.`]);
    }
};

/** Out by magic, or dead. */
export const takenFromTheMine = (player: Player): void => {
    if (turnToAshes(player)) {
        player.sendMessage('The strange fungus you are carrying crumbles to dust.');
    }
};

export const dropFungus: DropRule = (player, item, slot) => {
    if (item.itemId !== gameId(GLOWING_FUNGUS)) {
        return false;
    }
    player.inventory.remove(slot);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, null);
    player.sendMessage('When you drop the fungus it crumbles mysteriously to dust.');
    player.instance.spawnWorldItem({ itemId: gameId(ASHES), amount: 1 }, player.position.copy(), {
        owner: player,
        expires: ASHES_LIE_TICKS,
    });
    player.stopAnimation();
    player.playSound(soundIds.dropItem);
    return true;
};
