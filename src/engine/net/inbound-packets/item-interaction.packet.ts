import { widgets } from '@engine/config/config-handler';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { getItemOption } from '@engine/world/items/item';
import type { ItemContainer } from '@engine/world/items/item-container';

const option1 = buffer => {
    const itemId = buffer.get('short', 'u');
    const slot = buffer.get('short', 'u', 'le');
    const widgetId = buffer.get('short', 's', 'le');
    const containerId = buffer.get('short', 's', 'le');
    return { widgetId, containerId, itemId, slot };
};

const option2 = buffer => {
    const itemId = buffer.get('short', 'u', 'le');
    const containerId = buffer.get('short', 's', 'le');
    const widgetId = buffer.get('short', 's', 'le');
    const slot = buffer.get('short', 'u', 'le');
    return { widgetId, containerId, itemId, slot };
};

const option3 = buffer => {
    const slot = buffer.get('short', 'u');
    const containerId = buffer.get('short', 's', 'le');
    const widgetId = buffer.get('short', 's', 'le');
    const itemId = buffer.get('short', 'u');
    return { widgetId, containerId, itemId, slot };
};

const option4 = buffer => {
    const itemId = buffer.get('short', 'u');
    const slot = buffer.get('short', 'u', 'le');
    const containerId = buffer.get('short', 's', 'le');
    const widgetId = buffer.get('short', 's', 'le');
    return { widgetId, containerId, itemId, slot };
};

const option5 = buffer => {
    const containerId = buffer.get('short', 's', 'le');
    const widgetId = buffer.get('short', 's', 'le');
    const slot = buffer.get('short', 'u', 'le');
    const itemId = buffer.get('short', 'u');
    return { widgetId, containerId, itemId, slot };
};

/**
 * The fifth option on an item in an interface (Offer X, Remove X): the slot big-endian, then the widget and container
 * as a little-endian int, then the item big-endian (the client's WidgetV1ItemInteraction).
 */
const option5V1 = buffer => {
    const slot = buffer.get('short', 'u');
    const containerId = buffer.get('short', 's', 'le');
    const widgetId = buffer.get('short', 's', 'le');
    const itemId = buffer.get('short', 'u');
    return { widgetId, containerId, itemId, slot };
};

export const inventoryOption1 = buffer => {
    const slot = buffer.get('short', 'u', 'le');
    const itemId = buffer.get('short', 'u', 'le');
    const containerId = buffer.get('short', 's', 'le');
    const widgetId = buffer.get('short', 'u');
    return { widgetId, containerId, itemId, slot };
};

const inventoryOption4 = buffer => {
    const slot = buffer.get('short', 'u');
    const widgetId = buffer.get('short', 's', 'le');
    const containerId = buffer.get('short', 's', 'le');
    const itemId = buffer.get('short', 'u');
    return { widgetId, containerId, itemId, slot };
};

/**
 * The third option on an item in an interface that sends the newer item messages (the client's
 * WidgetV2ItemInteraction): slot and item little-endian, then the widget and container as a big-endian int.
 */
const inventoryOption3 = buffer => {
    const slot = buffer.get('short', 'u', 'le');
    const itemId = buffer.get('short', 'u', 'le');
    const widgetId = buffer.get('short', 'u');
    const containerId = buffer.get('short', 'u');
    return { widgetId, containerId, itemId, slot };
};

/** An item clicked on: the client's word for where, and for which. */
interface ItemClick {
    widgetId: number;
    containerId: number;
    itemId: number;
    slot: number;
}

/** What is in the player's own two windows, slot for slot. */
const ownIn = ({ inventory, equipment }: Player, { widgetId, containerId }: ItemClick): ItemContainer | undefined => {
    const is = (window: { widgetId: number; containerId: number }): boolean =>
        window.widgetId === widgetId && window.containerId === containerId;
    if (is(widgets.inventory)) {
        return inventory;
    }
    return is(widgets.equipment) || is(widgets.equipmentStats) ? equipment : undefined;
};

/**
 * Whether a click on something carried or worn names what is in that slot. The client shows a thing until it is told that it has gone, a tick later, so a
 * second click of the same tick names what the first has used up; and whoever makes a client of their own may name anything. Dropped without a word, as in
 * Lost City 377's engine (OpHeldHandler.ts, `hasAt`). What lies in another window is asked for by whoever answers there.
 */
export const isInItsSlot = (player: Player, click: ItemClick): boolean => {
    const own = ownIn(player, click);
    return !own || own.items[click.slot]?.itemId === click.itemId;
};

const itemInteractionPacket = (player: Player, packet: PacketData) => {
    const { packetId } = packet;
    const packets = {
        38: { packetDef: option1, optionNumber: 1 },
        228: { packetDef: option2, optionNumber: 2 },
        26: { packetDef: option3, optionNumber: 3 },
        147: { packetDef: option4, optionNumber: 4 },
        124: { packetDef: option5V1, optionNumber: 5 },
        102: { packetDef: option5, optionNumber: 2 },
        98: { packetDef: inventoryOption4, optionNumber: 4 },
        240: { packetDef: inventoryOption1, optionNumber: 1 },
        163: { packetDef: inventoryOption3, optionNumber: 3 },
    };

    const packetDetails = packets[packetId];
    const click: ItemClick = packetDetails.packetDef(packet.buffer);
    // What a script is in the middle of may count on what the player carries: Lost City 377 drops the click without a word (OpHeldHandler.ts)
    if (player.delayManager.holdsHands() || !isInItsSlot(player, click)) {
        return;
    }
    const { widgetId, containerId, itemId, slot } = click;

    const option = getItemOption(itemId, packetDetails.optionNumber, { widgetId, containerId });

    // Using an item is on the player's own initiative and interrupts their weak scripts
    player.begins('item');
    player.actionPipeline.call('item_interaction', player, itemId, slot, widgetId, containerId, option);
};

export default [
    {
        opcode: 38,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 98,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 228,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 26,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 147,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 124,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 240,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 102,
        size: 8,
        handler: itemInteractionPacket,
    },
    {
        opcode: 163,
        size: 8,
        handler: itemInteractionPacket,
    },
];
