import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import { gameId } from '@engine/config/item-keys';
import { SKILL_CAPES } from '@plugins/items/capes/skillcape-keys';
import { lockEmote, unlockEmote } from '@plugins/buttons/player-emotes.plugin';

export const skillcapeIds: Array<number> = Object.values(SKILL_CAPES).flatMap(cape =>
    cape.trimmed ? [gameId(cape.untrimmed), gameId(cape.trimmed)] : [gameId(cape.untrimmed)],
);

export const equip: equipmentChangeActionHandler = details => {
    const { player } = details;
    unlockEmote(player, 'SKILLCAPE');
};

export const unequip: equipmentChangeActionHandler = details => {
    const { player } = details;
    lockEmote(player, 'SKILLCAPE');
    player.stopAnimation();
    player.stopGraphics();
};

export default {
    pluginId: 'rs:skillcape_emotes',
    hooks: [
        {
            type: 'equipment_change',
            eventType: 'equip',
            handler: equip,
            itemIds: skillcapeIds,
        },
        {
            type: 'equipment_change',
            eventType: 'unequip',
            handler: unequip,
            itemIds: skillcapeIds,
        },
    ],
};
