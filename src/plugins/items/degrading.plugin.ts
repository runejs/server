import { itemFamilies } from '@engine/config/config-handler';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { onCombatTick } from '@plugins/combat/core/combat-state';

/**
 * Worn degrading items (Barrows pieces) lose a point when their wearer enters combat, and one more every 90 ticks
 * they stay in it, attacking or attacked, hit or not: 1000 points are 15 hours of combat. A piece shows the stage its
 * points are in, so the client sees it change at each quarter. Late 2006 rules.
 *
 * Each new stage is told, the one of the first use among them: "Torag's helmet has degraded slightly!" on seven films from 25 June 2006 on
 * (jioPD0M1GQ0, 0:32 and 0:50), the helmet's before the weapon's, the body's and the legs' (OSRS 1885 t19989; the first use, 551 t2106).
 *
 * UNVERIFIED (FL-4): what is said of a piece that breaks, here nothing. A film or a recording of one that breaks as it is worn would settle it.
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
        if (worn.itemId === item.itemId) {
            return;
        }
        changedStage = true;
        if (!itemFamilies.isBroken(worn.itemId)) {
            const { called } = itemFamilies.familyOf(worn.itemId)!;
            player.sendMessage(`${called} ${called.endsWith('legs') ? 'have' : 'has'} degraded slightly!`);
        }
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
