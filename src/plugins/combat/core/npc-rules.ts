import { findItem } from '@engine/config/config-handler';
import type { NpcWeaponRequirement } from '@engine/config/npc-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { inMultiwayArea } from './areas';
import { type AttackMeans, attackRefused } from './attack-rules';
import { isDying, underAttackBy } from './combat-state';
import { npcDetailsOf } from './npc-details';

/**
 * Whether the player wields one of the requirement's weapons.
 */
export const wieldsRequiredWeapon = (player: Player, requirement: NpcWeaponRequirement): boolean => {
    const wielded = player.getEquippedItem('main_hand');
    if (!wielded) {
        return false;
    }
    const key = findItem(wielded.itemId)?.key;
    return key !== undefined && requirement.weapons.includes(key);
};

/**
 * Whether an attack that spreads (a burst, a bouncing axe, a sweep) strikes this NPC too: one that can fight, is not dying, and that
 * no rule keeps the player from attacking (a rock crab still a rock, the mole as it digs).
 */
export const isStruckBeside = (player: Player, npc: Npc, means: AttackMeans): boolean =>
    !isDying(npc) && npcDetailsOf(npc)?.combat !== undefined && !attackRefused(player, npc, means, true);

/**
 * Whether the player may start a fight with the NPC, by hand, bow or spell, telling them why not: it must be able
 * to fight at all, it must not be dying, the player must wield what it demands (`combat.attack_requires`), and
 * outside a multi-way area neither of them may be fighting someone else.
 */
export const mayAttackNpc = (player: Player, npc: Npc): boolean => {
    const combat = npcDetailsOf(npc)?.combat;
    if (!combat) {
        // On film: video UFgMqvI4to8, 8 December 2005, at 0:18; Lost City the same
        player.sendMessage("You can't attack this npc.");
        return false;
    }
    if (isDying(npc)) {
        return false;
    }
    const requirement = combat.attackRequires;
    if (requirement && !wieldsRequiredWeapon(player, requirement)) {
        const carried = requirement.weapons.some(key => {
            const id = findItem(key)?.gameId;
            return id !== undefined && player.inventory.has(id);
        });
        player.sendMessage((carried ? requirement.carried_message : undefined) ?? requirement.message ?? "You can't attack that.");
        return false;
    }
    // Single-way combat, the rule everywhere but the multi-way areas, judged where the NPC stands
    if (!inMultiwayArea(npc.position)) {
        if (underAttackBy(player).some(attacker => attacker !== npc)) {
            // With a full stop, the 2006 form (recorded 460 times; the "!" was 2004's)
            player.sendMessage("I'm already under attack.");
            return false;
        }
        if (underAttackBy(npc).some(attacker => attacker !== player)) {
            player.sendMessage('Someone else is fighting that.');
            return false;
        }
    }
    return true;
};
