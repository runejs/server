import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { getItemOption } from '@engine/world/items/item';
import { isInItsSlot } from './item-interaction.packet';

/** An inventory item's last option, and what it is called when the item names none of its own. */
const LAST_OPTION = 5;
const UNNAMED = `option-${LAST_OPTION}`;

/** The last option on an inventory item: Drop, unless the item has another in its place (Destroy, Release). */
const dropItemPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const widgetId = buffer.get('short', 'u', 'le');
    const containerId = buffer.get('short', 'u', 'le');
    const slot = buffer.get('short', 'u');
    const itemId = buffer.get('short', 'u', 'le');
    // What a script is in the middle of may count on what the player carries: Lost City 377 drops the click without a word (OpHeldHandler.ts)
    if (player.delayManager.holdsHands() || !isInItsSlot(player, { widgetId, containerId, itemId, slot })) {
        return;
    }

    const own = getItemOption(itemId, LAST_OPTION, { widgetId, containerId });
    const option = own === UNNAMED ? 'drop' : own;

    // Using an item is on the player's own initiative and interrupts their weak scripts
    player.begins('item');
    player.actionPipeline.call('item_interaction', player, itemId, slot, widgetId, containerId, option);
};

export default {
    opcode: 29,
    size: 8,
    handler: dropItemPacket,
};
