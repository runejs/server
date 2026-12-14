import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { hitpointsOf, isDying } from './core/combat-state';
import { dealDamage } from './core/hits';

/**
 * The ring of recoil, as 2004scape's combat_damage_player and pvp_damage queues have it: a wearer struck for more
 * than nothing, and still standing, returns a tenth of the blow and one more to whoever struck it, no more than
 * they have left. The recoil is a blow of its own that no ring recoils from, credited to nobody. The ring takes the
 * recoils as charges, and after forty points it shatters.
 */
const RING_OF_RECOIL = 'rs:ring_of_recoil';
export const RECOIL_CHARGES = 40;

export const recoilDamage = (damage: number): number => Math.floor((damage * 10) / 100) + 1;

const wearsRing = (player: Player): boolean => {
    const ring = player.getEquippedItem('ring');
    return ring !== null && ring.itemId === findItem(RING_OF_RECOIL)?.gameId;
};

/**
 * Counts the recoil against the ring's charges; the last of them shatters it.
 */
const spendCharges = (player: Player, recoiled: number): void => {
    const spent = (typeof player.savedMetadata.ringOfRecoil === 'number' ? player.savedMetadata.ringOfRecoil : 0) + recoiled;
    if (spent < RECOIL_CHARGES) {
        player.savedMetadata.ringOfRecoil = spent;
        return;
    }
    player.savedMetadata.ringOfRecoil = 0;
    player.equipment.remove(player.equipment.items.findIndex(item => item?.itemId === findItem(RING_OF_RECOIL)?.gameId));
    player.equipmentChanged();
    player.sendMessage('Your Ring of Recoil has shattered.');
};

const recoil: combatHitActionHandler = ({ hit, source, target }) => {
    const wearer = target as Player;
    if (!source || hit.recoil || hit.damage <= 0 || hitpointsOf(wearer) <= 0 || isDying(source) || !wearsRing(wearer)) {
        return;
    }
    const returned = Math.min(recoilDamage(hit.damage), hitpointsOf(source));
    if (returned <= 0) {
        return;
    }
    dealDamage(source, { damage: returned, recoil: true });
    spendCharges(wearer, returned);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:ring_of_recoil',
    hooks: [{ type: 'combat_hit', targets: 'player', handler: recoil }],
};

export default plugin;
