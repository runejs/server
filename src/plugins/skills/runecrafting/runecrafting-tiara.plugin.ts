/**
 * @Author NickNick
 */

import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { Player } from '@engine/world/actor/player/player';
import { getEntityByAttr, getEntityIds, tiaras } from '@plugins/skills/runecrafting/runecrafting-constants';
import { logger } from '@runejs/common';

/**
 * Varp 491 carries a bit for each temple's ruins (varbits 607-619, bits 0-12: which ruins offer Enter) and, in bits
 * 18-29, the Abyss's layout (varbit 625). A tiara sets only its own ruins' bit, so the rest of the varp is kept.
 */
const TIARA_VARP = 491;
const TIARA_BITS = 0x1fff;

const showTiara = (player: Player, config: number): void => {
    const configs = (player.metadata.configs ??= []);
    const kept = (configs[TIARA_VARP] ?? 0) & ~TIARA_BITS;
    player.outgoingPackets.updateClientConfig(TIARA_VARP, kept | config);
};

const unequipTiara: equipmentChangeActionHandler = ({ player }) => showTiara(player, 0);

const equipTiara: equipmentChangeActionHandler = details => {
    const { player, itemId } = details;
    const tiara = getEntityByAttr(tiaras, 'id', itemId);

    if (!tiara) {
        logger.error(`No tiara [equipping] found for runecrafting plugin: ${itemId}`);
        return;
    }

    showTiara(player, tiara.config);
};

/**
 * A player who logs in wearing a tiara sees its ruins' Enter. The equip event sent for worn items at login comes
 * before the client starts the game, which clears its varps, so the varp is set again once the player is in.
 */
const showWornTiara: playerInitActionHandler = ({ player }) => {
    const worn = player.getEquippedItem('head');
    const tiara = worn ? getEntityByAttr(tiaras, 'id', worn.itemId) : undefined;
    if (tiara) {
        showTiara(player, tiara.config);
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
