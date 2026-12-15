import { itemFamilies } from '@engine/config/config-handler';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { onCombatTick } from '@plugins/combat/core/combat-state';

/**
 * Worn degrading items (Barrows pieces) lose a point when their wearer enters combat, and one more every 90 ticks
 * they stay in it, attacking or attacked, hit or not: 1000 points are 15 hours of combat. A piece shows the stage its
 * points are in, so the client sees it change at each quarter. Late 2006 rules; see CACHE-DATA-PLAN.md phase 8.
 */
export const DEGRADE_EVERY_TICKS = 90;

/** Takes a point from every worn piece that can lose one; true when any of them changed stage. */
export const wearWornItems = (player: Player): boolean => {
    let changedStage = false;
    player.equipment.items.forEach((item, slot) => {
        if (!item || !itemFamilies.familyOf(item.itemId) || itemFamilies.isBroken(item.itemId)) {
            return;
        }
        const worn = itemFamilies.wear(item, 1);
        player.equipment.set(slot, worn, false);
        changedStage ||= worn.itemId !== item.itemId;
    });
    return changedStage;
};

onCombatTick((actor: Actor, entering: boolean) => {
    if (!isPlayer(actor)) {
        return;
    }
    const now = actor.tickQueue.currentTick;
    const last = actor.metadata.lastDegradeTick;
    if (!entering && last !== undefined && now - last < DEGRADE_EVERY_TICKS) {
        return;
    }
    actor.metadata.lastDegradeTick = now;
    if (wearWornItems(actor)) {
        // A new stage is a new id: its icon, its name, and, broken, no bonuses.
        actor.equipmentChanged();
    }
});

export default {
    pluginId: 'rs:degrading',
    hooks: [],
};
