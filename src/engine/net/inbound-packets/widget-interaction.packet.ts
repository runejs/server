import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

const widgetInteractionPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const childId = buffer.get('short');
    const widgetId = buffer.get('short');
    const optionId = buffer.get('short', 's', 'le');

    // One that has just been shut, or was never opened, answers nothing: Lost City 377 drops it without a word (IfButtonHandler.ts,
    // `isComponentVisible`)
    if (!player.hasBeforeThem(widgetId)) {
        return;
    }
    player.actionPipeline.call('widget_interaction', player, widgetId, childId, optionId);
};

export default {
    opcode: 132,
    size: 6,
    handler: widgetInteractionPacket,
};
