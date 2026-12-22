import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { takeItems } from '@plugins/travel/fare';

/**
 * Stankers' coal trucks: coal put in one is taken out of any, at the mine or at the depot in Seers' Village, since they hold one
 * load for each player. Lost City 377's coal_trucks.rs2, its messages and its most of 120.
 */
const TRUCK = 'rs:object/2114';
const COAL = 'rs:coal';
const MOST = 120;
const SOUND = 'rs:sound/mine';
const LOAD = 'coalInTrucks';

const loadOf = (player: Player): number => (player.savedMetadata[LOAD] as number | undefined) ?? 0;

const removeCoal = ({ player }: ObjectInteractionAction): void => {
    const load = loadOf(player);
    if (load === 0) {
        player.sendMessage('There is no coal left in the truck.');
        return;
    }
    const space = player.inventory.getOpenSlotCount();
    if (space === 0) {
        player.sendMessage('You do not have enough inventory space!');
        return;
    }
    const removed = Math.min(load, space);
    player.playSound(SOUND);
    player.savedMetadata[LOAD] = load - removed;
    for (let i = 0; i < removed; i++) {
        player.giveItem(COAL);
    }
    player.sendMessage(removed < load ? 'You remove some of the coal from the truck.' : 'You remove the coal from the truck.');
};

/**
 * UNVERIFIED (MT-29): 2009scape's words, the only source that has any; Lost City 377 leaves the option without a script. A
 * recording or film of a truck investigated would settle them.
 */
const investigate = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const load = loadOf(player);
    await dialogue([player], [text => `There is currently ${load} coal in the truck. The truck has space for ${MOST - load} more coal.`]);
};

const useOnTruck = ({ player, item }: ItemOnObjectAction): void => {
    const coal = gameId(COAL);
    if (item.itemId !== coal) {
        player.sendMessage("The coal truck isn't meant to transport that.");
        return;
    }
    const load = loadOf(player);
    if (load >= MOST) {
        player.sendMessage('The coal truck is full.');
        return;
    }
    const carried = player.inventory.amount(coal);
    const put = takeItems(player, coal, Math.min(carried, MOST - load));
    player.playSound(SOUND);
    player.savedMetadata[LOAD] = load + put;
    player.sendMessage(put < carried ? 'You put some of the coal in the truck.' : 'You put the coal in the truck.');
};

export default {
    pluginId: 'rs:coal_trucks',
    hooks: [
        { type: 'object_interaction', objectIds: TRUCK, options: 'remove-coal', walkTo: true, handler: removeCoal },
        { type: 'object_interaction', objectIds: TRUCK, options: 'investigate', walkTo: true, handler: investigate },
        { type: 'item_on_object', objectIds: TRUCK, walkTo: true, handler: useOnTruck },
    ],
};
