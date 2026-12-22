/**
 * @Author NickNick
 */

import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { getEntityByAttr, getEntityIds, tiaras } from '@plugins/skills/runecrafting/runecrafting-constants';
import { logger } from '@runejs/common';

const unequipTiara: equipmentChangeActionHandler = details => {
    const { player } = details;
    player.outgoingPackets.updateClientConfig(491, 0);
};

const equipTiara: equipmentChangeActionHandler = details => {
    const { player, itemId } = details;
    const tiara = getEntityByAttr(tiaras, 'id', itemId);

    if (!tiara) {
        logger.error(`No tiara [equipping] found for runecrafting plugin: ${itemId}`);
        return;
    }

    player.outgoingPackets.updateClientConfig(491, tiara.config);
};

/**
 * A player who logs in wearing a tiara sees its ruins' Enter. The equip event sent for worn items at login comes
 * before the client starts the game, which clears its varps, so the varp is set again once the player is in.
 */
const showWornTiara: playerInitActionHandler = ({ player }) => {
    const worn = player.getEquippedItem('head');
    const tiara = worn ? getEntityByAttr(tiaras, 'id', worn.itemId) : undefined;
    if (tiara) {
        player.outgoingPackets.updateClientConfig(491, tiara.config);
    }
};

export default {
    pluginId: 'rs:runecrafting_tiaras',
    hooks: [
        { type: 'player_init', handler: showWornTiara },
        {
            type: 'equipment_change',
            eventType: 'equip',
            itemIds: getEntityIds(tiaras, 'id'),
            handler: equipTiara,
        },
        {
            type: 'equipment_change',
            eventType: 'unequip',
            itemIds: getEntityIds(tiaras, 'id'),
            handler: unequipTiara,
        },
    ],
};
