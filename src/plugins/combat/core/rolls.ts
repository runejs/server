import type { AttackType, CombatModifierAction, CombatStage, CombatType, Stance } from '@engine/action/pipe/combat-modifier.action';
import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { selectedStyle, stanceBonus } from './attack-styles';
import { effectiveLevel, maxHit, npcEffectiveLevel, product, roll } from './formulas';
import type { PendingHit } from './hits';
import { npcDetailsOf } from './npc-details';

/**
 * What content may scale: the product of every `combat_modifier` hook's multipliers for a stage.
 */
const modifier = async (
    stage: CombatStage,
    combatType: CombatType,
    attackType: AttackType,
    attacker: Actor,
    defender: Actor,
): Promise<number> => {
    const action: CombatModifierAction = { stage, combatType, attackType, attacker, defender, multipliers: [] };
    await attacker.actionPipeline.call('combat_modifier', action);
    return product(action.multipliers);
};

/**
 * The defender's roll against a melee attack of the given type: a player's defence under their stance, an
 * NPC's defence level and configured bonus.
 */
const defenceRoll = (defender: Actor, attackType: AttackType): number => {
    if (isPlayer(defender)) {
        const stance = stanceBonus(selectedStyle(defender).style.stance);
        return roll(effectiveLevel(defender.skills.defence.level, stance.defence), defender.bonuses.defensive[attackType] ?? 0);
    }
    const details = isNpc(defender) ? npcDetailsOf(defender) : null;
    return roll(npcEffectiveLevel(defender.skills.defence.level), details?.defensiveStats?.[attackType] ?? 0);
};

export interface MeleeRoll {
    attackRoll: number;
    maxHit: number;
    attackType: AttackType;
    stance?: Stance;
}

/**
 * A player's melee swing in their selected style, against the wielded weapon's bonuses.
 */
export const playerMeleeRoll = (player: Player): MeleeRoll => {
    const { style } = selectedStyle(player);
    const bonus = stanceBonus(style.stance);
    return {
        attackRoll: roll(effectiveLevel(player.skills.attack.level, bonus.attack), player.bonuses.offensive[style.attackType] ?? 0),
        maxHit: maxHit(effectiveLevel(player.skills.strength.level, bonus.strength), player.bonuses.skill.strength ?? 0),
        attackType: style.attackType,
        stance: style.stance,
    };
};

/**
 * An NPC's melee swing from its config: levels plus nine, bonuses from its offensive stats.
 */
export const npcMeleeRoll = (npc: Npc): MeleeRoll => {
    const details = npcDetailsOf(npc);
    return {
        attackRoll: roll(npcEffectiveLevel(npc.skills.attack.level), details?.offensiveStats?.attack ?? 0),
        maxHit: maxHit(npcEffectiveLevel(npc.skills.strength.level), details?.offensiveStats?.strength ?? 0),
        attackType: details?.combat?.attackType ?? 'crush',
    };
};

/**
 * An NPC's shot from its config: its ranged level plus nine, its ranged bonus for accuracy and its ranged
 * strength for the maximum hit.
 */
export const npcRangedRoll = (npc: Npc): MeleeRoll => {
    const details = npcDetailsOf(npc);
    const effective = npcEffectiveLevel(npc.skills.ranged.level);
    return {
        attackRoll: roll(effective, details?.offensiveStats?.ranged ?? 0),
        maxHit: maxHit(effective, details?.offensiveStats?.rangedStrength ?? 0),
        attackType: 'ranged',
    };
};

/**
 * A player's shot in their selected style: the ranged level under the stance, the bow's ranged bonus for
 * accuracy, and the ammunition's ranged strength for the maximum hit.
 */
export const playerRangedRoll = (player: Player): MeleeRoll => {
    const { style } = selectedStyle(player);
    const effective = effectiveLevel(player.skills.ranged.level, stanceBonus(style.stance).attack);
    return {
        attackRoll: roll(effective, player.bonuses.offensive.ranged ?? 0),
        maxHit: maxHit(effective, player.bonuses.skill.ranged_strength ?? 0),
        attackType: 'ranged',
        stance: style.stance,
    };
};

/**
 * Resolves a swing or a shot into the hit to queue: accuracy and maximum hit through the modifier hooks, the
 * roll against the defender, then uniform damage on a success. A success that rolls zero is a blue splat too.
 * The delay is how many ticks the hit takes to arrive: none for a blade, the flight for an arrow.
 */
export const resolveSwing = async (
    attacker: Actor,
    defender: Actor,
    swing: MeleeRoll,
    combatType: CombatType,
    delay = 0,
): Promise<PendingHit> => {
    const accuracy = Math.floor(swing.attackRoll * (await modifier('accuracy', combatType, swing.attackType, attacker, defender)));
    const defence = Math.floor(
        defenceRoll(defender, swing.attackType) * (await modifier('defence', combatType, swing.attackType, attacker, defender)),
    );
    const max = Math.floor(swing.maxHit * (await modifier('maxHit', combatType, swing.attackType, attacker, defender)));

    let damage = 0;
    // The game rolls both sides and compares, which is where the hit chance formula comes from
    if (randomBetween(0, accuracy) > randomBetween(0, defence)) {
        damage = Math.floor(randomBetween(0, max) * (await modifier('damage', combatType, swing.attackType, attacker, defender)));
    }

    return {
        source: attacker,
        damage,
        kind: damage > 0 ? 'hit' : 'miss',
        combatType,
        attackType: swing.attackType,
        stance: swing.stance,
        delay,
    };
};

export const resolveMelee = (attacker: Actor, defender: Actor, swing: MeleeRoll): Promise<PendingHit> =>
    resolveSwing(attacker, defender, swing, 'melee');
