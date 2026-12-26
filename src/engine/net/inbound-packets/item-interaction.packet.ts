import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { getItemOption } from '@engine/world/items/item';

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
    const { widgetId, containerId, itemId, slot } = packetDetails.packetDef(packet.buffer);

    const option = getItemOption(itemId, packetDetails.optionNumber, { widgetId, containerId });

    // Using an item is on the player's own initiative and interrupts their weak scripts
    player.shutChatBox();
    player.interrupt('item');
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
