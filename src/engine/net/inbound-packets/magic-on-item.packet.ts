import { widgets } from '@engine/config/config-handler';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { worldItemFor } from '@engine/world/items/world-item-for';
import { Position } from '@engine/world/position';

/**
 * Reads one of the client's middle-endian ints: `order` says which byte of the value (0 the lowest) each of the four
 * bytes on the wire is.
 */
const intInOrder = (packet: PacketData, order: [number, number, number, number]): number => {
    let value = 0;
    for (const place of order) {
        value |= packet.buffer.get('byte', 'u') << (place * 8);
    }
    return value >>> 0;
};

/**
 * A spell cast on an item in the inventory (the client's CastMagicOnWidgetItem, 12 bytes): the spell's packed button
 * as a little-endian int, the item's widget and container as the client's second middle-endian int, then the item and
 * its slot.
 */
const magicOnItemPacket = (player: Player, packet: PacketData) => {
    const spell = intInOrder(packet, [0, 1, 2, 3]);
    const container = intInOrder(packet, [1, 0, 3, 2]);
    const itemId = packet.buffer.get('short', 'u');
    const slot = packet.buffer.get('short', 'u');
    if (container >>> 16 !== widgets.inventory.widgetId || slot < 0 || slot > 27) {
        return;
    }
    const item = player.inventory.items[slot];
    if (!item || item.itemId !== itemId) {
        return;
    }
    // A delayed player's click is dropped, as 2004Scape's handlers drop an op while the player is delayed
    if (player.delayManager.isDelayed()) {
        return;
    }
    player.shutChatBox();
    player.interrupt('item');
    player.actionPipeline.call('magic_on_item', player, item, slot, spell >>> 16, spell & 0xffff);
};

/**
 * A spell cast on an item on the ground (the client's CastMagicOnWorldItem, 10 bytes): the item, its x, the spell's
 * packed button as the client's first middle-endian int, its y.
 */
const magicOnWorldItemPacket = (player: Player, packet: PacketData) => {
    const itemId = packet.buffer.get('short', 'u', 'le');
    const x = packet.buffer.get('short', 'u');
    const spell = intInOrder(packet, [2, 3, 0, 1]);
    const y = packet.buffer.get('short', 'u');
    const position = new Position(x, y, player.position.level);
    const worldItem = worldItemFor(player, position, itemId);
    if (!worldItem) {
        return;
    }
    // A delayed player's click is dropped, as 2004Scape's handlers drop an op while the player is delayed
    if (player.delayManager.isDelayed()) {
        return;
    }
    player.shutChatBox();
    player.interrupt('item');
    player.actionPipeline.call('magic_on_world_item', player, worldItem, spell >>> 16, spell & 0xffff);
};

/**
 * A spell cast on a piece of scenery (the client's CastMagicOnObject, 10 bytes): the object, its y, the spell's
 * packed button as the client's first middle-endian int, its x.
 */
const magicOnObjectPacket = (player: Player, packet: PacketData) => {
    const objectId = packet.buffer.get('short', 'u');
    const y = packet.buffer.get('short', 'u', 'le');
    const spell = intInOrder(packet, [2, 3, 0, 1]);
    const x = packet.buffer.get('short', 'u', 'le');
    const position = new Position(x, y, player.position.level);
    const { object } = activeWorld.findObjectAtLocation(player, objectId, position);
    if (!object) {
        return;
    }
    // A delayed player's click is dropped, as 2004Scape's handlers drop an op while the player is delayed
    if (player.delayManager.isDelayed()) {
        return;
    }
    player.shutChatBox();
    player.interrupt('item');
    player.actionPipeline.call('magic_on_object', player, object, position, spell >>> 16, spell & 0xffff);
};

export default [
    { opcode: 21, size: 12, handler: magicOnItemPacket },
    { opcode: 168, size: 10, handler: magicOnWorldItemPacket },
    { opcode: 225, size: 10, handler: magicOnObjectPacket },
];
