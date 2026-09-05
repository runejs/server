import { findItem } from '@engine/config/config-handler';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import type { Position } from '@engine/world/position';
import { attackAnimationFor, selectedStyle } from '../attack-styles';
import { queueHit, showBlock } from '../hits';
import { meleeApproachTiles, withinMeleeReach } from '../reach';
import { playerMeleeRoll, resolveMelee } from '../rolls';
import type { AttackStrategy } from '../strategy';

/**
 * Ticks between swings when the wielded weapon does not say, which is also the unarmed speed.
 */
const DEFAULT_WEAPON_SPEED = 4;

/**
 * Client cycles between a player's swing and the NPC's block, as the game sets it.
 */
const NPC_BLOCK_DELAY = 20;

const weaponSpeedOf = (player: Player): number => {
    const wielded = player.getEquippedItem('main_hand');
    const speed = wielded ? findItem(wielded.itemId)?.equipmentData?.offensiveBonuses?.speed : undefined;
    return speed || DEFAULT_WEAPON_SPEED;
};

/**
 * A player's melee: the wielded weapon's style, speed, bonuses and animations, or fists.
 */
export const melee: AttackStrategy = {
    reach: (attacker: Actor, target: Actor): boolean => withinMeleeReach(attacker, target, 1),

    approach: (attacker: Actor, target: Actor): Position[] => meleeApproachTiles(attacker, target),

    speed: (attacker: Actor): number => (isPlayer(attacker) ? weaponSpeedOf(attacker) : DEFAULT_WEAPON_SPEED),

    perform: async (attacker: Actor, target: Actor): Promise<void> => {
        if (!isPlayer(attacker)) {
            return;
        }
        const { style } = selectedStyle(attacker);
        attacker.playAnimation(attackAnimationFor(attacker, style));
        const hit = await resolveMelee(attacker, target, playerMeleeRoll(attacker));
        queueHit(target, hit);
        showBlock(target, NPC_BLOCK_DELAY);
    },
};
