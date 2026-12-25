import type { Player } from '@engine/world/actor/player/player';
import { inMultiwayArea, wildernessLevel } from './areas';
import { combatStateOf, isDying, underAttackBy } from './combat-state';
import { skull } from './skull';
import type { FightMeans } from './strategy';

/** What a place outside the Wilderness says of two players' fight: they may, or the line that refuses it. */
export type FightTerms = { allowed: true } | { refusal: string };

/** A place's own say over whether one player may attack another now, or undefined where it has none. */
export type FightGround = (player: Player, other: Player, means: FightMeans) => FightTerms | undefined;

const grounds = new Map<string, FightGround>();

/** Sets the ground kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setFightGround = (name: string, ground: FightGround): void => {
    grounds.set(name, ground);
};

const termsOf = (player: Player, other: Player, means: FightMeans): FightTerms | undefined => {
    for (const ground of grounds.values()) {
        const terms = ground(player, other, means);
        if (terms) {
            return terms;
        }
    }
    return undefined;
};

/** Why one may not attack another: the lines that say so, none when they need no telling, and whether they are the place's own. */
interface Refusal {
    lines: string[];
    byThePlace?: boolean;
}

/**
 * What keeps the player from attacking the other: the terms of the place they are in, if it has its own (a duel), and otherwise that
 * they are not both in the Wilderness, deep enough for the difference in their combat levels, or that either is already in a
 * single-way fight with someone else.
 */
const whyNot = (player: Player, other: Player, means: FightMeans): Refusal | null => {
    if (isDying(other) || isDying(player)) {
        return { lines: [] };
    }
    const terms = termsOf(player, other, means);
    if (terms) {
        return 'allowed' in terms ? null : { lines: [terms.refusal], byThePlace: true };
    }
    const level = Math.min(wildernessLevel(player.position), wildernessLevel(other.position));
    if (level < 1) {
        return { lines: ["You can't attack players who aren't in the Wilderness."] };
    }
    const difference = Math.abs(player.skills.getCombatLevel() - other.skills.getCombatLevel());
    if (level < difference) {
        // The capital is on film: videos s5sDZdBzapk, 6 October 2005, at 2:17, and 8G92ZQxRamY, 13 September 2006, at 1:00
        return { lines: ['Your level difference is too great!', 'You need to move deeper into the Wilderness.'] };
    }
    if (!inMultiwayArea(other.position)) {
        if (underAttackBy(player).some(attacker => attacker !== other)) {
            return { lines: ["I'm already under attack."] };
        }
        if (underAttackBy(other).some(attacker => attacker !== player)) {
            return { lines: ['Someone else is already fighting your opponent.'] };
        }
    }
    return null;
};

/** Whether the player may attack the other. Says why not; a place's own refusal not when `quiet`, for a blow struck back unasked. */
export const canAttackPlayer = (player: Player, other: Player, means: FightMeans = 'melee', quiet = false): boolean => {
    const refusal = whyNot(player, other, means);
    if (refusal && !(quiet && refusal.byThePlace)) {
        refusal.lines.forEach(line => player.sendMessage(line));
    }
    return refusal === null;
};

/** Whether an attack that spreads strikes this player too: one the attacker might have attacked. Says nothing. */
export const isPlayerStruckBeside = (player: Player, other: Player, means: FightMeans): boolean => whyNot(player, other, means) === null;

/**
 * Whether attacking the other now is unprovoked: they have not swung at the player since the player last
 * came back from the dead. Never where a place has terms of its own, which both have agreed to.
 */
export const deservesSkull = (player: Player, other: Player, means: FightMeans = 'melee'): boolean =>
    !combatStateOf(player).attackers.has(other) && termsOf(player, other, means) === undefined;

/** Marks the player with the skull if this blow at another is unprovoked. */
export const strikeFirst = (player: Player, other: Player, means?: FightMeans): void => {
    if (deservesSkull(player, other, means)) {
        skull(player);
    }
};
