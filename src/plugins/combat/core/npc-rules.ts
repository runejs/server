import { findItem } from '@engine/config/config-handler';
import type { NpcWeaponRequirement } from '@engine/config/npc-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { inMultiwayArea } from './areas';
import { type AttackMeans, attackRefused } from './attack-rules';
import { combatStateOf, isDying, underAttackBy } from './combat-state';
import { npcDetailsOf } from './npc-details';
import { distanceToFootprint } from './reach';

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
    !isDying(npc) && npcDetailsOf(npc)?.combat !== undefined && !attackRefused(player, npc, means, 'unasked');

/**
 * How near a player is, in tiles to the monster's edge, as they are told that it is not theirs to fight. Recorded in OSRS: 179 clicks from
 * up to 11 tiles off, answered on the spot, five of them with a wall between by our map; two from 13 and 15, who ran up to 11 first.
 */
const TOLD_WITHIN = 11;

/**
 * Told, and stopped where they stand: the click brought its walk with it. Recorded: 45 of 58 told from two tiles off or more stood still
 * after, the rest were on their way or turned on their attacker; Lost City 377's engine drops the walk as it answers.
 */
const refused = (player: Player, line: string): true => {
    player.sendMessage(line);
    player.walkingQueue.clear();
    return true;
};

/**
 * Single-way combat, the rule everywhere but the multi-way areas, judged where the NPC stands: whether somebody else has a fight with either
 * of the two, and the player is told so. Asked every tick of a fight, not only as it begins: the player who has struck one monster and is
 * then set upon by another is told so in the tick it strikes, and their fight is over (113 times recorded without a click, and Lost City
 * 377's player_in_combat_check, before every swing); auto-retaliate then turns them on the new one.
 */
export const brokenOff = (player: Player, npc: Npc): boolean => {
    if (inMultiwayArea(npc.position) || distanceToFootprint(player, npc) > TOLD_WITHIN) {
        return false;
    }
    if (underAttackBy(player).some(attacker => attacker !== npc && !combatStateOf(attacker).besideOthers)) {
        // With a full stop, the 2006 form (recorded 460 times; the "!" was 2004's)
        return refused(player, "I'm already under attack.");
    }
    if (underAttackBy(npc).some(attacker => attacker !== player)) {
        return refused(player, 'Someone else is fighting that.');
    }
    return false;
};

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
    return !brokenOff(player, npc);
};
