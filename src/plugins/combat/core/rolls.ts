import type { AttackType, CombatModifierAction, CombatStage, CombatType, Stance } from '@engine/action/pipe/combat-modifier.action';
import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Graphic } from '@engine/world/actor/update-flags';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { selectedStyle, stanceBonus } from './attack-styles';
import { effectiveLevel, maxHit, npcEffectiveLevel, product, roll } from './formulas';
import type { PendingHit } from './hits';
import { npcDetailsOf } from './npc-details';

/**
 * What content may change at a stage: the product of every `combat_modifier` hook's multipliers, and the sum of their
 * bonuses, added after the multiplying (`apply`).
 */
const modifier = async (
    stage: CombatStage,
    combatType: CombatType,
    attackType: AttackType,
    attacker: Actor,
    defender: Actor,
    throughDefence?: boolean,
    spell?: string,
): Promise<{
    apply: (value: number) => number;
    throughDefence?: boolean;
    stopped?: boolean;
    shows?: Graphic;
    isFullHit?: boolean;
}> => {
    const action: CombatModifierAction = {
        stage,
        combatType,
        attackType,
        attacker,
        defender,
        multipliers: [],
        bonuses: [],
        throughDefence,
        spell,
    };
    await attacker.actionPipeline.call('combat_modifier', action);
    const multiplier = product(action.multipliers);
    const bonus = action.bonuses.reduce((sum, add) => sum + add, 0);
    return {
        apply: value => Math.max(0, Math.floor(value * multiplier) + bonus),
        throughDefence: action.throughDefence,
        stopped: action.stopped,
        shows: action.shows,
        isFullHit: action.isFullHit,
    };
};

/**
 * The style bonus every spell has, as the game gives magic one.
 */
const MAGIC_STYLE_BONUS = 1;

/**
 * The defender's roll against an attack of the given type: a player's defence under their stance, an NPC's
 * defence level and configured bonus. Against magic a player defends with seven parts magic to three parts
 * defence, and an NPC with its magic level, both against the magic defence bonus.
 *
 * UNVERIFIED (MT-62): that so low a magic level leaves so little of the magic defence: a mountain troll has 0 and +200, and 83 in a hundred
 * spells of a level 99 mage without robes get by. Lost City 377 and OSRS reckon so. Jagex's manual calls the trolls "extremely resilient to
 * Magic" (article 2659, 2 November 2006), and the RuneScape wiki has it "not easy" (31 December 2006). 54 kinds stand like that, trolls
 * and animated armour among them. A film of 2006 of some thirty casts at a troll would settle it.
 */
const defenceRoll = (defender: Actor, attackType: AttackType): number => {
    if (isPlayer(defender)) {
        if (attackType === 'magic') {
            const magic = effectiveLevel(defender.skills.magic.level, 0) - 8;
            const defence = effectiveLevel(defender.skills.defence.level, 0) - 8;
            return roll(Math.floor((7 * magic + 3 * defence) / 10) + 8, defender.bonuses.defensive.magic ?? 0);
        }
        const stance = stanceBonus(selectedStyle(defender).style.stance);
        return roll(effectiveLevel(defender.skills.defence.level, stance.defence), defender.bonuses.defensive[attackType] ?? 0);
    }
    const details = isNpc(defender) ? npcDetailsOf(defender) : null;
    const level = attackType === 'magic' ? defender.skills.magic.level : defender.skills.defence.level;
    return roll(npcEffectiveLevel(level), details?.defensiveStats?.[attackType] ?? 0);
};

/**
 * A player's defence roll against an attack of the given type, for rolls made outside a swing (dragonfire).
 */
export const playerDefenceRoll = (player: Player, attackType: AttackType): number => defenceRoll(player, attackType);

/**
 * An NPC's spell: its magic level plus nine against its magic attack bonus; the maximum hit is the spell's.
 */
export const npcMagicRoll = (npc: Npc, maxHit: number): MeleeRoll => ({
    attackRoll: roll(npcEffectiveLevel(npc.skills.magic.level), npcDetailsOf(npc)?.offensiveStats?.magic ?? 0),
    maxHit,
    attackType: 'magic',
});

/**
 * Whether a spell cast now trains Defence as well: by a staff's defensive Spell style, or with the tab on any defensive one
 * (Lost City 377's player_magic.rs2; the RuneScape wiki, 22 December 2007: Defence is trained by "autocasting with a staff
 * with a defensive cast style").
 */
const castsDefensively = (player: Player): boolean => {
    const { style } = selectedStyle(player);
    return style.stance === 'defensive' || !!style.defensive;
};

/**
 * A player's spell: the magic level under prayer with the style bonus of one every spell has, against the
 * worn magic attack bonus; the maximum hit is the spell's own.
 */
export const playerMagicRoll = (player: Player, maxHit: number): MeleeRoll => ({
    attackRoll: roll(effectiveLevel(player.skills.magic.level, MAGIC_STYLE_BONUS), player.bonuses.offensive.magic ?? 0),
    maxHit,
    attackType: 'magic',
    stance: castsDefensively(player) ? 'defensive' : 'autocast',
});

export interface MeleeRoll {
    attackRoll: number;
    maxHit: number;
    /** The least a successful roll does, damage rolled evenly up to the max: none when unset. */
    minHit?: number;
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
export const npcMeleeRoll = (npc: Npc, attackType?: AttackType): MeleeRoll => {
    const details = npcDetailsOf(npc);
    return {
        attackRoll: roll(npcEffectiveLevel(npc.skills.attack.level), details?.offensiveStats?.attack ?? 0),
        maxHit: maxHit(npcEffectiveLevel(npc.skills.strength.level), details?.offensiveStats?.strength ?? 0),
        attackType: attackType ?? details?.combat?.attackType ?? 'crush',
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
export interface SwingOptions {
    // The swing cannot miss: a special such as Powershot. The damage is still rolled
    guaranteed?: boolean;
    // The spell cast, by key, which every stage's hooks are told
    spell?: string;
}

/** The attack and the defence it is up against, each with what content adds to it, ready to be rolled. */
const contest = async (attacker: Actor, defender: Actor, swing: MeleeRoll, combatType: CombatType, spell?: string) => {
    const aimed = await modifier('accuracy', combatType, swing.attackType, attacker, defender, undefined, spell);
    // A swing that goes through defence (Verac's) says so to the stages after
    const through = aimed.throughDefence === true;
    const accuracy = aimed.apply(swing.attackRoll);
    const defence = (await modifier('defence', combatType, swing.attackType, attacker, defender, through, spell)).apply(
        defenceRoll(defender, swing.attackType),
    );
    // The game rolls both sides and compares, which is where the hit chance formula comes from
    return { through, stopped: aimed.stopped, rollsHigher: () => randomBetween(0, accuracy) > randomBetween(0, defence) };
};

/** Whether something strikes home by its owner's own accuracy, and nothing more of theirs: a multicannon, which has a blow of its own. */
export const strikesHome = async (attacker: Actor, defender: Actor, swing: MeleeRoll, combatType: CombatType): Promise<boolean> => {
    const { rollsHigher, stopped } = await contest(attacker, defender, swing, combatType);
    return rollsHigher() && !stopped;
};

export const resolveSwing = async (
    attacker: Actor,
    defender: Actor,
    swing: MeleeRoll,
    combatType: CombatType,
    delay = 0,
    options: SwingOptions = {},
): Promise<PendingHit> => {
    const { through, stopped, rollsHigher } = await contest(attacker, defender, swing, combatType, options.spell);
    const most = await modifier('maxHit', combatType, swing.attackType, attacker, defender, through, options.spell);
    const max = most.apply(swing.maxHit);

    let damage = 0;
    const beats = options.guaranteed || through || rollsHigher();
    const shows = beats
        ? (await modifier('beatsDefence', combatType, swing.attackType, attacker, defender, through, options.spell)).shows
        : undefined;
    const accurate = beats && (!stopped || options.guaranteed === true || through);
    if (accurate) {
        damage = (await modifier('damage', combatType, swing.attackType, attacker, defender, through, options.spell)).apply(
            most.isFullHit ? max : randomBetween(Math.min(swing.minHit ?? 0, max), max),
        );
    }

    return {
        source: attacker,
        damage,
        kind: damage > 0 ? 'hit' : 'miss',
        combatType,
        attackType: swing.attackType,
        stance: swing.stance,
        delay,
        accurate,
        ...(shows && { shows }),
    };
};

export const resolveMelee = (attacker: Actor, defender: Actor, swing: MeleeRoll, options?: SwingOptions): Promise<PendingHit> =>
    resolveSwing(attacker, defender, swing, 'melee', 0, options);
