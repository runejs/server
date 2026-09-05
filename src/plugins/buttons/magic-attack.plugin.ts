import type { MagicOnNPCAction, MagicOnNPCActionHook } from '@engine/action/pipe/magic-on-npc.action';
import { logger } from '@runejs/common';

const buttonIds: number[] = [
    0, // Home Teleport
];

const spells = ['Wind Strike', 'Confuse', 'Water Strike', 'unknown?', 'Earth Strike'];

/**
 * A placeholder: the projectile is sent and nothing else happens. Magic combat is not implemented.
 */
const castOnNpc = ({ npc, player, buttonId }: MagicOnNPCAction): void => {
    const offsetX = npc.position.y - player.position.y;
    const offsetY = npc.position.x - player.position.x;

    player.walkingQueue.clear();

    // npc world index would be -1 for players
    player.outgoingPackets.sendProjectile(player.position, offsetX, offsetY, 250, 40, 36, 100, npc.worldIndex + 1, 1);
    logger.info(`${player.username} smites ${npc.name} with ${spells[buttonId]}`);
};

export default {
    pluginId: 'rs:magic',
    hooks: {
        type: 'magic_on_npc',
        widgetId: 192,
        buttonIds: buttonIds,
        handler: castOnNpc,
    } as MagicOnNPCActionHook,
};
